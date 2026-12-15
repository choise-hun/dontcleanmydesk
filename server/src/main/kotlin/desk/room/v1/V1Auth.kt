package desk.room.v1

import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.request.header
import io.ktor.server.request.receive
import io.ktor.server.request.receiveText
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.post
import io.ktor.server.routing.route
import io.ktor.util.date.GMTDate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import org.slf4j.LoggerFactory
import java.nio.file.Path
import java.security.MessageDigest
import java.security.SecureRandom
import java.sql.Connection
import java.sql.SQLException
import java.util.Base64
import java.util.UUID
import javax.crypto.Mac
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec
import javax.sql.DataSource

// ---------- DTO ----------

@Serializable
data class V1User(val id: String, val email: String)

@Serializable
data class V1AuthResponse(val accessToken: String, val refreshToken: String, val user: V1User)

@Serializable
data class V1RefreshResponse(val accessToken: String, val refreshToken: String)

/** 값이 없거나 형식이 틀려도 400 `validation_failed` 로 돌려주려고 모두 nullable 로 받는다. */
@Serializable
data class V1Credentials(val email: String? = null, val password: String? = null)

@Serializable
data class V1RefreshRequest(val refreshToken: String? = null)

// ---------- JWT (HS256, 외부 라이브러리 없음) ----------

/** 서명 알고리즘은 HS256 하나로 고정한다. 헤더의 `alg` 를 믿고 분기하지 않는다. 비밀 키는 `toString`·로그에 나오지 않는다. */
class JwtCodec(secret: ByteArray, private val nowMillis: () -> Long = System::currentTimeMillis) {
    private val key = SecretKeySpec(secret.copyOf().also { require(it.size >= MIN_SECRET_BYTES) { "JWT_SECRET must be at least $MIN_SECRET_BYTES bytes" } }, "HmacSHA256")
    private val b64 = Base64.getUrlEncoder().withoutPadding()
    private val b64d = Base64.getUrlDecoder()

    fun issue(userId: String): String {
        val iat = nowMillis() / 1000
        val header = """{"alg":"HS256","typ":"JWT"}"""
        val payload = """{"iss":"$ISSUER","aud":"$AUDIENCE","sub":${JsonPrimitive(userId)},"iat":$iat,"exp":${iat + ACCESS_TTL_SECONDS}}"""
        val signing = b64.encodeToString(header.toByteArray()) + "." + b64.encodeToString(payload.toByteArray())
        return signing + "." + b64.encodeToString(sign(signing))
    }

    /** 유효하면 `sub`(userId), 아니면 null. */
    fun verify(token: String): String? = try {
        val parts = token.split('.')
        if (parts.size != 3) null else {
            val header = Json.parseToJsonElement(String(b64d.decode(parts[0]))).jsonObject
            val alg = header["alg"]?.jsonPrimitive?.takeIf { it.isString }?.content
            if (alg != "HS256") null
            else if (!MessageDigest.isEqual(sign(parts[0] + "." + parts[1]), b64d.decode(parts[2]))) null
            else claimsToUser(Json.parseToJsonElement(String(b64d.decode(parts[1]))).jsonObject)
        }
    } catch (e: Exception) {
        null // 깨진 base64·JSON 은 모두 "유효하지 않음"
    }

    private fun claimsToUser(c: JsonObject): String? {
        fun str(k: String) = c[k]?.jsonPrimitive?.takeIf { it.isString }?.contentOrNull
        val now = nowMillis() / 1000
        val exp = c["exp"]?.jsonPrimitive?.longOrNull ?: return null
        val iat = c["iat"]?.jsonPrimitive?.longOrNull ?: return null
        if (str("iss") != ISSUER || str("aud") != AUDIENCE) return null
        if (exp <= now || iat > now + CLOCK_SKEW_SECONDS) return null
        return str("sub")?.takeIf { it.isNotBlank() }
    }

    private fun sign(data: String): ByteArray = Mac.getInstance("HmacSHA256").also { it.init(key) }.doFinal(data.toByteArray())

