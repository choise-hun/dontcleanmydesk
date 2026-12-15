package desk.room

import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import desk.room.v1.JwtCodec
import desk.room.v1.LocalSignedObjectStorage
import desk.room.v1.SlidingWindowRateLimiter
import desk.room.v1.V1AuthService
import desk.room.v1.V1LinkPreviewService
import desk.room.v1.V1Services
import desk.room.v1.V1SyncStore
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.slf4j.LoggerFactory
import java.nio.file.Files
import java.nio.file.Path
import java.util.Base64
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/** 테스트에서 흘려보내는 시계. 서비스·JWT·캐시·레이트 리밋이 같은 시계를 본다. */
class TestClock(var now: Long = 1_700_000_000_000L) {
    fun read(): Long = now
}

val TEST_SECRET = ByteArray(32) { (it + 1).toByte() }

/** `/v1` 서비스를 시계·SafeHttp 를 바꿔 끼운 테스트용 의존성. 레거시 `/api` 용 SafeHttp 는 기본값이다. */
fun testDeps(
    clock: TestClock = TestClock(),
    previewHttp: SafeHttp = SafeHttp(),
    oembed: (String) -> String? = { null },
    objectRoot: Path = Files.createTempDirectory("v1-objects"),
    dbUrl: String = "jdbc:h2:mem:v1${System.nanoTime()};MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
): Deps {
    val http = SafeHttp()
    val store = SyncStore(SyncStore.dataSource(dbUrl))
    val jwt = JwtCodec(TEST_SECRET, clock::read)
    val v1 = V1Services(
        auth = V1AuthService(store.ds, jwt, clock::read),
        jwt = jwt,
        preview = V1LinkPreviewService(previewHttp, clock::read, oembed),
        limiter = SlidingWindowRateLimiter(clock::read),
        sync = V1SyncStore(store.ds, clock::read),
        objects = LocalSignedObjectStorage(objectRoot, TEST_SECRET, clock::read),
    )
    return Deps(http, LinkMetaService(http), store, LocalFileStorage(Files.createTempDirectory("files")), listOf("*"), v1)
}

class V1AuthTest {
    private val clock = TestClock()
    private val deps = testDeps(clock)

    private fun app(block: suspend ApplicationTestBuilder.() -> Unit) = testApplication {
        application { module(deps) }
        block()
    }

    private suspend fun HttpResponse.obj(): JsonObject = Json.parseToJsonElement(bodyAsText()).jsonObject

    private suspend fun ApplicationTestBuilder.post(path: String, body: String, token: String? = null, cookie: String? = null) =
        client.post(path) {
            contentType(ContentType.Application.Json)
            token?.let { header(HttpHeaders.Authorization, "Bearer $it") }
            cookie?.let { header(HttpHeaders.Cookie, it) }
            setBody(body)
        }

    private fun creds(email: String, password: String) = """{"email":"$email","password":"$password"}"""

    private fun errorCode(o: JsonObject) = o["error"]!!.jsonObject["code"]!!.jsonPrimitive.content

