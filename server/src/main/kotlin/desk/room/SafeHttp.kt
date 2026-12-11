package desk.room

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.future.await
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.withTimeout
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.net.http.HttpTimeoutException
import java.time.Duration

/**
 * 사용자가 준 URL 을 서버가 대신 가져온다. 서버가 내부망을 찌르는 통로(SSRF)가 되지 않도록
 * 매 리다이렉트마다 호스트를 해석해 사설·루프백·링크로컬 주소를 막고, 응답 크기를 제한한다.
 *
 * 요청은 `sendAsync().await()` 로 보낸다(코루틴 스레드를 막지 않는다, H-ARCH-03).
 * `blockedAddress` 는 테스트에서만 바꾼다(운영은 항상 [isInternal]).
 */
class SafeHttp(
    private val allowPrivate: Boolean = false,
    private val timeout: Duration = Duration.ofSeconds(5),
    private val blockedAddress: (InetAddress) -> Boolean = ::isInternal,
) {
    open class Blocked(message: String) : RuntimeException(message)

    /** DNS 해석 실패. 막힌 주소가 아니라 "가져올 수 없음"이므로 `/v1` 은 200 폴백으로 처리한다(`/api` 는 기존처럼 400). */
    class UnknownHost(host: String) : Blocked("unknown host: $host")

    data class Fetched(val url: URI, val status: Int, val contentType: String?, val body: ByteArray)

    private val client: HttpClient = HttpClient.newBuilder()
        .followRedirects(HttpClient.Redirect.NEVER)
        .connectTimeout(timeout)
        .build()

    /** 본문은 [maxBytes] 에서 잘라 돌려준다. 총 소요 시간은 매 홉마다 [timeout] 을 넘지 않는다. */
    suspend fun getAsync(url: String, maxBytes: Int, accept: String = "*/*"): Fetched {
        var uri = parse(url)
        repeat(MAX_REDIRECTS + 1) {
            val req = HttpRequest.newBuilder(uri)
                .timeout(timeout)
                .header("User-Agent", USER_AGENT)
                .header("Accept", accept)
                .header("Accept-Language", "ko,en;q=0.8")
                .GET()
                .build()
            // 헤더와 본문을 합쳐 한 홉에 [timeout] 을 넘기지 않는다(본문을 천천히 흘리는 서버 대비)
            val hop = try {
                withTimeout(timeout.toMillis()) {
                    check(uri) // DNS 해석도 같은 홉 시간 제한 안에서, IO 스레드로
                    val res = client.sendAsync(req, HttpResponse.BodyHandlers.ofInputStream()).await()
                    try {
                        if (res.statusCode() in 300..399) {
                            res.body().close()
                            Hop(res, null)
                        } else {
                            Hop(res, runInterruptible(Dispatchers.IO) { res.body().use { readLimited(it, maxBytes) } })
                        }
                    } catch (t: Throwable) {
                        runCatching { res.body().close() }
                        throw t
                    }
                }
            } catch (e: TimeoutCancellationException) {
                // 우리 withTimeout 이 만든 취소만 변환한다. 호출자 쪽 취소(CancellationException)는 그대로 전파된다.
                throw HttpTimeoutException("timed out after ${timeout.toMillis()}ms")
            }
            val res = hop.res
            if (hop.body == null) {
                val loc = res.headers().firstValue("location").orElse(null) ?: throw Blocked("redirect without location")
                uri = parse(uri.resolve(loc).toString())
                return@repeat
            }
            return Fetched(uri, res.statusCode(), res.headers().firstValue("content-type").orElse(null), hop.body)
        }
        throw Blocked("too many redirects")
    }

    private class Hop(val res: HttpResponse<InputStream>, val body: ByteArray?)

    /** 한도를 넘으면 앞부분만 쓴다(HTML 은 head 만 있으면 된다). */
    private fun readLimited(input: InputStream, maxBytes: Int): ByteArray {
        val out = ByteArrayOutputStream()
        val buf = ByteArray(16 * 1024)
        while (out.size() < maxBytes) {
            val n = input.read(buf, 0, minOf(buf.size, maxBytes - out.size()))
            if (n < 0) break
            out.write(buf, 0, n)
        }
        return out.toByteArray()
    }

    private fun parse(url: String): URI {
        val u = try { URI(url.trim()) } catch (e: Exception) { throw Blocked("bad url") }
        if (u.scheme?.lowercase() !in setOf("http", "https") || u.host.isNullOrBlank()) throw Blocked("only http(s)")
        if (u.userInfo != null) throw Blocked("userinfo not allowed")
        return u
    }

    private suspend fun check(uri: URI) {
        if (allowPrivate) return
        val addrs = try {
            runInterruptible(Dispatchers.IO) { InetAddress.getAllByName(uri.host) }
        } catch (e: CancellationException) {
            throw e // 시간 초과·호출자 취소는 UnknownHost 로 바꾸지 않는다(H-ARCH-03)
        } catch (e: Exception) {
            throw UnknownHost(uri.host)
        }
        if (addrs.any { blockedAddress(it) }) throw Blocked("internal address")
    }

    companion object {
        private const val MAX_REDIRECTS = 5
        const val USER_AGENT = "Mozilla/5.0 (compatible; MessyRoomBot/0.1; +https://example.invalid/bot)"

        fun isInternal(a: InetAddress): Boolean {
            if (a.isLoopbackAddress || a.isAnyLocalAddress || a.isLinkLocalAddress || a.isSiteLocalAddress || a.isMulticastAddress) return true
            val b = a.address
            return when (a) {
                // 100.64.0.0/10 (CGNAT), 0.0.0.0/8
                is Inet4Address -> (b[0].toInt() and 0xff) == 100 && (b[1].toInt() and 0xc0) == 64 || b[0].toInt() == 0
                is Inet6Address -> {
                    // fc00::/7 (ULA)
                    if ((b[0].toInt() and 0xfe) == 0xfc) return true
                    // IPv4-mapped(::ffff:a.b.c.d)·IPv4-compatible(::a.b.c.d): 안에 든 IPv4 를 다시 검사한다
                    val zeros = (0 until 10).all { b[it].toInt() == 0 }
                    val mapped = zeros && (b[10].toInt() and 0xff) == 0xff && (b[11].toInt() and 0xff) == 0xff
                    val compat = zeros && b[10].toInt() == 0 && b[11].toInt() == 0
                    (mapped || compat) && isInternal(InetAddress.getByAddress(b.copyOfRange(12, 16)))
                }
                else -> false
            }
        }
    }
}