    override fun toString() = "JwtCodec(***)"

    companion object {
        const val ISSUER = "dontcleanmydesk"
        const val AUDIENCE = "dontcleanmydesk-client"
        const val ACCESS_TTL_SECONDS = 900L
        const val CLOCK_SKEW_SECONDS = 60L
        const val MIN_SECRET_BYTES = 32
    }
}

// ---------- 비밀번호: PBKDF2-HMAC-SHA256 ----------

object PasswordHasher {
    private const val ITERATIONS = 210_000
    private val random = SecureRandom()

    fun hash(password: String): String {
        val salt = ByteArray(16).also(random::nextBytes)
        return "pbkdf2_sha256\$$ITERATIONS\$${b64(salt)}\$${b64(derive(password, salt, ITERATIONS))}"
    }

    fun verify(password: String, stored: String): Boolean {
        val p = stored.split('$')
        if (p.size != 4 || p[0] != "pbkdf2_sha256") return false
        return try {
            val iterations = p[1].toInt()
            if (iterations !in 1..1_000_000) return false
            MessageDigest.isEqual(derive(password, Base64.getDecoder().decode(p[2]), iterations), Base64.getDecoder().decode(p[3]))
        } catch (e: IllegalArgumentException) {
            false
        }
    }

    private fun derive(password: String, salt: ByteArray, iterations: Int): ByteArray {
        val spec = PBEKeySpec(password.toCharArray(), salt, iterations, 256)
        try {
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
        } finally {
            spec.clearPassword()
        }
    }

    private fun b64(b: ByteArray) = Base64.getEncoder().encodeToString(b)
}

// ---------- 서비스 ----------

private fun <T> DataSource.tx(block: (Connection) -> T): T = connection.use { c ->
    c.autoCommit = false
    try {
        block(c).also { c.commit() }
    } catch (e: Throwable) {
        c.rollback()
        throw e
    }
}