    @Test
    fun `S-01 가입과 로그인, 중복 이메일 409, 틀린 비밀번호 401`() = app {
        val reg = post("/v1/auth/register", creds("Ann@Example.com", "correct-horse"))
        assertEquals(HttpStatusCode.Created, reg.status)
        val regBody = reg.obj()
        val user = regBody["user"]!!.jsonObject
        assertEquals("ann@example.com", user["email"]!!.jsonPrimitive.content)
        assertTrue(regBody["accessToken"]!!.jsonPrimitive.content.isNotEmpty())
        assertTrue(regBody["refreshToken"]!!.jsonPrimitive.content.isNotEmpty())

        // 평문 저장 금지: 저장된 값은 PBKDF2 해시 형식이다
        val stored = deps.store.ds.connection.use { c ->
            c.createStatement().use { s -> s.executeQuery("SELECT password_hash FROM v1_users").use { rs -> rs.next(); rs.getString(1) } }
        }
        assertTrue(stored.startsWith("pbkdf2_sha256\$210000\$"))
        assertFalse(stored.contains("correct-horse"))

        val login = post("/v1/auth/login", creds("ann@example.com", "correct-horse"))
        assertEquals(HttpStatusCode.OK, login.status)
        assertEquals(user["id"], login.obj()["user"]!!.jsonObject["id"])

        // 이메일 대소문자만 다른 가입은 중복
        val dup = post("/v1/auth/register", creds("ANN@example.COM", "another-pass-1"))
        assertEquals(HttpStatusCode.Conflict, dup.status)
        assertEquals("validation_failed", errorCode(dup.obj()))

        val wrong = post("/v1/auth/login", creds("ann@example.com", "wrong-password"))
        assertEquals(HttpStatusCode.Unauthorized, wrong.status)
        assertEquals("unauthorized", errorCode(wrong.obj()))
        // 없는 계정도 같은 응답(원인 구분 노출 금지)
        val ghost = post("/v1/auth/login", creds("ghost@example.com", "wrong-password"))
        assertEquals(wrong.status, ghost.status)
        assertEquals(wrong.obj(), ghost.obj())

        // 입력 검증
        assertEquals(HttpStatusCode.BadRequest, post("/v1/auth/register", creds("not-an-email", "long-enough-pw")).status)
        assertEquals(HttpStatusCode.BadRequest, post("/v1/auth/register", creds("short@example.com", "1234567")).status)
        assertEquals(HttpStatusCode.BadRequest, post("/v1/auth/register", creds("long@example.com", "x".repeat(129))).status)
        assertEquals(HttpStatusCode.BadRequest, post("/v1/auth/login", """{"email":"ann@example.com"}""").status)
        val badJson = post("/v1/auth/register", "{not json")
        assertEquals(HttpStatusCode.BadRequest, badJson.status)
        assertEquals("validation_failed", errorCode(badJson.obj()))
    }

    @Test
    fun `S-02 refresh 는 회전하고 폐기된 토큰은 다시 못 쓰며 로그아웃하면 막힌다`() = app {
        val reg = post("/v1/auth/register", creds("bob@example.com", "correct-horse")).obj()
        val access = reg["accessToken"]!!.jsonPrimitive.content
        val r1 = reg["refreshToken"]!!.jsonPrimitive.content

        val rotated = post("/v1/auth/refresh", """{"refreshToken":"$r1"}""")
        assertEquals(HttpStatusCode.OK, rotated.status)
        val r2 = rotated.obj()["refreshToken"]!!.jsonPrimitive.content
        assertNotEquals(r1, r2)
        assertNotNull(rotated.obj()["accessToken"])

        // 구 토큰 재사용은 401
        val reuse = post("/v1/auth/refresh", """{"refreshToken":"$r1"}""")
        assertEquals(HttpStatusCode.Unauthorized, reuse.status)
        assertEquals("unauthorized", errorCode(reuse.obj()))
        assertEquals(HttpStatusCode.Unauthorized, post("/v1/auth/refresh", """{"refreshToken":"unknown"}""").status)
        assertEquals(HttpStatusCode.Unauthorized, post("/v1/auth/refresh", "{}").status)

        // 쿠키만으로도 갱신된다(웹, Q-31). 응답 쿠키는 HttpOnly·SameSite=Lax·Path=/v1/auth
        val cookieRes = post("/v1/auth/refresh", "", cookie = "dcmd_refresh=$r2")
        assertEquals(HttpStatusCode.OK, cookieRes.status)
        val setCookie = cookieRes.headers.getAll(HttpHeaders.SetCookie)!!.single { it.startsWith("dcmd_refresh=") }
        assertTrue(setCookie.contains("HttpOnly"), setCookie)
        assertTrue(setCookie.contains("SameSite=Lax"), setCookie)
        assertTrue(setCookie.contains("Path=/v1/auth"), setCookie)
        val r3 = cookieRes.obj()["refreshToken"]!!.jsonPrimitive.content

        // 로그아웃: 액세스 토큰 필수, 토큰 미지정이면 이 사용자의 활성 refresh 전부 폐기
        assertEquals(HttpStatusCode.Unauthorized, post("/v1/auth/logout", "").status)
        val out = post("/v1/auth/logout", "", token = access)
        assertEquals(HttpStatusCode.NoContent, out.status)
        assertTrue(out.headers.getAll(HttpHeaders.SetCookie)!!.any { it.startsWith("dcmd_refresh=") && it.contains("Max-Age=0") })
        assertEquals(HttpStatusCode.Unauthorized, post("/v1/auth/refresh", """{"refreshToken":"$r3"}""").status)

        // 다른 사용자의 토큰은 로그아웃으로 폐기되지 않는다
        val other = post("/v1/auth/register", creds("carol@example.com", "correct-horse")).obj()
        val carolRefresh = other["refreshToken"]!!.jsonPrimitive.content
        assertEquals(HttpStatusCode.NoContent, post("/v1/auth/logout", """{"refreshToken":"$carolRefresh"}""", token = access).status)
        assertEquals(HttpStatusCode.OK, post("/v1/auth/refresh", """{"refreshToken":"$carolRefresh"}""").status)

        // 만료(30일)
        val login = post("/v1/auth/login", creds("bob@example.com", "correct-horse")).obj()
        clock.now += V1AuthService.REFRESH_TTL_MS + 1
        assertEquals(HttpStatusCode.Unauthorized, post("/v1/auth/refresh", """{"refreshToken":"${login["refreshToken"]!!.jsonPrimitive.content}"}""").status)
    }

