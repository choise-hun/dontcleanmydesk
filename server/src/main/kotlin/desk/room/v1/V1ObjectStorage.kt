package desk.room.v1

import io.ktor.http.BadContentTypeFormatException
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.OutgoingContent
import io.ktor.server.request.header
import io.ktor.server.request.receive
import io.ktor.server.request.receiveChannel
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.response.respondRedirect
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import io.ktor.server.routing.put
import io.ktor.util.cio.readChannel
import io.ktor.utils.io.ByteReadChannel
import io.ktor.utils.io.readAvailable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.DataInputStream
import java.io.DataOutputStream
import java.nio.file.Files
import java.nio.file.NoSuchFileException
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

internal interface ObjectStorage {
    fun presign(userId: String, request: PresignRequest): PresignResponse
    suspend fun upload(token: String, contentType: String?, body: suspend () -> ByteReadChannel)
    suspend fun signedDownload(userId: String, remoteKey: String): String
    suspend fun download(token: String): OutgoingContent
}

internal class LocalSignedObjectStorage(
    root: Path,
    secret: ByteArray,
    private val nowMillis: () -> Long = System::currentTimeMillis,
) : ObjectStorage {
    init {
        require(secret.size >= MIN_SECRET_BYTES) { "FILE_SIGNING_SECRET must be at least $MIN_SECRET_BYTES bytes" }
    }

    private val root = root.toAbsolutePath().normalize()
    private val signingKey = SecretKeySpec(secret.copyOf(), "HmacSHA256")
    private val encoder = Base64.getUrlEncoder().withoutPadding()
    private val decoder = Base64.getUrlDecoder()
    private val random = SecureRandom()

    @Serializable
    private enum class Action { UPLOAD, DOWNLOAD }

    @Serializable
    private data class Grant(
        val action: Action,
        val remoteKey: String,
        val expiresAt: Long,
        val mimeType: String? = null,
        val bytes: Long? = null,
    )

    override fun presign(userId: String, request: PresignRequest): PresignResponse {
        val contentType = parseMime(request.mimeType)
        checkSize(request.purpose, contentType, request.bytes)
        val now = nowMillis()
        val key = "users/$userId/${request.purpose.path}/${uuidV7(now)}.${extension(contentType)}"
        keyMatch(key)
        val expiresAt = now + TTL_MS
        val grant = Grant(Action.UPLOAD, key, expiresAt, contentType.toString(), request.bytes)
        return PresignResponse("/v1/uploads/direct/${encode(grant)}", key, expiresAt)
    }

    override suspend fun upload(token: String, contentType: String?, body: suspend () -> ByteReadChannel) {
        val grant = decode(token, Action.UPLOAD)
        val mime = parseMime(contentType)
        if (mime.toString() != grant.mimeType) invalid("Content-Type이 사전 서명 값과 일치해야 해요.")
        val limit = checkNotNull(grant.bytes)
        val destination = resolve(grant.remoteKey)
        val channel = body()
        withContext(Dispatchers.IO) {
            Files.createDirectories(destination.parent)
            val temporary = Files.createTempFile(destination.parent, ".upload-", ".part")
            try {
                DataOutputStream(Files.newOutputStream(temporary).buffered()).use { output ->
                    // One atomic rename publishes metadata and bytes together.
                    output.writeUTF(mime.toString())
                    val buffer = ByteArray(64 * 1024)
                    var remaining = limit
                    while (true) {
                        ensureActive()
                        val count = channel.readAvailable(buffer, 0, minOf(buffer.size.toLong(), remaining + 1).toInt())
                        if (count < 0) break
                        if (count > remaining) tooLarge()
                        output.write(buffer, 0, count)
                        remaining -= count
                    }
                }
                ensureActive()
                Files.move(temporary, destination, ATOMIC_MOVE, REPLACE_EXISTING)
            } finally {
                Files.deleteIfExists(temporary)
            }
        }
    }

    override suspend fun signedDownload(userId: String, remoteKey: String): String {
        val owner = keyMatch(remoteKey).groupValues[1]
        if (owner != userId) throw v1Error(V1ErrorCode.FORBIDDEN, "이 파일에 접근할 수 없어요.")
        if (!withContext(Dispatchers.IO) { Files.isRegularFile(resolve(remoteKey)) }) missingFile()
        val grant = Grant(Action.DOWNLOAD, remoteKey, nowMillis() + TTL_MS)
        return "/v1/files/direct/${encode(grant)}"
    }

    override suspend fun download(token: String): OutgoingContent {
        val grant = decode(token, Action.DOWNLOAD)
        val path = resolve(grant.remoteKey)
        val mime = withContext(Dispatchers.IO) {
            try {
                DataInputStream(Files.newInputStream(path)).use { it.readUTF() }
            } catch (missing: NoSuchFileException) {
                missingFile()
            }
        }
        // The token fixes the MIME for a key, including when the same upload is retried.
        return object : OutgoingContent.ReadChannelContent() {
            override val contentType = ContentType.parse(mime)
            override fun readFrom(): ByteReadChannel = path.readChannel(start = 2L + mime.length)
        }
    }

    private fun keyMatch(key: String): MatchResult =
        REMOTE_KEY.matchEntire(key) ?: invalid("파일 키 형식이 올바르지 않아요.")

    private fun resolve(remoteKey: String): Path {
        keyMatch(remoteKey)
        val path = root.resolve(remoteKey).normalize()
        require(path.startsWith(root))
        return path
    }

    private fun encode(grant: Grant): String {
        val payload = encoder.encodeToString(Json.encodeToString(grant).toByteArray())
        return "$payload.${encoder.encodeToString(sign(payload))}"
    }

    private fun decode(token: String, action: Action): Grant {
        if (token.length > MAX_TOKEN_LENGTH) unauthorized()
        val parts = token.split('.', limit = 3)
        if (parts.size != 2) unauthorized()
        val grant = try {
            val (payload, signature) = parts
            if (!MessageDigest.isEqual(encoder.encode(sign(payload)), signature.toByteArray())) unauthorized()
            Json.decodeFromString<Grant>(decoder.decode(payload).decodeToString())
        } catch (badEncoding: IllegalArgumentException) {
            unauthorized()
        }
        if (grant.action != action || nowMillis() >= grant.expiresAt) unauthorized()
        return grant
    }

    private fun sign(payload: String): ByteArray = Mac.getInstance("HmacSHA256").also { it.init(signingKey) }
        .doFinal("v1-object.$payload".toByteArray())

    private fun uuidV7(now: Long): UUID {
        val high = ((now and 0xffffffffffffL) shl 16) or 0x7000L or random.nextInt(4096).toLong()
        val low = (random.nextLong() and 0x3fffffffffffffffL) or Long.MIN_VALUE
        return UUID(high, low)
    }

    private fun parseMime(raw: String?): ContentType {
        if (raw == null || raw.length !in 1..MAX_MIME_LENGTH || raw.any { it !in ' '..'~' }) {
            invalid("파일 MIME 유형이 올바르지 않아요.")
        }
        val parsed = try {
            ContentType.parse(raw)
        } catch (badMime: BadContentTypeFormatException) {
            invalid("파일 MIME 유형이 올바르지 않아요.")
        }
        val type = parsed.contentType.lowercase()
        val subtype = parsed.contentSubtype.lowercase()
        if (type !in MEDIA_LIMITS || !MIME_SUBTYPE.matches(subtype)) invalid("지원하지 않는 파일 MIME 유형이에요.")
        return ContentType(type, subtype, parsed.parameters)
    }

    private fun checkSize(purpose: UploadPurpose, type: ContentType, bytes: Long) {
        if (bytes <= 0 || (purpose != UploadPurpose.ATTACHMENT && type.contentType != "image")) {
            invalid("파일 용도, MIME 유형 또는 크기가 올바르지 않아요.")
        }
        val max = when (purpose) {
            UploadPurpose.ATTACHMENT -> MEDIA_LIMITS.getValue(type.contentType)
            UploadPurpose.THUMBNAIL -> 5
            UploadPurpose.COVER -> 20
        }
        if (bytes > max * MIB) tooLarge()
    }

    private fun extension(type: ContentType): String = when (type.contentSubtype) {
        "jpeg" -> "jpg"
        "mpeg" -> if (type.contentType == "audio") "mp3" else "mpeg"
        "quicktime" -> "mov"
        "svg+xml" -> "svg"
        else -> type.contentSubtype.takeIf { SIMPLE_EXTENSION.matches(it) } ?: "bin"
    }

    private companion object {
        const val MIN_SECRET_BYTES = 32
        const val MIB = 1024L * 1024L
        const val TTL_MS = 600_000L
        const val MAX_TOKEN_LENGTH = 2048
        const val MAX_MIME_LENGTH = 255
        val MEDIA_LIMITS = mapOf("image" to 20, "audio" to 50, "video" to 200)
        val MIME_SUBTYPE = Regex("[a-z0-9][a-z0-9!#%&'+.^_`|~\\$-]*")
        val SIMPLE_EXTENSION = Regex("[a-z0-9]{1,16}")
        val REMOTE_KEY = Regex(
            "users/([A-Za-z0-9_-]{1,64})/(attachment|thumbnail|cover)/" +
                "[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.[a-z0-9]{1,16}",
        )

        fun invalid(message: String): Nothing = throw v1Error(V1ErrorCode.VALIDATION_FAILED, message)
        fun tooLarge(): Nothing = throw v1Error(V1ErrorCode.PAYLOAD_TOO_LARGE, "파일 크기 한도를 초과했어요.")
        fun unauthorized(): Nothing = throw v1Error(V1ErrorCode.UNAUTHORIZED, "서명이 올바르지 않거나 만료됐어요.")
        fun missingFile(): Nothing = throw v1Error(V1ErrorCode.NOT_FOUND, "파일을 찾을 수 없어요.")
    }
}

