package desk.room.v1

import desk.room.LinkMetaService
import desk.room.SafeHttp
import io.ktor.server.application.ApplicationCall
import io.ktor.server.plugins.origin
import io.ktor.server.request.header
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.net.URI
import java.net.URLEncoder

/** 응답의 모든 필드는 항상 존재한다(값이 없으면 null). */
data class V1LinkPreview(
    val url: String,
    /** "video" | "music" | "link" */
    val type: String,
    val title: String?,
    val description: String?,
    val siteName: String?,
    val imageUrl: String?,
) {
    /** 서버의 기본 JSON 설정(`explicitNulls=false`)이 null 필드를 빼지 않도록 직접 만든다. */
    fun toJson(): JsonObject = JsonObject(
        mapOf(
            "url" to JsonPrimitive(url),
            "type" to JsonPrimitive(type),
            "title" to (title?.let(::JsonPrimitive) ?: JsonNull),
            "description" to (description?.let(::JsonPrimitive) ?: JsonNull),
            "siteName" to (siteName?.let(::JsonPrimitive) ?: JsonNull),
            "imageUrl" to (imageUrl?.let(::JsonPrimitive) ?: JsonNull),
        ),
    )
}

/**
 * 링크 미리보기. 1순위 oEmbed(알려진 4개 사이트), 2순위 HTML 의 `og:*`. 외부 사이트의 오류·시간 초과·크기 초과는
 * 오류로 올리지 않고 빈 값의 200 폴백으로 돌려준다(클라이언트는 절차적 썸네일로 넘어간다).
 * 막힌 주소(SSRF)만 [SafeHttp.Blocked] 로 올려 400 이 되게 한다.
 */
class V1LinkPreviewService(
    private val http: SafeHttp,
    private val nowMillis: () -> Long = System::currentTimeMillis,
    /** URL → oEmbed 엔드포인트(없으면 null). 테스트가 로컬 서버로 바꾼다. */
    private val oembedEndpoint: (String) -> String? = ::defaultOembedEndpoint,
) {
    private class Entry(val expiresAt: Long, val value: V1LinkPreview)

    private val cache = object : LinkedHashMap<String, Entry>() {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Entry>) = size > CACHE_MAX
    }
    private val json = Json { ignoreUnknownKeys = true }

    suspend fun preview(rawUrl: String): V1LinkPreview {
        val url = rawUrl.trim()
        synchronized(cache) { cache[url] }?.let { if (it.expiresAt > nowMillis()) return it.value }
        val (value, ttl) = try {
            fetch(url)
        } catch (e: SafeHttp.UnknownHost) {
            emptyPreview(url) to FALLBACK_TTL_MS
        } catch (e: SafeHttp.Blocked) {
            throw e // 막힌 주소는 캐시하지 않고 400 으로
        } catch (e: CancellationException) {
            throw e // 취소는 삼키지 않는다(H-ARCH-03)
        } catch (e: Exception) {
            emptyPreview(url) to FALLBACK_TTL_MS // IOException·시간 초과·파싱 실패 → 200 폴백
        }
        synchronized(cache) { cache[url] = Entry(nowMillis() + ttl, value) }
        return value
    }

    private suspend fun fetch(url: String): Pair<V1LinkPreview, Long> {
        val type = classify(url)
        oembedEndpoint(url)?.let { endpoint ->
            oembed(endpoint)?.let { o ->
                val title = o.str("title")
                val thumb = o.str("thumbnail_url")?.takeIf(::isHttpUrl)
                if (title != null || thumb != null) {
                    return V1LinkPreview(url, type, title?.take(MAX_TITLE), null, o.str("provider_name"), thumb) to SUCCESS_TTL_MS
                }
            }
        }
        val res = http.getAsync(url, MAX_BYTES, "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5")
        if (res.status !in 200..299) return emptyPreview(url) to FALLBACK_TTL_MS
        val contentType = res.contentType?.lowercase() ?: ""
        if (contentType.startsWith("image/")) {
            return V1LinkPreview(url, type, null, null, null, res.url.toString().takeIf(::isHttpUrl)) to SUCCESS_TTL_MS
        }
        val meta = LinkMetaService.parseHtml(url, res.url.toString(), String(res.body, charsetOf(contentType)))
        return V1LinkPreview(
            url = url,
            type = type,
            title = meta.title?.take(MAX_TITLE),
            description = meta.description?.take(MAX_DESCRIPTION),
            siteName = meta.siteName?.take(MAX_TITLE),
            imageUrl = meta.image?.takeIf(::isHttpUrl),
        ) to SUCCESS_TTL_MS
    }

    private suspend fun oembed(endpoint: String): JsonObject? = try {
        val res = http.getAsync(endpoint, 256 * 1024, "application/json")
        if (res.status !in 200..299) null else json.parseToJsonElement(String(res.body)).jsonObject
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        null // oEmbed 실패는 HTML 로 넘어간다(막힌 주소 포함)
    }

    private fun emptyPreview(url: String) = V1LinkPreview(url, classify(url), null, null, null, null)

    companion object {
        const val SUCCESS_TTL_MS = 86_400_000L
        const val FALLBACK_TTL_MS = 300_000L
        const val CACHE_MAX = 2000
        const val MAX_BYTES = 2 * 1024 * 1024
        private const val MAX_TITLE = 300
        private const val MAX_DESCRIPTION = 1000

        private fun JsonObject.str(k: String) = this[k]?.let { it as? JsonPrimitive }?.takeIf { it.isString }?.contentOrNull?.takeIf { it.isNotBlank() }

        private fun isHttpUrl(s: String) = runCatching { URI(s).scheme?.lowercase() in setOf("http", "https") }.getOrDefault(false)

        private fun charsetOf(contentType: String) =
            Regex("charset=([\\w-]+)").find(contentType)?.groupValues?.get(1)
                ?.let { runCatching { charset(it) }.getOrNull() } ?: Charsets.UTF_8

        private fun hostOf(url: String): String? =
            runCatching { URI(url.trim()).host?.lowercase()?.removePrefix("www.")?.removePrefix("m.") }.getOrNull()

        private fun hostIs(host: String, domain: String) = host == domain || host.endsWith(".$domain")

        fun classify(url: String): String {
            val host = hostOf(url) ?: return "link"
            return when {
                host == "music.youtube.com" -> "music"
                host == "youtu.be" || hostIs(host, "youtube.com") || hostIs(host, "vimeo.com") -> "video"
                hostIs(host, "spotify.com") || hostIs(host, "soundcloud.com") || host == "music.apple.com" -> "music"
                else -> "link"
            }
        }

        fun defaultOembedEndpoint(url: String): String? {
            val host = hostOf(url) ?: return null
            val enc = URLEncoder.encode(url, Charsets.UTF_8)
            return when {
                host == "music.youtube.com" -> null
                host == "youtu.be" || hostIs(host, "youtube.com") -> "https://www.youtube.com/oembed?format=json&url=$enc"
                hostIs(host, "spotify.com") -> "https://open.spotify.com/oembed?url=$enc"
                hostIs(host, "vimeo.com") -> "https://vimeo.com/api/oembed.json?url=$enc"
                hostIs(host, "soundcloud.com") -> "https://soundcloud.com/oembed?format=json&url=$enc"
                else -> null
            }
        }
    }
}