    private fun b64(b: ByteArray) = Base64.getUrlEncoder().withoutPadding().encodeToString(b)

    private fun forge(header: String, payload: String, secret: ByteArray = TEST_SECRET, signWith: String = "HmacSHA256"): String {
        val signing = b64(header.toByteArray()) + "." + b64(payload.toByteArray())
        val mac = Mac.getInstance(signWith).also { it.init(SecretKeySpec(secret, signWith)) }
        return signing + "." + b64(mac.doFinal(signing.toByteArray()))
    }

    @Test
    fun `S-03 JWT 변조·alg none·만료·잘못된 iss aud 는 모두 401`() = app {
        val hs = """{"alg":"HS256","typ":"JWT"}"""
        val active = post("/v1/auth/register", creds("jwt-control@example.test", "correct-horse")).obj()
        assertEquals(HttpStatusCode.NoContent, post("/v1/auth/logout", "", token = active["accessToken"]!!.jsonPrimitive.content).status)
        val userId = active["user"]!!.jsonObject["id"]!!.jsonPrimitive.content
        fun payload(
            iss: String = "dontcleanmydesk",
            aud: String = "dontcleanmydesk-client",
            exp: Long = clock.now / 1000 + 600,
            iat: Long = clock.now / 1000,
        ) = """{"iss":"$iss","aud":"$aud","sub":"$userId","iat":$iat,"exp":$exp}"""

        val bad = mapOf(
            "서명 변조" to forge(hs, payload()).dropLast(2) + "xx",
            "다른 비밀 키" to forge(hs, payload(), secret = ByteArray(32) { 9 }),
            "alg none" to b64(hs.replace("HS256", "none").toByteArray()) + "." + b64(payload().toByteArray()) + ".",
            "alg HS512(서명도 512)" to forge(hs.replace("HS256", "HS512"), payload(), signWith = "HmacSHA512"),
            "alg HS512 헤더에 HS256 서명" to forge(hs.replace("HS256", "HS512"), payload()),
            "만료" to forge(hs, payload(exp = clock.now / 1000 - 1)),
            "iss 불일치" to forge(hs, payload(iss = "evil")),
            "aud 불일치" to forge(hs, payload(aud = "evil")),
            "미래 iat" to forge(hs, payload(iat = clock.now / 1000 + 3600)),
            "조각 부족" to "abc.def",
            "쓰레기" to "not-a-jwt",
        )
        for ((name, token) in bad) {
            val res = post("/v1/auth/logout", "", token = token)
            assertEquals(HttpStatusCode.Unauthorized, res.status, name)
            assertEquals("unauthorized", errorCode(res.obj()), name)
        }

        // 발급 토큰이 15분 뒤 만료된다
        val access = post("/v1/auth/register", creds("dan@example.com", "correct-horse")).obj()["accessToken"]!!.jsonPrimitive.content
        clock.now += 15 * 60 * 1000 + 1000
        assertEquals(HttpStatusCode.Unauthorized, post("/v1/auth/logout", "", token = access).status)
    }

