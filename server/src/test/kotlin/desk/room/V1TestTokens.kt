package desk.room

import authkit.JwksProvider
import authkit.StaticJwksProvider
import authkit.SupabaseAuthConfig
import authkit.SupabaseJwtVerifier
import java.math.BigInteger
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64

/** Supabase가 내주는 것과 같은 모양의 ES256 토큰을 만든다. 키는 실행할 때마다 새로 만들고 파일로 두지 않는다. */
object V1TestTokens {
    const val ISSUER = "https://desk-test.supabase.co/auth/v1"
    const val OTHER_ISSUER = "https://other-app.supabase.co/auth/v1"
    private const val KID = "desk-test-key"

    private val encoder = Base64.getUrlEncoder().withoutPadding()
    private val desk = keyPair()
    val otherKey: PrivateKey = keyPair().private

    val jwks: String = (desk.public as ECPublicKey).w.let {
        """{"keys":[{"kty":"EC","crv":"P-256","alg":"ES256","use":"sig","kid":"$KID","x":"${coordinate(it.affineX)}","y":"${coordinate(it.affineY)}"}]}"""
    }

    private fun keyPair(): KeyPair =
        KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()

    private fun coordinate(n: BigInteger): String {
        val raw = n.toByteArray().dropWhile { it == 0.toByte() }.toByteArray()
        return encoder.encodeToString(ByteArray(32 - raw.size) + raw)
    }

    fun encode(text: String): String = encoder.encodeToString(text.toByteArray())

    fun verifier(clock: TestClock, provider: JwksProvider = StaticJwksProvider.fromJwksJson(jwks)): SupabaseJwtVerifier {
        val javaClock = object : Clock() {
            override fun getZone(): ZoneId = ZoneOffset.UTC
            override fun withZone(zone: ZoneId?): Clock = this
            override fun instant(): Instant = Instant.ofEpochMilli(clock.now)
        }
        return SupabaseJwtVerifier(SupabaseAuthConfig(ISSUER, jwksProvider = provider, clock = javaClock))
    }

    /** 정상 클레임에서 [changes] 만 바꾼다. 값은 JSON 원문이다. */
    fun payload(userId: String, nowMillis: Long, vararg changes: Pair<String, String>): String =
        (linkedMapOf(
            "iss" to "\"$ISSUER\"",
            "aud" to "\"authenticated\"",
            "sub" to "\"$userId\"",
            "email" to "\"$userId@example.test\"",
            "iat" to "${nowMillis / 1000}",
            "exp" to "${nowMillis / 1000 + 3600}",
            "is_anonymous" to "false",
        ) + changes).entries.joinToString(",", "{", "}") { "\"${it.key}\":${it.value}" }

    fun issue(userId: String, nowMillis: Long, vararg changes: Pair<String, String>, key: PrivateKey = desk.private): String {
        val input = encode("""{"alg":"ES256","typ":"JWT","kid":"$KID"}""") + "." + encode(payload(userId, nowMillis, *changes))
        val signature = Signature.getInstance("SHA256withECDSAinP1363Format").run {
            initSign(key)
            update(input.toByteArray())
            sign()
        }
        return "$input.${encoder.encodeToString(signature)}"
    }

    /** 다른 앱의 Supabase 프로젝트가 정상 발급한 토큰의 세 경우(V14). */
    fun foreign(userId: String, nowMillis: Long): Map<String, String> = mapOf(
        "발급자만 다름" to issue(userId, nowMillis, "iss" to "\"$OTHER_ISSUER\""),
        "키만 다름" to issue(userId, nowMillis, key = otherKey),
        "둘 다 다름" to issue(userId, nowMillis, "iss" to "\"$OTHER_ISSUER\"", key = otherKey),
    )
}
