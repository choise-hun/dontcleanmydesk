package desk.room

import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import desk.room.v1.PresignRequest
import desk.room.v1.PresignResponse
import desk.room.v1.UploadPurpose
import desk.room.v1.V1ErrorBody
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsBytes
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import io.ktor.utils.io.ByteChannel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import org.slf4j.LoggerFactory
import java.nio.file.FileSystems
import java.nio.file.Files
import java.nio.file.StandardWatchEventKinds.ENTRY_CREATE
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.io.path.ExperimentalPathApi
import kotlin.io.path.deleteRecursively
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

class V1UploadTest {
    private val clock = TestClock()
    private val root = Files.createTempDirectory("wp32-objects")
    private val deps = testDeps(clock, objectRoot = root)
    private val jwt = checkNotNull(deps.v1).jwt
    private lateinit var a: String
    private lateinit var b: String

    @OptIn(ExperimentalPathApi::class)
    private fun app(block: suspend ApplicationTestBuilder.() -> Unit) {
        try {
            testApplication {
                application { module(deps) }
                val auth = checkNotNull(deps.v1).auth
                a = auth.register("a@example.test", "test-password").user.id
                b = auth.register("b@example.test", "test-password").user.id
                block()
            }
        } finally {
            root.deleteRecursively()
        }
    }

    private suspend fun ApplicationTestBuilder.presign(
        user: String? = a,
        purpose: String = "attachment",
        type: String = "image/png",
        bytes: Long = 4,
    ) = client.post("/v1/uploads/presign") {
        user?.let { bearerAuth(jwt.issue(it)) }
        contentType(ContentType.Application.Json)
        setBody("""{"purpose":"$purpose","mimeType":"$type","bytes":$bytes}""")
    }

    private suspend fun HttpResponse.grant(): PresignResponse {
        assertEquals(HttpStatusCode.OK, status, bodyAsText())
        return Json.decodeFromString(bodyAsText())
    }

    private suspend fun ApplicationTestBuilder.upload(url: String, type: String, bytes: ByteArray) =
        client.put(url) {
            header(HttpHeaders.ContentType, type)
            setBody(bytes)
        }

    private suspend fun ApplicationTestBuilder.file(key: String, user: String? = a) =
        createClient { followRedirects = false }.get("/v1/files/$key") {
            user?.let { bearerAuth(jwt.issue(it)) }
        }

    private suspend fun HttpResponse.assertError(status: HttpStatusCode, code: String) {
        assertEquals(status, this.status, bodyAsText())
        assertEquals(code, Json.decodeFromString<V1ErrorBody>(bodyAsText()).error.code)
    }

    private suspend fun HttpResponse.downloadLocation(): String {
        assertEquals(HttpStatusCode.Found, status)
        assertEquals("private, no-store", headers[HttpHeaders.CacheControl])
        return assertNotNull(headers[HttpHeaders.Location])
    }

    private fun fileCount(): Long = Files.walk(root).use { paths -> paths.filter { Files.isRegularFile(it) }.count() }

    @Test
    fun `S-17 presign upload redirect and stream original bytes`() = app {
        val logger = LoggerFactory.getLogger("io.ktor.test") as Logger
        val logs = ListAppender<ILoggingEvent>().also { it.start() }
        logger.addAppender(logs)
        try {
            val bytes = byteArrayOf(0, 13, -1, 42)
            val grant = presign().grant()
            assertTrue(grant.remoteKey.startsWith("users/$a/attachment/"))
            assertTrue(grant.remoteKey.endsWith(".png"))
            assertEquals(7, UUID.fromString(grant.remoteKey.substringAfterLast('/').substringBefore('.')).version())
            assertEquals(clock.now + 600_000, grant.expiresAt)
            assertEquals(0L, fileCount())
            file(grant.remoteKey).assertError(HttpStatusCode.NotFound, "not_found")
            assertEquals(HttpStatusCode.NoContent, upload(grant.uploadUrl, "image/png", bytes).status)
            val url = file(grant.remoteKey).downloadLocation()
            val downloaded = client.get(url)
            assertEquals(HttpStatusCode.OK, downloaded.status)
            assertEquals("image/png", downloaded.headers[HttpHeaders.ContentType])
            assertEquals("private, max-age=600", downloaded.headers[HttpHeaders.CacheControl])
            assertEquals("nosniff", downloaded.headers["X-Content-Type-Options"])
            assertEquals("sandbox; default-src 'none'", downloaded.headers["Content-Security-Policy"])
            assertContentEquals(bytes, downloaded.bodyAsBytes())
            assertEquals(1L, fileCount())
            val entries = logs.list.map { it.formattedMessage }
            assertTrue(entries.any { "/v1/uploads/presign" in it })
            assertFalse(entries.any { url in it || grant.uploadUrl in it })
        } finally {
            logger.detachAppender(logs)
        }
    }