    @Test
    fun `DEF-015 deactivated accounts cannot use existing access tokens`() = app {
        val account = post("/v1/auth/register", creds("inactive@example.test", "correct-horse")).obj()
        val token = account["accessToken"]!!.jsonPrimitive.content
        val userId = account["user"]!!.jsonObject["id"]!!.jsonPrimitive.content
        suspend fun pull() = client.get("/v1/sync/pull") {
            header(HttpHeaders.Authorization, "Bearer $token")
        }

        assertEquals(HttpStatusCode.OK, pull().status)
        deps.store.ds.connection.use { connection ->
            connection.prepareStatement("UPDATE v1_users SET deleted_at = ? WHERE id = ?").use {
                it.setLong(1, clock.now)
                it.setString(2, userId)
                assertEquals(1, it.executeUpdate())
            }
        }

        val response = pull()
        assertEquals(HttpStatusCode.Unauthorized, response.status)
        assertEquals("unauthorized", errorCode(response.obj()))
    }

    @Test
    fun `S-04 없는 v1 경로는 인증보다 먼저 404 이고 api 오류 모양은 그대로다`() = app {
        val missing = client.get("/v1/no-such-route")
        assertEquals(HttpStatusCode.NotFound, missing.status)
        assertEquals("not_found", errorCode(missing.obj()))
        assertEquals(HttpStatusCode.NotFound, client.get("/v1/auth/no-such").status)
        assertEquals(HttpStatusCode.NotFound, post("/v1/nope", "{}").status)

        val noAuth = post("/v1/auth/logout", "")
        assertEquals(HttpStatusCode.Unauthorized, noAuth.status)
        assertEquals(setOf("code", "message"), noAuth.obj()["error"]!!.jsonObject.keys)

        // 레거시 /api: 문자열 error 유지
        val legacyBad = client.get("/api/meta")
        assertEquals(HttpStatusCode.BadRequest, legacyBad.status)
        assertEquals("url 이 필요합니다", legacyBad.obj()["error"]!!.jsonPrimitive.content)
        val legacyAuth = client.post("/api/sync")
        assertEquals(HttpStatusCode.Unauthorized, legacyAuth.status)
        assertEquals("인증이 필요합니다", legacyAuth.obj()["error"]!!.jsonPrimitive.content)
    }

    @Test
    fun `S-05 응답과 로그에 비밀번호·해시·JWT_SECRET 이 나오지 않는다`() {
        val root = LoggerFactory.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME) as Logger
        val appender = ListAppender<ILoggingEvent>().also { it.start() }
        root.addAppender(appender)
        try {
            val password = "S3cret-P@ssw0rd-Zq"
            val secretText = "unit-test-jwt-secret-with-32-bytes!!"
            val env = mapOf("JWT_SECRET" to secretText)
            // 비밀 키는 환경변수로 주입한다(운영 경로). 32바이트 미만이면 기동을 거부한다.
            assertFailsWith<IllegalArgumentException> { V1Services.create(deps.store.ds, mapOf("JWT_SECRET" to "short")) }
            val services = V1Services.create(deps.store.ds, env)
            assertFalse(services.jwt.toString().contains(secretText))
            testApplication {
                application { module(Deps(SafeHttp(), LinkMetaService(SafeHttp()), deps.store, LocalFileStorage(Files.createTempDirectory("f")), listOf("*"), services)) }
                val reg = client.post("/v1/auth/register") { contentType(ContentType.Application.Json); setBody(creds("eve@example.com", password)) }
                val regText = reg.bodyAsText()
                client.post("/v1/auth/login") { contentType(ContentType.Application.Json); setBody(creds("eve@example.com", "wrong-$password")) }.also { assertFalse(it.bodyAsText().contains(password)) }
                val hash = deps.store.ds.connection.use { c -> c.createStatement().use { s -> s.executeQuery("SELECT password_hash FROM v1_users").use { rs -> rs.next(); rs.getString(1) } } }
                for (text in listOf(regText)) {
                    assertFalse(text.contains(password)); assertFalse(text.contains(hash)); assertFalse(text.contains(secretText))
                    assertFalse(text.contains("passwordHash")); assertFalse(text.contains("password_hash"))
                }
            }
            // 비밀 키 없이 만들면 임시 키 경고만 남기고 키 자체는 남기지 않는다
            V1Services.create(deps.store.ds, emptyMap())
            val logs = appender.list.joinToString("\n") { it.formattedMessage + (it.throwableProxy?.message ?: "") }
            assertTrue(logs.contains("JWT_SECRET not set; using ephemeral dev secret"))
            assertFalse(logs.contains(password)); assertFalse(logs.contains(secretText))
            assertFalse(logs.contains("pbkdf2_sha256"))
        } finally {
            root.detachAppender(appender)
        }
    }
}
