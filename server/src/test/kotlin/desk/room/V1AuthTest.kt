package desk.room

import authkit.StaticJwksProvider
import authkit.SupabaseJwtVerifier
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import com.sun.net.httpserver.HttpServer
import com.zaxxer.hikari.HikariDataSource
import desk.room.v1.LocalSignedObjectStorage
import desk.room.v1.SlidingWindowRateLimiter
import desk.room.v1.V1Accounts
import desk.room.v1.V1LinkPreviewService
import desk.room.v1.V1Services
import desk.room.v1.V1SyncStore
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.request
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.slf4j.LoggerFactory
import java.net.InetAddress
import java.net.InetSocketAddress
import java.nio.file.Files
import java.nio.file.Path
import java.util.Base64
import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/** 테스트에서 흘려보내는 시계. 서비스·토큰 검증·캐시·레이트 리밋이 같은 시계를 본다. */
class TestClock(var now: Long = 1_700_000_000_000L) {
    fun read(): Long = now
}

val TEST_SECRET = ByteArray(32) { (it + 1).toByte() }

/** 동시성 시험을 PostgreSQL에서도 돌릴 때 쓴다. 없으면 H2 메모리 DB. */
fun concurrencyDbUrl(): String = System.getenv("WP32_TEST_POSTGRES_URL") ?: h2Url()

private fun h2Url() = "jdbc:h2:mem:v1${System.nanoTime()};MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"

/** `/v1` 서비스를 시계·SafeHttp·토큰 검증기를 바꿔 끼운 테스트용 의존성. 레거시 `/api` 용 SafeHttp 는 기본값이다. */
fun testDeps(
    clock: TestClock = TestClock(),
    previewHttp: SafeHttp = SafeHttp(),
    oembed: (String) -> String? = { null },
    objectRoot: Path = Files.createTempDirectory("v1-objects"),
    dbUrl: String = h2Url(),
    verifier: SupabaseJwtVerifier? = V1TestTokens.verifier(clock),
): Deps {
    val http = SafeHttp()
    val store = SyncStore(SyncStore.dataSource(dbUrl))
    val v1 = V1Services(
        accounts = V1Accounts(store.ds, verifier, clock::read),
        preview = V1LinkPreviewService(previewHttp, clock::read, oembed),
        limiter = SlidingWindowRateLimiter(clock::read),
        sync = V1SyncStore(store.ds, clock::read),
        objects = LocalSignedObjectStorage(objectRoot, TEST_SECRET, clock::read),
    )
    return Deps(http, LinkMetaService(http), store, LocalFileStorage(Files.createTempDirectory("files")), listOf("*"), v1)
}

class V1AuthTest {
    private val clock = TestClock()
    private val deps = testDeps(clock, dbUrl = concurrencyDbUrl())
    private val userId = UUID.randomUUID().toString()

    private fun app(deps: Deps = this.deps, block: suspend ApplicationTestBuilder.() -> Unit) = testApplication {
        application { module(deps) }
        block()
    }

    private suspend fun HttpResponse.obj(): JsonObject = Json.parseToJsonElement(bodyAsText()).jsonObject

    private fun errorCode(o: JsonObject) = o["error"]!!.jsonObject["code"]!!.jsonPrimitive.content

    private suspend fun ApplicationTestBuilder.pull(token: String?) = client.get("/v1/sync/pull") {
        token?.let { header(HttpHeaders.Authorization, "Bearer $it") }
    }

    private val unauthorized = """{"error":{"code":"unauthorized","message":"로그인이 필요해요."}}"""

    private suspend fun HttpResponse.assertUnauthorized(name: String) {
        assertEquals(HttpStatusCode.Unauthorized, status, name)
        assertEquals(unauthorized, bodyAsText(), name)
    }