/** 이메일+비밀번호 계정과 refresh 토큰. DB 접근은 호출자가 `Dispatchers.IO` 로 감싼다(서비스 메서드 안에서 처리). 외부 I/O 는 없다. */
class V1AuthService(
    private val ds: DataSource,
    private val jwt: JwtCodec,
    private val nowMillis: () -> Long = System::currentTimeMillis,
) {
    private val random = SecureRandom()

    init {
        ds.connection.use { c ->
            c.createStatement().use { s ->
                s.execute(
                    "CREATE TABLE IF NOT EXISTS v1_users (id VARCHAR(64) PRIMARY KEY, email VARCHAR(320) NOT NULL UNIQUE, " +
                        "password_hash VARCHAR(255) NOT NULL, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL, deleted_at BIGINT)",
                )
                s.execute(
                    "CREATE TABLE IF NOT EXISTS v1_refresh_tokens (token_hash VARCHAR(64) PRIMARY KEY, user_id VARCHAR(64) NOT NULL, " +
                        "expires_at BIGINT NOT NULL, revoked_at BIGINT, created_at BIGINT NOT NULL)",
                )
                s.execute("CREATE INDEX IF NOT EXISTS idx_v1_refresh_user ON v1_refresh_tokens (user_id)")
            }
        }
    }

    suspend fun register(emailRaw: String?, password: String?): V1AuthResponse {
        val email = validEmail(emailRaw)
        val pw = validPassword(password)
        return withContext(Dispatchers.IO) {
            val hash = PasswordHasher.hash(pw) // 무거운 계산은 트랜잭션 밖에서
            val id = UUID.randomUUID().toString()
            val now = nowMillis()
            try {
                ds.tx { c ->
                    c.prepareStatement("INSERT INTO v1_users (id, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").use {
                        it.setString(1, id); it.setString(2, email); it.setString(3, hash); it.setLong(4, now); it.setLong(5, now)
                        it.executeUpdate()
                    }
                    val refresh = insertRefresh(c, id, now)
                    V1AuthResponse(jwt.issue(id), refresh, V1User(id, email))
                }
            } catch (e: SQLException) {
                if (e.sqlState == UNIQUE_VIOLATION) throw v1Error(V1ErrorCode.VALIDATION_FAILED, "이미 가입된 이메일이에요.", HttpStatusCode.Conflict)
                throw e
            }
        }
    }

    suspend fun login(emailRaw: String?, password: String?): V1AuthResponse {
        val email = emailRaw?.trim()?.lowercase()?.takeIf { it.isNotEmpty() && it.length <= MAX_EMAIL }
        if (email == null || password.isNullOrEmpty() || password.length > MAX_PASSWORD) {
            throw v1Error(V1ErrorCode.VALIDATION_FAILED, "이메일과 비밀번호를 입력해 주세요.")
        }
        return withContext(Dispatchers.IO) {
            val row = ds.connection.use { c ->
                c.prepareStatement("SELECT id, password_hash FROM v1_users WHERE email = ? AND deleted_at IS NULL").use {
                    it.setString(1, email)
                    it.executeQuery().use { rs -> if (rs.next()) rs.getString(1) to rs.getString(2) else null }
                }
            }
            // 없는 계정도 같은 시간만큼 해시 계산을 해서 응답 시간으로 가입 여부를 알 수 없게 한다
            val ok = PasswordHasher.verify(password, row?.second ?: DUMMY_HASH) && row != null
            if (!ok) throw v1Error(V1ErrorCode.UNAUTHORIZED, "이메일 또는 비밀번호가 맞지 않아요.")
            val userId = row!!.first
            val refresh = ds.tx { c -> insertRefresh(c, userId, nowMillis()) }
            V1AuthResponse(jwt.issue(userId), refresh, V1User(userId, email))
        }
    }

    /** refresh 토큰을 한 번 쓰면 즉시 폐기하고 새 쌍을 준다. 폐기 UPDATE 의 영향 행 수로 동시 재사용을 막는다. */
    suspend fun refresh(raw: String?): V1RefreshResponse {
        val token = raw?.takeIf { it.isNotBlank() } ?: throw invalidRefresh()
        return withContext(Dispatchers.IO) {
            val hash = sha256Hex(token)
            val now = nowMillis()
            ds.tx { c ->
                val userId = c.prepareStatement("SELECT user_id, expires_at, revoked_at FROM v1_refresh_tokens WHERE token_hash = ?").use {
                    it.setString(1, hash)
                    it.executeQuery().use { rs ->
                        if (!rs.next()) throw invalidRefresh()
                        rs.getLong(3)
                        if (!rs.wasNull() || rs.getLong(2) <= now) throw invalidRefresh()
                        rs.getString(1)
                    }
                }
                val revoked = c.prepareStatement("UPDATE v1_refresh_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL").use {
                    it.setLong(1, now); it.setString(2, hash)
                    it.executeUpdate()
                }
                if (revoked != 1) throw invalidRefresh()
                if (!isActiveUser(c, userId)) throw invalidRefresh()
                V1RefreshResponse(jwt.issue(userId), insertRefresh(c, userId, now))
            }
        }
    }

    /** [raw] 가 있으면 그 토큰만, 없으면 이 사용자의 활성 토큰 전부를 폐기한다(다른 사용자의 토큰은 건드리지 않는다). */
    suspend fun logout(userId: String, raw: String?) {
        withContext(Dispatchers.IO) {
            val now = nowMillis()
            ds.tx { c ->
                if (raw.isNullOrBlank()) {
                    c.prepareStatement("UPDATE v1_refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").use {
                        it.setLong(1, now); it.setString(2, userId); it.executeUpdate()
                    }
                } else {
                    c.prepareStatement("UPDATE v1_refresh_tokens SET revoked_at = ? WHERE token_hash = ? AND user_id = ? AND revoked_at IS NULL").use {
                        it.setLong(1, now); it.setString(2, sha256Hex(raw)); it.setString(3, userId); it.executeUpdate()
                    }
                }
            }
        }
    }

    internal suspend fun activeAccessUser(token: String): String? {
        val userId = jwt.verify(token) ?: return null
        return withContext(Dispatchers.IO) {
            ds.connection.use { connection -> userId.takeIf { isActiveUser(connection, it) } }
        }
    }

    private fun isActiveUser(connection: Connection, userId: String): Boolean =
        connection.prepareStatement("SELECT 1 FROM v1_users WHERE id = ? AND deleted_at IS NULL").use {
            it.setString(1, userId)
            it.executeQuery().use { rows -> rows.next() }
        }

    private fun insertRefresh(c: Connection, userId: String, now: Long): String {
        val raw = ByteArray(32).also(random::nextBytes).let { Base64.getUrlEncoder().withoutPadding().encodeToString(it) }
        c.prepareStatement("INSERT INTO v1_refresh_tokens (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").use {
            it.setString(1, sha256Hex(raw)); it.setString(2, userId); it.setLong(3, now + REFRESH_TTL_MS); it.setLong(4, now)
            it.executeUpdate()
        }
        return raw
    }

    private fun invalidRefresh() = v1Error(V1ErrorCode.UNAUTHORIZED, "다시 로그인해 주세요.")

    private fun validEmail(raw: String?): String {
        val e = raw?.trim()?.lowercase()
        if (e.isNullOrEmpty() || e.length > MAX_EMAIL || !EMAIL.matches(e)) throw v1Error(V1ErrorCode.VALIDATION_FAILED, "이메일 형식을 확인해 주세요.")
        return e
    }

    private fun validPassword(raw: String?): String {
        if (raw == null || raw.length < MIN_PASSWORD || raw.length > MAX_PASSWORD) {
            throw v1Error(V1ErrorCode.VALIDATION_FAILED, "비밀번호는 $MIN_PASSWORD~${MAX_PASSWORD}자로 입력해 주세요.")
        }
        return raw
    }

    companion object {
        const val REFRESH_TTL_MS = 2_592_000_000L // 30일
        private const val UNIQUE_VIOLATION = "23505"
        private const val MAX_EMAIL = 320
        private const val MIN_PASSWORD = 8
        private const val MAX_PASSWORD = 128
        private val EMAIL = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")
        private val DUMMY_HASH: String by lazy { PasswordHasher.hash("dummy-password-for-timing") }

        fun sha256Hex(s: String): String = MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }
    }
}

