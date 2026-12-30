package desk.room.v1

import authkit.InvalidTokenException
import authkit.SupabaseAuthConfig
import authkit.SupabaseJwtVerifier
import io.ktor.http.HttpHeaders
import io.ktor.server.application.ApplicationCall
import io.ktor.server.request.header
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.slf4j.LoggerFactory
import java.nio.file.Path
import java.security.SecureRandom
import java.sql.Connection
import javax.sql.DataSource

/**
 * 로그인은 Supabase가 맡고, 서버는 토큰을 검증한 뒤 `v1_accounts` 에서 쓸 수 있는 계정인지만 본다.
 * 계정을 막을 때는 행을 지우지 않고 `deleted_at` 을 채운다. 행을 지우면 남은 토큰이 계정을 다시 만든다.
 * [verifier] 가 없으면(`SUPABASE_URL` 미설정) 모든 요청을 비로그인으로 본다.
 */
class V1Accounts(
    private val ds: DataSource,
    private val verifier: SupabaseJwtVerifier?,
    private val nowMillis: () -> Long = System::currentTimeMillis,
) {
    init {
        ds.connection.use { c ->
            c.createStatement().use {
                it.execute("CREATE TABLE IF NOT EXISTS v1_accounts (id VARCHAR(64) PRIMARY KEY, created_at BIGINT NOT NULL, deleted_at BIGINT)")
            }
        }
    }

    /** 유효한 토큰의 활성 계정이면 userId, 아니면 null. 키 조회(HTTP)는 DB 연결을 잡기 전에 끝난다(H-ARCH-01). */
    internal suspend fun authenticate(authHeader: String?): String? {
        if (verifier == null || authHeader == null) return null
        val userId = try {
            verifier.verifyBearerHeader(authHeader).id.toString()
        } catch (_: InvalidTokenException) {
            return null
        }
        return withContext(Dispatchers.IO) {
            ds.connection.use { c ->
                val active = isActive(c, userId) ?: run {
                    create(c, userId)
                    isActive(c, userId) // 동시에 온 다른 요청이 먼저 만들었을 수 있어 다시 읽는다
                }
                userId.takeIf { active == true }
            }
        }
    }

    /** 행이 없으면 null. */
    private fun isActive(c: Connection, userId: String): Boolean? =
        c.prepareStatement("SELECT deleted_at IS NULL FROM v1_accounts WHERE id = ?").use {
            it.setString(1, userId)
            it.executeQuery().use { rows -> if (rows.next()) rows.getBoolean(1) else null }
        }

    private fun create(c: Connection, userId: String) {
        c.prepareStatement("INSERT INTO v1_accounts (id, created_at) VALUES (?, ?) ON CONFLICT DO NOTHING").use {
            it.setString(1, userId)
            it.setLong(2, nowMillis())
            it.executeUpdate()
        }
    }
}

// ---------- 서비스 묶음·설정 ----------

class V1Config(
    /** 프록시 뒤에서 `X-Forwarded-For` 마지막 값을 클라이언트 IP 로 쓴다. 켜지 않으면 헤더를 무시한다(위조 방지). */
    val trustForwardedFor: Boolean = false,
)

class V1Services internal constructor(
    val accounts: V1Accounts,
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
            val fileSecret = env["FILE_SIGNING_SECRET"]?.takeIf { it.isNotEmpty() }?.toByteArray() ?: run {
                log.warn("FILE_SIGNING_SECRET not set; using ephemeral dev secret")
                ByteArray(32).also(SecureRandom()::nextBytes)
            }
            // desk 전용 Supabase 프로젝트이므로 allowedClientIds 는 정하지 않는다
            val supabase = SupabaseAuthConfig.fromEnvOrNull(env)
            if (supabase == null) log.warn("SUPABASE_URL not set; every authenticated /v1 route returns 401")
            return V1Services(
                accounts = V1Accounts(ds, supabase?.let(::SupabaseJwtVerifier)),
                preview = V1LinkPreviewService(desk.room.SafeHttp()),
                limiter = SlidingWindowRateLimiter(),
                sync = V1SyncStore(ds, zineWriteEnabled = env["ZINE_WRITE_ENABLED"] == "true"),
                objects = LocalSignedObjectStorage(Path.of(env["FILES_DIR"] ?: "./data/files").resolve(".v1-objects"), fileSecret),
                config = V1Config(env["TRUST_FORWARDED_FOR"] == "true"),
            )
        }
    }
}

/** 검증된 토큰의 `sub` 만 userId 로 인정한다(요청 바디·쿼리의 userId 는 읽지 않는다, H-ARCH-02). */
internal suspend fun ApplicationCall.requireV1User(accounts: V1Accounts): String =
    optionalV1User(accounts) ?: throw v1Error(V1ErrorCode.UNAUTHORIZED, "로그인이 필요해요.")

internal suspend fun ApplicationCall.optionalV1User(accounts: V1Accounts): String? =
    accounts.authenticate(request.header(HttpHeaders.Authorization))
