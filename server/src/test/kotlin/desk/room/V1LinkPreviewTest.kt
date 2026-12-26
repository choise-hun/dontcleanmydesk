package desk.room

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.parameter
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.IOException
import java.net.Inet6Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.time.Duration
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** 로컬 테스트 서버(127.0.0.1). 운영 코드는 사설 주소를 막으므로 테스트만 `allowPrivate`·주소 판정을 바꿔 끼운다. */
private class LocalSite : AutoCloseable {
    val hits = HashMap<String, AtomicInteger>()
    private val server = HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0)
    val base: String get() = "http://127.0.0.1:${server.address.port}"

    init {
        server.executor = Executors.newCachedThreadPool()
        route("/og", "text/html; charset=utf-8") {
            """<html><head><title>fallback</title>
               <meta property="og:title" content="오래된 지도"><meta property="og:image" content="/img/map.jpg">
               <meta property="og:description" content="손글씨 메모"><meta property="og:site_name" content="지도방">
               </head><body>x</body></html>""".toByteArray()
        }
        route("/oembed", "application/json") { """{"title":"곡 제목","thumbnail_url":"https://i.example/t.jpg","provider_name":"Provider"}""".toByteArray() }
        server.createContext("/err") { ex -> hit("/err"); ex.sendResponseHeaders(500, -1); ex.close() }
        server.createContext("/slow") { ex -> hit("/slow"); try { Thread.sleep(1500); ex.sendResponseHeaders(200, -1) } catch (e: Exception) { } finally { ex.close() } }
        server.createContext("/big") { ex ->
            hit("/big")
            try {
                ex.responseHeaders.add("Content-Type", "text/html; charset=utf-8")
                ex.sendResponseHeaders(200, 0)
                ex.responseBody.use { out ->
                    out.write("""<html><head><meta property="og:title" content="큰 페이지"></head><body>""".toByteArray())
                    val chunk = ByteArray(64 * 1024) { 'a'.code.toByte() }
                    repeat(48) { out.write(chunk) } // 3MB
                }
            } catch (e: IOException) {
                // 클라이언트가 2MB 에서 끊으면 여기로 온다
            }
        }
        // 공개 URL 처럼 응답하다가 내부 주소로 리다이렉트
        server.createContext("/to-metadata") { ex -> hit("/to-metadata"); redirect(ex, "http://169.254.169.254/latest/meta-data") }
        server.createContext("/to-loopback2") { ex -> redirect(ex, "http://127.0.0.2:1/") }
        server.start()
    }

    private fun hit(path: String) = hits.getOrPut(path) { AtomicInteger() }.incrementAndGet()

    private fun route(path: String, type: String, body: () -> ByteArray) {
        server.createContext(path) { ex ->
            hit(path)
            val bytes = body()
            ex.responseHeaders.add("Content-Type", type)
            ex.sendResponseHeaders(200, bytes.size.toLong())
            ex.responseBody.use { it.write(bytes) }
        }
    }

    private fun redirect(ex: HttpExchange, to: String) {
        ex.responseHeaders.add("Location", to)
        ex.sendResponseHeaders(302, -1)
        ex.close()
    }

    fun count(path: String) = hits[path]?.get() ?: 0

    override fun close() = server.stop(0)
}

class V1LinkPreviewTest {
    private val clock = TestClock()

    private fun app(deps: Deps, block: suspend ApplicationTestBuilder.() -> Unit) = testApplication {
        application { module(deps) }
        block()
    }

    private suspend fun ApplicationTestBuilder.preview(url: String, token: String? = null): HttpResponse =
        client.get("/v1/link-preview") {
            parameter("url", url)
            token?.let { header(HttpHeaders.Authorization, "Bearer $it") }
        }

    private suspend fun HttpResponse.obj(): JsonObject = Json.parseToJsonElement(bodyAsText()).jsonObject

    private fun code(o: JsonObject) = o["error"]!!.jsonObject["code"]!!.jsonPrimitive.content

    private val localOk = SafeHttp(allowPrivate = true)

