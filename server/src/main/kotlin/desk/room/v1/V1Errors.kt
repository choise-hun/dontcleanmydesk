package desk.room.v1

import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.request.path
import io.ktor.server.response.header
import io.ktor.server.response.respond
import kotlinx.serialization.Serializable

/** `/v1` 공통 에러 코드(요구사항 7장). 이 7개 밖의 코드는 쓰지 않는다(H-ARCH-04). */
enum class V1ErrorCode(val wire: String, val defaultStatus: HttpStatusCode) {
    UNAUTHORIZED("unauthorized", HttpStatusCode.Unauthorized),
    FORBIDDEN("forbidden", HttpStatusCode.Forbidden),
    NOT_FOUND("not_found", HttpStatusCode.NotFound),
    VALIDATION_FAILED("validation_failed", HttpStatusCode.BadRequest),
    RATE_LIMITED("rate_limited", HttpStatusCode.TooManyRequests),
    PAYLOAD_TOO_LARGE("payload_too_large", HttpStatusCode.PayloadTooLarge),
    INTERNAL("internal", HttpStatusCode.InternalServerError),
}

@Serializable
data class V1ErrorDetail(val code: String, val message: String)

@Serializable
data class V1ErrorBody(val error: V1ErrorDetail)

/** 라우트·서비스에서 던지면 `/v1` 규격의 에러 응답으로 바뀐다. [status] 는 같은 코드의 다른 상태(예: 중복 가입 409)를 위한 것이다. */
class V1ApiException(
    val code: V1ErrorCode,
    message: String,
    val status: HttpStatusCode = code.defaultStatus,
    val retryAfterSeconds: Int? = null,
) : RuntimeException(message)

fun v1Error(code: V1ErrorCode, message: String, status: HttpStatusCode = code.defaultStatus) = V1ApiException(code, message, status)

fun ApplicationCall.isV1Path(): Boolean = request.path().let { it == "/v1" || it.startsWith("/v1/") }

suspend fun ApplicationCall.respondV1Error(e: V1ApiException) {
    e.retryAfterSeconds?.let { response.header(HttpHeaders.RetryAfter, it.toString()) }
    respond(e.status, V1ErrorBody(V1ErrorDetail(e.code.wire, e.message ?: e.code.wire)))
}

suspend fun ApplicationCall.respondV1Error(code: V1ErrorCode, message: String) = respondV1Error(V1ApiException(code, message))