    /** 로그인이 필요한 네 경로. 본문은 모두 정상이라 401이면 인증 때문이다. */
    private suspend fun ApplicationTestBuilder.protectedRoutes(token: String?): Map<String, HttpResponse> {
        suspend fun call(method: HttpMethod, path: String, body: String? = null) = client.request(path) {
            this.method = method
            if (path == "/v1/sync/push") header("X-Sync-Write-Version", "2")
            token?.let { header(HttpHeaders.Authorization, "Bearer $it") }
            body?.let { contentType(ContentType.Application.Json); setBody(it) }
        }
        return mapOf(
            "push" to call(HttpMethod.Post, "/v1/sync/push", """{"books":[],"items":[],"attachments":[],"collageStates":[],"bookBases":[]}"""),
            "pull" to call(HttpMethod.Get, "/v1/sync/pull"),
            "presign" to call(HttpMethod.Post, "/v1/uploads/presign", """{"purpose":"attachment","mimeType":"image/png","bytes":4}"""),
            "files" to call(HttpMethod.Get, "/v1/files/users/$userId/attachment/018bcfe5-6800-7f36-a238-b7791d127469.png"),
        )
    }

    /** 이 계정의 행: created_at to deleted_at */
    private fun rows(id: String): List<Pair<Long, Long?>> = deps.store.ds.connection.use { c ->
        c.prepareStatement("SELECT created_at, deleted_at FROM v1_accounts WHERE id = ?").use {
            it.setString(1, id)
            it.executeQuery().use { rs -> buildList { while (rs.next()) add(rs.getLong(1) to (rs.getObject(2) as Long?)) } }
        }
    }

    @Test
    fun `T1 다른 Supabase 프로젝트의 토큰은 로그인이 필요한 모든 경로에서 401`() = app {
        val control = protectedRoutes(V1TestTokens.issue(userId, clock.now))
        assertEquals(listOf(200, 200, 200, 404), control.values.map { it.status.value })
        val stranger = UUID.randomUUID().toString()
        for ((name, token) in V1TestTokens.foreign(stranger, clock.now)) {
            for ((route, response) in protectedRoutes(token)) response.assertUnauthorized("$name $route")
        }
        assertEquals(emptyList(), rows(stranger), "거절한 토큰으로 계정을 만들지 않는다")
    }

    @Test
    fun `T2 없는·위조·만료·익명·옛 HS256 토큰은 모두 같은 401`() = app {
        val good = V1TestTokens.issue(userId, clock.now)
        val (header, payload, signature) = good.split('.')
        fun hs256(claims: String): String {
            val input = V1TestTokens.encode("""{"alg":"HS256","typ":"JWT"}""") + "." + V1TestTokens.encode(claims)
            val mac = Mac.getInstance("HmacSHA256").also { it.init(SecretKeySpec(TEST_SECRET, "HmacSHA256")) }
            return input + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(input.toByteArray()))
        }
        val now = clock.now / 1000
        val bad = mapOf(
            "토큰 없음" to null,
            "서명 변조" to "$header.$payload.${(if (signature[0] == 'A') 'B' else 'A') + signature.drop(1)}",
            "본문 변조" to "$header.${V1TestTokens.encode(V1TestTokens.payload(UUID.randomUUID().toString(), clock.now))}.$signature",
            "alg none" to V1TestTokens.encode("""{"alg":"none","typ":"JWT"}""") + ".$payload.",
            "alg none에 서명 붙임" to V1TestTokens.encode("""{"alg":"none","typ":"JWT","kid":"desk-test-key"}""") + ".$payload.$signature",
            "만료" to V1TestTokens.issue(userId, clock.now, "exp" to "$now"),
            "익명" to V1TestTokens.issue(userId, clock.now, "is_anonymous" to "true"),
            "aud 불일치" to V1TestTokens.issue(userId, clock.now, "aud" to "\"evil\""),
            "sub가 UUID가 아님" to V1TestTokens.issue("someone", clock.now),
            "옛 desk HS256" to hs256("""{"iss":"dontcleanmydesk","aud":"dontcleanmydesk-client","sub":"$userId","iat":$now,"exp":${now + 600}}"""),
            "새 클레임의 HS256" to hs256(V1TestTokens.payload(userId, clock.now)),
            "조각 부족" to "abc.def",
            "쓰레기" to "not-a-jwt",
        )
        for ((name, token) in bad) pull(token).assertUnauthorized(name)
        assertEquals(emptyList(), rows(userId))