    @Test
    fun `S-06 사설·루프백·링크로컬·IPv4-mapped·비http·userinfo·리다이렉트 홉은 모두 400`() {
        // 운영과 같은 설정: 로컬 서버도 사설 주소이므로 첫 홉에서 막힌다
        LocalSite().use { site ->
            app(testDeps(clock)) {
                val blocked = listOf(
                    "http://127.0.0.1/",
                    "http://localhost:8787/",
                    "http://169.254.169.254/latest/meta-data",
                    "http://[::ffff:127.0.0.1]/",
                    "http://[::1]/",
                    "http://10.0.0.1/",
                    "http://192.168.0.1/",
                    "http://100.64.0.1/",
                    "http://[fd00::1]/",
                    "file:///etc/passwd",
                    "ftp://example.com/",
                    "http://user@127.0.0.1/",
                    "${site.base}/og",
                )
                // 레이트 리밋(IP 10/분)을 넘지 않게 시계를 흘려 나눠 보낸다
                for ((i, u) in blocked.withIndex()) {
                    if (i % 8 == 7) clock.now += 61_000
                    val res = preview(u)
                    assertEquals(HttpStatusCode.BadRequest, res.status, u)
                    assertEquals("validation_failed", code(res.obj()), u)
                }
            }
            // 리다이렉트 홉: 첫 홉(127.0.0.1)만 허용하는 테스트용 판정으로, 두 번째 홉의 내부 주소가 막히는지 본다
            val firstHopOnly = SafeHttp { SafeHttp.isInternal(it) && it.hostAddress != "127.0.0.1" }
            app(testDeps(clock, previewHttp = firstHopOnly)) {
                assertEquals(HttpStatusCode.BadRequest, preview("${site.base}/to-metadata").status)
                assertEquals(HttpStatusCode.BadRequest, preview("${site.base}/to-loopback2").status)
            }
            assertEquals(1, site.count("/to-metadata")) // 첫 홉까지만 갔고 169.254.169.254 로는 요청하지 않았다
        }
        // IPv4-mapped IPv6 를 주소 판정 자체가 막는지(Java 가 Inet4Address 로 바꾸지 않는 원형으로 확인)
        val mapped = Inet6Address.getByAddress(null, ByteArray(10) + byteArrayOf(-1, -1, 127, 0, 0, 1), -1)
        assertTrue(SafeHttp.isInternal(mapped))
        assertTrue(SafeHttp.isInternal(Inet6Address.getByAddress(null, ByteArray(10) + byteArrayOf(-1, -1, 10, 1, 2, 3), -1)))
        assertTrue(!SafeHttp.isInternal(Inet6Address.getByAddress(null, ByteArray(10) + byteArrayOf(-1, -1, 93.toByte(), 184.toByte(), 216.toByte(), 34), -1)))
        assertTrue(!SafeHttp.isInternal(InetAddress.getByName("93.184.216.34")))
    }

    @Test
    fun `S-07 og 메타를 읽고 상대 이미지를 풀며 oEmbed 와 유형을 분류한다`() {
        LocalSite().use { site ->
            val oembed = { url: String ->
                when {
                    url.contains("youtube.com") || url.contains("spotify.com") -> "${site.base}/oembed"
                    else -> null
                }
            }
            app(testDeps(clock, previewHttp = localOk, oembed = oembed)) {
                val og = preview("${site.base}/og")
                assertEquals(HttpStatusCode.OK, og.status)
                val o = og.obj()
                assertEquals("link", o["type"]!!.jsonPrimitive.content)
                assertEquals("오래된 지도", o["title"]!!.jsonPrimitive.content)
                assertEquals("손글씨 메모", o["description"]!!.jsonPrimitive.content)
                assertEquals("지도방", o["siteName"]!!.jsonPrimitive.content)
                assertEquals("${site.base}/img/map.jpg", o["imageUrl"]!!.jsonPrimitive.content)
                assertEquals("${site.base}/og", o["url"]!!.jsonPrimitive.content)

                val yt = preview("https://www.youtube.com/watch?v=abc").obj()
                assertEquals("video", yt["type"]!!.jsonPrimitive.content)
                assertEquals("곡 제목", yt["title"]!!.jsonPrimitive.content)
                assertEquals("https://i.example/t.jpg", yt["imageUrl"]!!.jsonPrimitive.content)

                val sp = preview("https://open.spotify.com/track/xyz").obj()
                assertEquals("music", sp["type"]!!.jsonPrimitive.content)
                assertEquals("Provider", sp["siteName"]!!.jsonPrimitive.content)
            }
        }
        assertEquals("video", desk.room.v1.V1LinkPreviewService.classify("https://youtu.be/abc"))
        assertEquals("video", desk.room.v1.V1LinkPreviewService.classify("https://vimeo.com/1"))
        assertEquals("music", desk.room.v1.V1LinkPreviewService.classify("https://music.youtube.com/watch?v=1"))
        assertEquals("music", desk.room.v1.V1LinkPreviewService.classify("https://soundcloud.com/a/b"))
        assertEquals("link", desk.room.v1.V1LinkPreviewService.classify("https://evilspotify.com/x"))
        assertEquals("link", desk.room.v1.V1LinkPreviewService.classify("https://example.com/"))
    }