// ---------- 서비스 묶음·설정 ----------

class V1Config(
    /** refresh 쿠키에 `Secure` 를 붙인다(HTTPS 운영). */
    val cookieSecure: Boolean = false,
    /** 프록시 뒤에서 `X-Forwarded-For` 마지막 값을 클라이언트 IP 로 쓴다. 켜지 않으면 헤더를 무시한다(위조 방지). */
    val trustForwardedFor: Boolean = false,
)

class V1Services internal constructor(
    val auth: V1AuthService,
    val jwt: JwtCodec,
    val preview: V1LinkPreviewService,
    val limiter: SlidingWindowRateLimiter,
    internal val sync: V1SyncStore,
    internal val objects: ObjectStorage,
    val config: V1Config = V1Config(),
) {
    companion object {
        private val log = LoggerFactory.getLogger("desk.room.v1")

        /** 운영 기본값. `/v1` 링크 미리보기는 사설 주소 허용 옵션이 없다(`allowPrivate=false` 고정). */
        fun create(ds: DataSource, env: Map<String, String> = System.getenv()): V1Services {
            val secret = env["JWT_SECRET"]?.takeIf { it.isNotEmpty() }?.toByteArray() ?: run {
                log.warn("JWT_SECRET not set; using ephemeral dev secret")
                ByteArray(32).also(SecureRandom()::nextBytes)
            }
            val jwt = JwtCodec(secret) // 32바이트 미만이면 기동 실패
            return V1Services(
                auth = V1AuthService(ds, jwt),
                jwt = jwt,
                preview = V1LinkPreviewService(desk.room.SafeHttp()),
                limiter = SlidingWindowRateLimiter(),
                sync = V1SyncStore(ds),
                objects = LocalSignedObjectStorage(Path.of(env["FILES_DIR"] ?: "./data/files").resolve(".v1-objects"), secret),
                config = V1Config(env["COOKIE_SECURE"] == "true", env["TRUST_FORWARDED_FOR"] == "true"),
            )
        }
    }
}