    @Test
    fun `S-18 applies media and purpose limits, rechecks bytes and type, removes partial file`() = app {
        presign(type = "application/pdf").assertError(HttpStatusCode.BadRequest, "validation_failed")
        presign(type = "image/*").assertError(HttpStatusCode.BadRequest, "validation_failed")
        presign(type = "image/png/broken").assertError(HttpStatusCode.BadRequest, "validation_failed")
        presign(purpose = "invalid").assertError(HttpStatusCode.BadRequest, "validation_failed")
        presign(purpose = "cover", type = "audio/mpeg").assertError(HttpStatusCode.BadRequest, "validation_failed")
        presign(bytes = 0).assertError(HttpStatusCode.BadRequest, "validation_failed")
        val limits = listOf(
            Triple("attachment", "image/png", 20L),
            Triple("attachment", "audio/mpeg", 50L),
            Triple("attachment", "video/mp4", 200L),
            Triple("thumbnail", "image/png", 5L),
            Triple("cover", "image/png", 20L),
        )
        for ((purpose, type, maxMiB) in limits) {
            val bytes = maxMiB * 1024 * 1024
            assertEquals(HttpStatusCode.OK, presign(purpose = purpose, type = type, bytes = bytes).status)
            presign(purpose = purpose, type = type, bytes = bytes + 1)
                .assertError(HttpStatusCode.PayloadTooLarge, "payload_too_large")
        }
        assertEquals(0L, fileCount())
        val grant = presign().grant()
        upload(grant.uploadUrl, "image/jpeg", ByteArray(4)).assertError(HttpStatusCode.BadRequest, "validation_failed")
        upload(grant.uploadUrl, "image/png", ByteArray(5)).assertError(HttpStatusCode.PayloadTooLarge, "payload_too_large")
        assertEquals(0L, fileCount())
        file(grant.remoteKey).assertError(HttpStatusCode.NotFound, "not_found")
        val original = byteArrayOf(1, 2, 3, 4)
        assertEquals(HttpStatusCode.NoContent, upload(grant.uploadUrl, "image/png", original).status)
        upload(grant.uploadUrl, "image/png", ByteArray(5)).assertError(HttpStatusCode.PayloadTooLarge, "payload_too_large")
        assertContentEquals(original, client.get(file(grant.remoteKey).downloadLocation()).bodyAsBytes())
        assertEquals(1L, fileCount())
    }

    @Test
    fun `S-18 cancellation after temporary file creation cleans up`() = app {
        val storage = checkNotNull(deps.v1).objects
        val grant = storage.presign(a, PresignRequest(UploadPurpose.ATTACHMENT, "image/png", 4))
        val directory = Files.createDirectories(root.resolve(grant.remoteKey).parent)
        FileSystems.getDefault().newWatchService().use { watcher ->
            directory.register(watcher, ENTRY_CREATE)
            coroutineScope {
                val body = ByteChannel()
                val task = async { storage.upload(grant.uploadUrl.substringAfterLast('/'), "image/png") { body } }
                val event = withContext(Dispatchers.IO) { watcher.poll(10, TimeUnit.SECONDS) }
                assertNotNull(event)
                assertTrue(event.pollEvents().any { it.context().toString().endsWith(".part") })
                task.cancelAndJoin()
            }
        }
        assertEquals(0L, fileCount())
    }

    @Test
    fun `S-19 denies cross-user files regardless of existence and invalid paths`() = app {
        val grant = presign().grant()
        file(grant.remoteKey, b).assertError(HttpStatusCode.Forbidden, "forbidden")
        assertEquals(HttpStatusCode.NoContent, upload(grant.uploadUrl, "image/png", ByteArray(4)).status)
        file(grant.remoteKey, b).assertError(HttpStatusCode.Forbidden, "forbidden")
        file(grant.remoteKey, null).assertError(HttpStatusCode.Unauthorized, "unauthorized")
        presign(user = null).assertError(HttpStatusCode.Unauthorized, "unauthorized")
        for (segment in listOf("%2E%2E%2F", "..%5C", "%252E%252E%252F")) {
            file("users/$a/attachment/$segment${grant.remoteKey.substringAfterLast('/')}")
                .assertError(HttpStatusCode.BadRequest, "validation_failed")
        }
        assertEquals(1L, fileCount())
    }

    @Test
    fun `S-20 rejects expired tampered and wrong-action signed tokens`() = app {
        val grant = presign().grant()
        val payload = byteArrayOf(1, 2, 3, 4)
        assertEquals(HttpStatusCode.NoContent, upload(grant.uploadUrl, "image/png", payload).status)
        val download = file(grant.remoteKey).downloadLocation()
        val uploadToken = grant.uploadUrl.substringAfterLast('/')
        val downloadToken = download.substringAfterLast('/')
        client.get("/v1/files/direct/$uploadToken").assertError(HttpStatusCode.Unauthorized, "unauthorized")
        upload("/v1/uploads/direct/$downloadToken", "image/png", payload).assertError(HttpStatusCode.Unauthorized, "unauthorized")
        fun tamper(url: String): String {
            val signature = url.substringAfterLast('.')
            return url.substringBeforeLast('.') + "." + (if (signature[0] == 'A') 'B' else 'A') + signature.drop(1)
        }
        upload(tamper(grant.uploadUrl), "image/png", payload).assertError(HttpStatusCode.Unauthorized, "unauthorized")
        client.get(tamper(download)).assertError(HttpStatusCode.Unauthorized, "unauthorized")
        clock.now = grant.expiresAt - 1
        assertContentEquals(payload, client.get(download).bodyAsBytes())
        clock.now++
        upload(grant.uploadUrl, "image/png", payload).assertError(HttpStatusCode.Unauthorized, "unauthorized")
        client.get(download).assertError(HttpStatusCode.Unauthorized, "unauthorized")
        assertEquals(1L, fileCount())
    }
}