/** 슬라이딩 윈도우 레이트 리미터. 허용이면 null, 초과면 다시 시도할 때까지 남은 초를 돌려준다. */
class SlidingWindowRateLimiter(
    private val nowMillis: () -> Long = System::currentTimeMillis,
    private val windowMs: Long = 60_000,
) {
    private val hits = HashMap<String, ArrayDeque<Long>>()

    @Synchronized
    fun tryAcquire(key: String, limit: Int): Int? {
        val now = nowMillis()
        if (hits.size > MAX_KEYS) hits.entries.removeIf { (_, q) -> q.isEmpty() || now - q.last() >= windowMs }
        val q = hits.getOrPut(key) { ArrayDeque() }
        while (q.isNotEmpty() && now - q.first() >= windowMs) q.removeFirst()
        if (q.size >= limit) return (((q.first() + windowMs - now) + 999) / 1000).toInt().coerceAtLeast(1)
        q.addLast(now)
        return null
    }

    private companion object {
        const val MAX_KEYS = 10_000
    }
}

const val PREVIEW_IP_LIMIT = 10
const val PREVIEW_USER_LIMIT = 30

private fun ApplicationCall.clientIp(trustForwardedFor: Boolean): String {
    if (trustForwardedFor) {
        request.header("X-Forwarded-For")?.split(',')?.lastOrNull()?.trim()?.takeIf { it.isNotEmpty() }?.let { return it }
    }
    return request.origin.remoteAddress
}

fun Route.v1LinkPreviewRoute(svc: V1Services) {
    get("/link-preview") {
        // 로그인 사용자는 userId, 아니면 IP 로 센다. 잘못된 토큰은 익명으로 본다.
        val userId = call.optionalV1User(svc.accounts)
        val retryAfter = if (userId != null) svc.limiter.tryAcquire("u:$userId", PREVIEW_USER_LIMIT)
        else svc.limiter.tryAcquire("ip:${call.clientIp(svc.config.trustForwardedFor)}", PREVIEW_IP_LIMIT)
        if (retryAfter != null) {
            throw V1ApiException(V1ErrorCode.RATE_LIMITED, "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.", retryAfterSeconds = retryAfter)
        }
        val url = call.request.queryParameters["url"]?.trim()?.takeIf { it.isNotEmpty() }
            ?: throw v1Error(V1ErrorCode.VALIDATION_FAILED, "url 이 필요해요.")
        if (url.length > 2048) throw v1Error(V1ErrorCode.VALIDATION_FAILED, "url 이 너무 길어요.")
        call.respond(svc.preview.preview(url).toJson())
    }
}