        // Bearer 가 아닌 형식
        client.get("/v1/sync/pull") { header(HttpHeaders.Authorization, "Basic $good") }.assertUnauthorized("Basic")

        // 정상 토큰은 통과하고 만료 시각이 지나면 막힌다
        assertEquals(HttpStatusCode.OK, pull(good).status)
        clock.now += 3600_000
        pull(good).assertUnauthorized("시간이 지나 만료")
    }

    @Test
    fun `T3 첫 요청에서 계정이 하나 생기고 동시에 와도 하나이며 모두 성공한다`() = app {
        repeat(10) {
            val id = UUID.randomUUID().toString()
            val token = V1TestTokens.issue(id, clock.now)
            val statuses = coroutineScope { List(16) { async(Dispatchers.IO) { pull(token).status } }.awaitAll() }
            assertEquals(setOf(HttpStatusCode.OK), statuses.toSet())
            assertEquals(listOf(clock.now to null), rows(id))
        }
        // 이미 있으면 다시 쓰지 않는다
        val token = V1TestTokens.issue(userId, clock.now)
        val createdAt = clock.now
        assertEquals(HttpStatusCode.OK, pull(token).status)
        clock.now += 1000
        assertEquals(HttpStatusCode.OK, pull(token).status)
        assertEquals(listOf(createdAt to null), rows(userId))
    }

    @Test
    fun `T4 DEF-015 막은 계정은 남은 토큰으로도 401이고 되살아나지 않는다`() = app {
        val token = V1TestTokens.issue(userId, clock.now)
        assertEquals(HttpStatusCode.OK, pull(token).status)
        deps.store.ds.connection.use { c ->
            c.prepareStatement("UPDATE v1_accounts SET deleted_at = ? WHERE id = ?").use {
                it.setLong(1, clock.now); it.setString(2, userId)
                assertEquals(1, it.executeUpdate())
            }
        }
        val blocked = rows(userId)
        repeat(2) { for ((route, response) in protectedRoutes(token)) response.assertUnauthorized(route) }
        // 새로 발급받은 토큰도 같은 계정이면 막힌다
        pull(V1TestTokens.issue(userId, clock.now + 1000)).assertUnauthorized("새 토큰")
        assertEquals(blocked, rows(userId))
    }

    @Test
    fun `B5 서명 키를 조회하는 동안 DB 연결을 잡지 않는다`() {
        val keys = StaticJwksProvider.fromJwksJson(V1TestTokens.jwks)
        val active = mutableListOf<Int>()
        lateinit var pool: HikariDataSource
        val deps = testDeps(clock, verifier = V1TestTokens.verifier(clock) { kid ->
            active += pool.hikariPoolMXBean.activeConnections
            keys.resolveKey(kid)
        })
        pool = deps.store.ds as HikariDataSource
        app(deps) { assertEquals(HttpStatusCode.OK, pull(V1TestTokens.issue(userId, clock.now)).status) }
        assertEquals(listOf(0), active)
    }

    @Test
    fun `T7 S-04 v1 auth 와 없는 경로는 인증보다 먼저 404 이고 api 오류 모양은 그대로다`() = app {
        suspend fun post(path: String) = client.post(path) { contentType(ContentType.Application.Json); setBody("{}") }
        for (path in listOf("register", "login", "refresh", "logout", "no-such").map { "/v1/auth/$it" } + "/v1/nope") {
            for (response in listOf(post(path), client.get(path))) {
                assertEquals(HttpStatusCode.NotFound, response.status, path)
                assertEquals("not_found", errorCode(response.obj()), path)
                assertEquals(null, response.headers[HttpHeaders.SetCookie], path)
            }
        }

        // 레거시 /api: 문자열 error 유지
        val legacyBad = client.get("/api/meta")
        assertEquals(HttpStatusCode.BadRequest, legacyBad.status)
        assertEquals("url 이 필요합니다", legacyBad.obj()["error"]!!.jsonPrimitive.content)
        val legacyAuth = client.post("/api/sync")
        assertEquals(HttpStatusCode.Unauthorized, legacyAuth.status)
        assertEquals("인증이 필요합니다", legacyAuth.obj()["error"]!!.jsonPrimitive.content)
    }

    private fun withServices(services: V1Services) =
        Deps(SafeHttp(), LinkMetaService(SafeHttp()), deps.store, LocalFileStorage(Files.createTempDirectory("f")), listOf("*"), services)

    private fun captureLogs(block: () -> Unit): String {
        val root = LoggerFactory.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME) as Logger
        val appender = ListAppender<ILoggingEvent>().also { it.start() }
        root.addAppender(appender)
        try {
            block()
        } finally {
            root.detachAppender(appender)
        }
        return appender.list.joinToString("\n") { it.formattedMessage + (it.throwableProxy?.message ?: "") }
    }

    @Test
    fun `T7 SUPABASE_URL 이 없으면 경고하고 켜지며 인증 경로만 401`() {
        val logs = captureLogs {
            for (env in listOf(emptyMap(), mapOf("SUPABASE_URL" to " "))) {
                val services = V1Services.create(deps.store.ds, env)
                app(withServices(services)) {
                    for ((route, response) in protectedRoutes(V1TestTokens.issue(userId, System.currentTimeMillis()))) response.assertUnauthorized(route)
                }
            }
        }
        assertTrue("SUPABASE_URL not set" in logs, logs)
        assertTrue("FILE_SIGNING_SECRET not set; using ephemeral dev secret" in logs, logs)
    }

    @Test
    fun `T7 32바이트보다 짧은 FILE_SIGNING_SECRET 이면 켜지지 않는다`() {
        for (secret in listOf("short", "x".repeat(31))) {
            val error = assertFailsWith<IllegalArgumentException> { V1Services.create(deps.store.ds, mapOf("FILE_SIGNING_SECRET" to secret)) }
            assertFalse(secret in error.message.orEmpty())
        }
        assertNotNull(V1Services.create(deps.store.ds, mapOf("FILE_SIGNING_SECRET" to "x".repeat(32))))
    }

    /** 운영과 같은 조립(`create`)과 실제 키 조회(HTTP)를 거친다. */
    @Test
    fun `T8 응답과 로그에 토큰·이메일·비밀값이 나오지 않는다`() {
        val server = HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0)
        server.createContext("/auth/v1/.well-known/jwks.json") { exchange ->
            val body = V1TestTokens.jwks.toByteArray()
            exchange.sendResponseHeaders(200, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
        }
        server.start()
        try {
            val url = "http://127.0.0.1:${server.address.port}"
            val secret = "unit-test-file-secret-with-32-bytes!!"
            val now = System.currentTimeMillis()
            val issuer = "iss" to "\"$url/auth/v1\""
            val good = V1TestTokens.issue(userId, now, issuer)
            val rejected = listOf(
                V1TestTokens.issue(userId, now), // 다른 발급자
                V1TestTokens.issue(userId, now, issuer, key = V1TestTokens.otherKey),
                V1TestTokens.issue(userId, now - 7200_000, issuer), // 만료
            )
            val responses = StringBuilder()
            val logs = captureLogs {
                val env = mapOf(
                    "SUPABASE_URL" to url,
                    "FILE_SIGNING_SECRET" to secret,
                    "FILES_DIR" to Files.createTempDirectory("t8").toString(),
                )
                app(withServices(V1Services.create(deps.store.ds, env))) {
                    val ok = protectedRoutes(good)
                    assertEquals(listOf(200, 200, 200, 404), ok.values.map { it.status.value })
                    ok.values.forEach { responses.append(it.headers).append(it.bodyAsText()) }
                    for (token in rejected) for ((route, response) in protectedRoutes(token)) {
                        response.assertUnauthorized(route)
                        responses.append(response.headers)
                    }
                }
            }
            assertTrue("/v1/sync/pull" in logs, "로그를 실제로 모았는지 확인")
            val hidden = (rejected + good).flatMap { listOf(it, it.substringAfterLast('.')) } + listOf("$userId@example.test", secret)
            for (value in hidden) {
                assertFalse(value in logs, "로그에 노출: $value")
                assertFalse(value in responses, "응답에 노출: $value")
            }
        } finally {
            server.stop(0)
        }
    }
}