internal fun Route.v1UploadRoutes(services: V1Services) {
    post("/uploads/presign") {
        val userId = call.requireV1User(services.accounts)
        val request = call.receive<PresignRequest>()
        call.response.header(HttpHeaders.CacheControl, "private, no-store")
        call.respond(services.objects.presign(userId, request))
    }
    put("/uploads/direct/{token}") {
        services.objects.upload(checkNotNull(call.parameters["token"]), call.request.header(HttpHeaders.ContentType)) {
            call.receiveChannel()
        }
        call.respond(HttpStatusCode.NoContent)
    }
    get("/files/direct/{token}") {
        val content = services.objects.download(checkNotNull(call.parameters["token"]))
        call.response.header(HttpHeaders.CacheControl, "private, max-age=600")
        call.response.header("X-Content-Type-Options", "nosniff")
        call.response.header("Content-Security-Policy", "sandbox; default-src 'none'")
        call.response.header("Referrer-Policy", "no-referrer")
        call.respond(content)
    }
    get("/files/{remoteKey...}") {
        val userId = call.requireV1User(services.accounts)
        val key = call.parameters.getAll("remoteKey").orEmpty().joinToString("/")
        val location = services.objects.signedDownload(userId, key)
        call.response.header(HttpHeaders.CacheControl, "private, no-store")
        call.respondRedirect(location)
    }
}