// ---------- 라우트 ----------

const val REFRESH_COOKIE = "dcmd_refresh"

private fun ApplicationCall.bearer(): String? =
    request.header(HttpHeaders.Authorization)?.takeIf { it.startsWith("Bearer ", ignoreCase = true) }?.substring(7)?.trim()

/** 유효한 access JWT 의 `sub` 만 userId 로 인정한다(요청 바디·쿼리의 userId 는 읽지 않는다, H-ARCH-02). */
internal suspend fun ApplicationCall.requireV1User(auth: V1AuthService): String =
    optionalV1User(auth) ?: throw v1Error(V1ErrorCode.UNAUTHORIZED, "로그인이 필요해요.")

internal suspend fun ApplicationCall.optionalV1User(auth: V1AuthService): String? =
    bearer()?.let { auth.activeAccessUser(it) }

private fun ApplicationCall.setRefreshCookie(value: String, config: V1Config) {
    response.cookies.append(
        name = REFRESH_COOKIE,
        value = value,
        maxAge = V1AuthService.REFRESH_TTL_MS / 1000,
        path = "/v1/auth",
        secure = config.cookieSecure,
        httpOnly = true,
        extensions = mapOf("SameSite" to "Lax"),
    )
}

private fun ApplicationCall.clearRefreshCookie() {
    response.cookies.append(
        name = REFRESH_COOKIE,
        value = "",
        maxAge = 0,
        expires = GMTDate.START,
        path = "/v1/auth",
        httpOnly = true,
        extensions = mapOf("SameSite" to "Lax"),
    )
}

/** 바디가 비어 있어도(쿠키만 보내는 웹) 오류가 나지 않게 직접 읽는다. 깨진 JSON 은 400. */
private suspend fun ApplicationCall.optionalRefreshToken(): String? {
    val text = receiveText()
    val fromBody = if (text.isBlank()) null else try {
        Json { ignoreUnknownKeys = true }.decodeFromString<V1RefreshRequest>(text).refreshToken
    } catch (e: kotlinx.serialization.SerializationException) {
        throw v1Error(V1ErrorCode.VALIDATION_FAILED, "요청 본문이 올바르지 않아요.")
    }
    return fromBody?.takeIf { it.isNotBlank() } ?: request.cookies[REFRESH_COOKIE]?.takeIf { it.isNotBlank() }
}

fun Route.v1AuthRoutes(svc: V1Services) {
    route("/auth") {
        post("/register") {
            val req = call.receive<V1Credentials>()
            val res = svc.auth.register(req.email, req.password)
            call.setRefreshCookie(res.refreshToken, svc.config)
            call.respond(HttpStatusCode.Created, res)
        }
        post("/login") {
            val req = call.receive<V1Credentials>()
            val res = svc.auth.login(req.email, req.password)
            call.setRefreshCookie(res.refreshToken, svc.config)
            call.respond(HttpStatusCode.OK, res)
        }
        post("/refresh") {
            val res = svc.auth.refresh(call.optionalRefreshToken())
            call.setRefreshCookie(res.refreshToken, svc.config)
            call.respond(HttpStatusCode.OK, res)
        }
        post("/logout") {
            val userId = call.requireV1User(svc.auth)
            svc.auth.logout(userId, call.optionalRefreshToken())
            call.clearRefreshCookie()
            call.respond(HttpStatusCode.NoContent)
        }
    }
}