    @Test
    fun `S-08 외부 오류·시간 초과·DNS 실패는 200 폴백이고 2MB 를 넘는 본문은 잘린다`() {
        LocalSite().use { site ->
            val fast = SafeHttp(allowPrivate = true, timeout = Duration.ofMillis(300))
            app(testDeps(clock, previewHttp = fast)) {
                for (path in listOf("/err", "/slow")) {
                    val res = preview("${site.base}$path")
                    assertEquals(HttpStatusCode.OK, res.status, path)
                    val o = res.obj()
                    assertEquals("link", o["type"]!!.jsonPrimitive.content)
                    // 키는 항상 있고 값만 null 이다
                    for (k in listOf("title", "description", "siteName", "imageUrl")) assertEquals(JsonNull, o[k], "$path $k")
                }
                // 존재하지 않는 도메인(DNS 실패)도 폴백. 막힌 주소가 아니다.
                val dns = SafeHttp(timeout = Duration.ofSeconds(5))
                app(testDeps(clock, previewHttp = dns)) {
                    val res = preview("http://no-such-host.invalid/")
                    assertEquals(HttpStatusCode.OK, res.status)
                    assertEquals(JsonNull, res.obj()["title"])
                }
            }
            // 3MB 본문은 정확히 2MB 에서 잘린다(메모리 상한)
            val fetched = runBlocking { SafeHttp(allowPrivate = true).getAsync("${site.base}/big", 2 * 1024 * 1024) }
            assertEquals(2 * 1024 * 1024, fetched.body.size)
            // head 의 og 는 읽힌다
            app(testDeps(clock, previewHttp = localOk)) {
                assertEquals("큰 페이지", preview("${site.base}/big").obj()["title"]!!.jsonPrimitive.content)
            }
        }
    }

    @Test
    fun `S-09 같은 URL 은 24시간 캐시, 실패는 5분 캐시, IP 10회 사용자 30회 분당 제한`() {
        LocalSite().use { site ->
            app(testDeps(clock, previewHttp = localOk)) {
                preview("${site.base}/og"); preview("${site.base}/og")
                assertEquals(1, site.count("/og"))
                clock.now += 86_400_000L + 1
                preview("${site.base}/og")
                assertEquals(2, site.count("/og"))

                preview("${site.base}/err"); preview("${site.base}/err")
                assertEquals(1, site.count("/err"))
                clock.now += 300_001L
                preview("${site.base}/err")
                assertEquals(2, site.count("/err"))
            }

            // 비로그인: IP 당 60초 10회 → 11번째 429
            val deps = testDeps(clock, previewHttp = localOk)
            app(deps) {
                repeat(10) { assertEquals(HttpStatusCode.OK, preview("${site.base}/og").status, "anon #${it + 1}") }
                val limited = preview("${site.base}/og")
                assertEquals(HttpStatusCode.TooManyRequests, limited.status)
                assertEquals("rate_limited", code(limited.obj()))
                assertTrue((limited.headers[HttpHeaders.RetryAfter]?.toIntOrNull() ?: 0) in 1..60)
                // 로그인 사용자는 따로 센다: 30회까지 OK, 31번째 429
                val token = V1TestTokens.issue(UUID.randomUUID().toString(), clock.now)
                repeat(30) { assertEquals(HttpStatusCode.OK, preview("${site.base}/og", token).status, "user #${it + 1}") }
                assertEquals(HttpStatusCode.TooManyRequests, preview("${site.base}/og", token).status)
                // 창이 지나면 다시 허용
                clock.now += 61_000
                assertEquals(HttpStatusCode.OK, preview("${site.base}/og").status)
                // 잘못된 토큰은 익명(IP) 으로 센다
                assertEquals(HttpStatusCode.OK, preview("${site.base}/og", "garbage").status)
            }
        }
    }

    @Test
    fun `T1 다른 프로젝트의 토큰은 비로그인 한도를 쓰고, T7 SUPABASE_URL 이 없어도 비로그인으로 동작한다`() {
        LocalSite().use { site ->
            for (configured in listOf(true, false)) {
                val userId = UUID.randomUUID().toString()
                // 설정이 없으면 정상 토큰도 비로그인이다
                val tokens = if (configured) V1TestTokens.foreign(userId, clock.now).values.toList() else listOf(V1TestTokens.issue(userId, clock.now))
                val verifier = if (configured) V1TestTokens.verifier(clock) else null
                app(testDeps(clock, previewHttp = localOk, verifier = verifier)) {
                    repeat(10) { assertEquals(HttpStatusCode.OK, preview("${site.base}/og", tokens[it % tokens.size]).status) }
                    for (token in tokens + null) {
                        val limited = preview("${site.base}/og", token)
                        assertEquals(HttpStatusCode.TooManyRequests, limited.status)
                        assertEquals("rate_limited", code(limited.obj()))
                    }
                }
            }
        }
    }

    @Test
    fun `url 파라미터 검증`() = app(testDeps(clock)) {
        assertEquals(HttpStatusCode.BadRequest, client.get("/v1/link-preview").status)
        assertEquals(HttpStatusCode.BadRequest, preview("").status)
        val tooLong = preview("http://example.com/" + "a".repeat(2049))
        assertEquals(HttpStatusCode.BadRequest, tooLong.status)
        assertEquals("validation_failed", code(tooLong.obj()))
    }
}
