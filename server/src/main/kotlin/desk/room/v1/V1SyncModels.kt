package desk.room.v1

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

internal const val SYNC_PAGE_SIZE = 500

internal interface SyncRow {
    val syncId: String
    val updatedAt: Long
    val deletedAt: Long?
}

@Serializable
internal enum class BookView { @SerialName("collage") COLLAGE, @SerialName("list") LIST }

@Serializable
internal enum class ItemType {
    @SerialName("text") TEXT, @SerialName("image") IMAGE, @SerialName("video") VIDEO,
    @SerialName("music") MUSIC, @SerialName("link") LINK,
}

@Serializable
internal enum class ThumbnailSource {
    @SerialName("user") USER, @SerialName("og") OG, @SerialName("oembed") OEMBED,
    @SerialName("frame") FRAME, @SerialName("cover") COVER, @SerialName("waveform") WAVEFORM,
    @SerialName("resize") RESIZE, @SerialName("procedural") PROCEDURAL, @SerialName("generated") GENERATED,
}

@Serializable
internal enum class AttachmentKind { @SerialName("image") IMAGE, @SerialName("video") VIDEO, @SerialName("music") MUSIC }

@Serializable
internal enum class UploadState {
    @SerialName("local") LOCAL, @SerialName("uploading") UPLOADING,
    @SerialName("uploaded") UPLOADED, @SerialName("failed") FAILED,
}

@Serializable
internal enum class PageSide { @SerialName("left") LEFT, @SerialName("right") RIGHT, @SerialName("desk") DESK }

@Serializable
internal data class BookDto(
    val id: String,
    val name: String,
    val isDefault: Boolean,
    val lastView: BookView,
    val createdAt: Long,
    override val updatedAt: Long,
    override val deletedAt: Long? = null,
    val period: String? = null,
    val coverPreset: String? = null,
    val coverRemoteKey: String? = null,
    val themeId: String? = null,
) : SyncRow {
    override val syncId: String get() = id
}

@Serializable
internal data class ItemLinkMeta(
    val title: String? = null,
    val description: String? = null,
    val siteName: String? = null,
    val imageUrl: String? = null,
    val fetchedAt: Long? = null,
)

@Serializable
internal data class ItemDto(
    val id: String,
    val bookId: String,
    val type: ItemType,
    val typeLocked: Boolean,
    val content: String,
    val thumbnailSource: ThumbnailSource,
    val tags: List<String>,
    val color: String,
    val seenCount: Long,
    val createdAt: Long,
    override val updatedAt: Long,
    override val deletedAt: Long? = null,
    val title: String? = null,
    val sourceUrl: String? = null,
    val linkMeta: ItemLinkMeta? = null,
    val thumbnailRemoteKey: String? = null,
    val lastSeenAt: Long? = null,
    val embedding: List<Double>? = null,
) : SyncRow {
    override val syncId: String get() = id
}

@Serializable
internal data class AttachmentDto(
    val id: String,
    val itemId: String,
    val kind: AttachmentKind,
    val mimeType: String,
    val bytes: Long,
    val uploadState: UploadState,
    val createdAt: Long,
    override val updatedAt: Long,
    override val deletedAt: Long? = null,
    val remoteKey: String? = null,
    val width: Long? = null,
    val height: Long? = null,
    val durationMs: Long? = null,
) : SyncRow {
    override val syncId: String get() = id
}

@Serializable
internal data class CollageStateDto(
    val bookId: String,
    val placements: List<PlacementDto>,
    val lastCycleAt: Long,
    override val updatedAt: Long,
    override val deletedAt: Long? = null,
) : SyncRow {
    override val syncId: String get() = bookId
}

@Serializable
internal data class PlacementDto(
    val itemId: String,
    val pageSide: PageSide,
    val x: Double,
    val y: Double,
    val rotation: Double,
    val z: Double,
    val scale: Double,
    val placedAt: Long,
    val touchedAt: Long,
    val updatedAt: Long,
    val removedAt: Long? = null,
)

@Serializable
internal data class SyncPushRequest(
    val books: List<BookDto>,
    val items: List<ItemDto>,
    val attachments: List<AttachmentDto>,
    val collageStates: List<CollageStateDto>,
)

internal const val MAX_SAFE_TIME = 9_007_199_254_740_991L

@Serializable
internal data class BookBase(val id: String, val baseUpdatedAt: Long?)

// The normal HTTP decoder treats a missing nullable value as null. Only explicit null means create.
private val writeJson = Json { ignoreUnknownKeys = true; explicitNulls = true }

@Serializable
internal data class SyncWriteRequest(
    val books: List<BookDto>,
    val items: List<ItemDto>,
    val attachments: List<AttachmentDto>,
    val collageStates: List<CollageStateDto>,
    val bookBases: List<BookBase>,
) {
    companion object {
        fun decode(body: JsonObject): SyncWriteRequest {
            val request = writeJson.decodeFromJsonElement<SyncWriteRequest>(body)
            // Long decoding also accepts quoted numbers and exponent notation.
            for (key in listOf("books", "items", "attachments", "collageStates", "bookBases")) {
                val field = if (key == "bookBases") "baseUpdatedAt" else "updatedAt"
                for (row in body.getValue(key).jsonArray) {
                    val value = row.jsonObject.getValue(field).jsonPrimitive
                    require(!value.isString && (value.content == "null" || value.content.toLongOrNull() != null))
                }
            }
            return request
        }
    }

    fun validate() {
        require(books.size.toLong() + items.size + attachments.size + collageStates.size <= SYNC_PAGE_SIZE)
        for (rows in listOf(books, items, attachments, collageStates)) {
            rows.forEach {
                validateId(it.syncId)
                require(it.updatedAt in -MAX_SAFE_TIME..MAX_SAFE_TIME)
            }
        }
        val ids = books.map { it.id }.toSet()
        require(ids.size == books.size && bookBases.size == books.size)
        require(bookBases.map { it.id }.toSet() == ids)
        bookBases.forEach { require(it.baseUpdatedAt == null || it.baseUpdatedAt in -MAX_SAFE_TIME..MAX_SAFE_TIME) }
        items.forEach { validateId(it.bookId) }
        attachments.forEach { validateId(it.itemId) }
        collageStates.forEach { state ->
            val ids = state.placements.map { it.itemId }
            ids.forEach(::validateId)
            require(ids.toSet().size == ids.size)
        }
    }

    private fun validateId(id: String) = require(id.isNotBlank() && id.length <= 64)
}

@Serializable
internal data class SyncApplied(
    val books: List<String>,
    val items: List<String>,
    val attachments: List<String>,
    val collageStates: List<String>,
)

@Serializable
internal data class SyncPushResponse(val applied: SyncApplied, val conflicts: SyncPushRequest, val cursor: Long)

@Serializable
internal data class SyncPullResponse(
    val books: List<BookDto>,
    val items: List<ItemDto>,
    val attachments: List<AttachmentDto>,
    val collageStates: List<CollageStateDto>,
    val nextCursor: Long,
    val hasMore: Boolean,
)

@Serializable
internal enum class UploadPurpose(val path: String) {
    @SerialName("attachment") ATTACHMENT("attachment"),
    @SerialName("thumbnail") THUMBNAIL("thumbnail"),
    @SerialName("cover") COVER("cover"),
}

@Serializable
internal data class PresignRequest(val purpose: UploadPurpose, val mimeType: String, val bytes: Long)

@Serializable
internal data class PresignResponse(val uploadUrl: String, val remoteKey: String, val expiresAt: Long)
