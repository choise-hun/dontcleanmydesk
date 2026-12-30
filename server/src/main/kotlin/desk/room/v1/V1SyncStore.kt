package desk.room.v1

import io.ktor.http.HttpStatusCode
import io.ktor.server.request.receive
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import java.sql.Connection
import javax.sql.DataSource

internal const val SYNC_VERSION_HEADER = "X-Sync-Write-Version"
private const val WRITE_VERSION = "2"
private val legacyCover = Regex("(cover|solid)-[1-8]")
private val zineCover = Regex("zine-[1-4]")

internal class V1SyncStore(
    private val ds: DataSource,
    private val nowMillis: () -> Long = System::currentTimeMillis,
    private val zineWriteEnabled: Boolean = false,
) {
    init {
        ds.connection.use { connection ->
            connection.createStatement().use { sql ->
                sql.execute("CREATE SEQUENCE IF NOT EXISTS v1_sync_seq START WITH 1 INCREMENT BY 1")
                for (table in tables) {
                    sql.execute("""
                        CREATE TABLE IF NOT EXISTS ${table.name} (
                            user_id VARCHAR(64) NOT NULL,
                            ${table.key} VARCHAR(64) NOT NULL,
                            ${table.columns},
                            updated_at BIGINT NOT NULL,
                            deleted_at BIGINT,
                            seq BIGINT NOT NULL,
                            payload TEXT NOT NULL,
                            PRIMARY KEY (user_id, ${table.key})
                        )
                    """.trimIndent())
                    sql.execute("CREATE INDEX IF NOT EXISTS idx_${table.kind}_seq ON ${table.name} (user_id, seq)")
                }
            }
        }
    }

    suspend fun push(userId: String, request: SyncWriteRequest): SyncPushResponse {
        request.validate()
        return withContext(Dispatchers.IO) {
            val context = currentCoroutineContext()
            ds.connection.use { connection ->
                connection.transactionIsolation = Connection.TRANSACTION_READ_COMMITTED
                connection.autoCommit = false
                try {
                    // Hold the account lock through commit so another push cannot publish a later cursor first.
                    lockAccount(connection, userId)
                    context.ensureActive()
                    val books = applyBooks(connection, userId, request)
                    val items = applyRows(connection, userId, itemsTable, request.items)
                    val attachments = applyRows(connection, userId, attachmentsTable, request.attachments)
                    val collages = applyRows(connection, userId, collageTable, request.collageStates, ::mergeCollage)
                    demoteDefaults(connection, userId, books.conflicts)
                    val result = SyncPushResponse(
                        SyncApplied(books.applied.toList(), items.applied.toList(), attachments.applied.toList(), collages.applied.toList()),
                        SyncPushRequest(books.finalConflicts(), items.finalConflicts(), attachments.finalConflicts(), collages.finalConflicts()),
                        latestCursor(connection, userId),
                    )
                    context.ensureActive()
                    connection.commit()
                    result
                } catch (failure: Throwable) {
                    try {
                        connection.rollback()
                    } catch (rollback: java.sql.SQLException) {
                        failure.addSuppressed(rollback)
                    }
                    throw failure
                }
            }
        }
    }

    suspend fun pull(userId: String, cursor: Long): SyncPullResponse = withContext(Dispatchers.IO) {
        val books = mutableListOf<BookDto>()
        val items = mutableListOf<ItemDto>()
        val attachments = mutableListOf<AttachmentDto>()
        val collages = mutableListOf<CollageStateDto>()
        var next = cursor
        var hasMore = false
        ds.connection.use { connection ->
            // A single statement observes one committed snapshot across all four tables.
            connection.prepareStatement(pullSql).use { sql ->
                tables.indices.forEach { index ->
                    sql.setString(index * 2 + 1, userId)
                    sql.setLong(index * 2 + 2, cursor)
                }
                sql.executeQuery().use { rows ->
                    while (rows.next()) {
                        if (books.size + items.size + attachments.size + collages.size == SYNC_PAGE_SIZE) {
                            hasMore = true
                            break
                        }
                        val payload = rows.getString("payload")
                        when (val kind = rows.getString("kind")) {
                            booksTable.kind -> books += booksTable.decode(payload)
                            itemsTable.kind -> items += itemsTable.decode(payload)
                            attachmentsTable.kind -> attachments += attachmentsTable.decode(payload)
                            collageTable.kind -> collages += collageTable.decode(payload)
                            else -> error("Unexpected sync collection: $kind")
                        }
                        next = rows.getLong("seq")
                    }
                }
            }
        }
        SyncPullResponse(books, items, attachments, collages, next, hasMore)
    }

    private fun lockAccount(connection: Connection, userId: String) {
        connection.prepareStatement("SELECT id FROM v1_accounts WHERE id = ? AND deleted_at IS NULL FOR UPDATE").use { sql ->
            sql.setString(1, userId)
            sql.executeQuery().use {
                if (!it.next()) throw v1Error(V1ErrorCode.UNAUTHORIZED, "로그인이 필요해요.")
            }
        }
    }

    // nextval is not transactional. Reject the entire batch before allocating even the first seq.
    private suspend fun applyBooks(connection: Connection, userId: String, request: SyncWriteRequest): Changes<BookDto> {
        val changes = Changes<BookDto>()
        if (request.books.isEmpty()) return changes
        val bases = request.bookBases.associate { it.id to it.baseUpdatedAt }
        val saved = request.books.associate { book ->
            currentCoroutineContext().ensureActive()
            val previous = booksTable.find(connection, userId, book.id)
            if (bases.getValue(book.id) != previous?.updatedAt ||
                (previous != null && book.updatedAt <= previous.updatedAt)) {
                throw v1Error(V1ErrorCode.VALIDATION_FAILED, "다른 기기에서 노트가 바뀌었어요.", HttpStatusCode.Conflict)
            }
            book.id to previous
        }
        for (book in request.books) {
            val cover = book.coverPreset ?: continue
            val previous = saved[book.id]
            if (legacyCover.matches(cover)) continue
            if (cover == previous?.coverPreset) {
                require(!zineCover.matches(cover) || !book.isDefault || previous.isDefault)
                continue
            }
            require(zineCover.matches(cover))
            if (!zineWriteEnabled) {
                throw v1Error(V1ErrorCode.VALIDATION_FAILED, "새 표지 저장이 중단됐어요.", HttpStatusCode.Forbidden)
            }
            require(!book.isDefault)
        }
        checkDefaultTimes(connection, userId, request.books)
        for (book in request.books) {
            currentCoroutineContext().ensureActive()
            booksTable.write(connection, userId, book, exists = saved[book.id] != null)
            changes.applied += book.id
        }
        return changes
    }

    // Demotion advances updatedAt by at least one, even for a default absent from the batch.
    private fun checkDefaultTimes(connection: Connection, userId: String, incoming: List<BookDto>) {
        val defaults = incoming.filter { it.isDefault && it.deletedAt == null }
        if (defaults.isEmpty()) return
        val replaced = incoming.mapTo(mutableSetOf()) { it.id }
        val candidates = defaults.toMutableList()
        connection.prepareStatement("SELECT payload FROM v1_books WHERE user_id=? AND is_default AND deleted_at IS NULL").use { sql ->
            sql.setString(1, userId)
            sql.executeQuery().use { rows ->
                while (rows.next()) {
                    val row = booksTable.decode(rows.getString(1))
                    if (row.id !in replaced) candidates.add(row)
                }
            }
        }
        val atLimit = candidates.filter { it.updatedAt !in -MAX_SAFE_TIME until MAX_SAFE_TIME }
        if (atLimit.isEmpty() || candidates.size == 1) return
        // Use the database collation for ties, just like demoteDefaults.
        val values = candidates.joinToString { "(CAST(? AS VARCHAR(64)), CAST(? AS BIGINT))" }
        connection.prepareStatement("SELECT id FROM (VALUES $values) AS d(id, created_at) ORDER BY created_at, id LIMIT 1").use { sql ->
            candidates.forEachIndexed { i, book ->
                sql.setString(2 * i + 1, book.id)
                sql.setLong(2 * i + 2, book.createdAt)
            }
            sql.executeQuery().use { rows ->
                check(rows.next())
                require(atLimit.singleOrNull()?.id == rows.getString(1))
            }
        }
    }

    private fun latestCursor(connection: Connection, userId: String): Long =
        connection.prepareStatement(cursorSql).use { sql ->
            tables.indices.forEach { sql.setString(it + 1, userId) }
            sql.executeQuery().use { rows -> check(rows.next()); rows.getLong(1) }
        }

    private class Changes<T : SyncRow> {
        val applied = linkedSetOf<String>()
        val conflicts = linkedMapOf<String, T>()
        fun finalConflicts() = conflicts.values.toList()
    }

    private data class Merge<T>(val row: T, val conflict: Boolean)

    private suspend fun <T : SyncRow> applyRows(
        connection: Connection,
        userId: String,
        table: SyncTable<T>,
        incoming: List<T>,
        merge: (T, T) -> Merge<T> = { saved, received ->
            if (received.updatedAt > saved.updatedAt) Merge(received, false) else Merge(saved, true)
        },
    ): Changes<T> {
        val changes = Changes<T>()
        val context = currentCoroutineContext()
        for (received in incoming) {
            context.ensureActive()
            val saved = table.find(connection, userId, received.syncId)
            val result = if (saved == null) Merge(received, false) else merge(saved, received)
            if (result.row != saved) {
                table.write(connection, userId, result.row, saved != null)
                changes.applied += received.syncId
            }
            if (result.conflict || received.syncId in changes.conflicts) {
                changes.conflicts[received.syncId] = result.row
            }
        }
        return changes
    }

    private fun mergeCollage(saved: CollageStateDto, incoming: CollageStateDto): Merge<CollageStateDto> {
        val placements = saved.placements.associateByTo(linkedMapOf()) { it.itemId }
        val receivedById = incoming.placements.associateBy { it.itemId }
        val serverHasNewer = saved.placements.any { stored ->
            val received = receivedById[stored.itemId]
            received == null || stored.updatedAt > received.updatedAt ||
                (stored.updatedAt == received.updatedAt && stored != received)
        }
        for (received in incoming.placements) {
            val stored = placements[received.itemId]
            if (stored == null || received.updatedAt > stored.updatedAt) placements[received.itemId] = received
        }
        val merged = saved.copy(
            placements = placements.values.toList(),
            lastCycleAt = maxOf(saved.lastCycleAt, incoming.lastCycleAt),
            updatedAt = maxOf(saved.updatedAt, incoming.updatedAt),
            deletedAt = if (incoming.updatedAt > saved.updatedAt) incoming.deletedAt else saved.deletedAt,
        )
        return Merge(merged, serverHasNewer)
    }

    private suspend fun demoteDefaults(connection: Connection, userId: String, conflicts: MutableMap<String, BookDto>) {
        val duplicates = connection.prepareStatement("""
            SELECT payload FROM v1_books
            WHERE user_id = ? AND deleted_at IS NULL AND is_default = TRUE
            ORDER BY created_at, id OFFSET 1 ROWS
        """.trimIndent()).use { sql ->
            sql.setString(1, userId)
            sql.executeQuery().use { rows ->
                buildList { while (rows.next()) add(booksTable.decode(rows.getString(1))) }
            }
        }
        val now = nowMillis()
        val context = currentCoroutineContext()
        for (book in duplicates) {
            context.ensureActive()
            val demoted = book.copy(isDefault = false, updatedAt = maxOf(book.updatedAt + 1, now))
            booksTable.write(connection, userId, demoted, exists = true)
            conflicts[book.id] = demoted
        }
    }

    private class SyncTable<T : SyncRow>(
        val name: String,
        val kind: String,
        val key: String,
        val columns: String,
        private val fields: List<String>,
        private val serializer: KSerializer<T>,
        private val values: (T) -> List<Any>,
    ) {
        private val writeFields = fields + listOf("updated_at", "deleted_at", "seq", "payload")
        private val insert = "INSERT INTO $name (user_id, $key, ${writeFields.joinToString()}) " +
            "VALUES (?, ?, ${writeFields.joinToString { "?" }})"
        private val update = "UPDATE $name SET ${writeFields.joinToString { "$it = ?" }} WHERE user_id = ? AND $key = ?"

        fun decode(payload: String): T = Json.decodeFromString(serializer, payload)

        fun find(connection: Connection, userId: String, id: String): T? =
            connection.prepareStatement("SELECT payload FROM $name WHERE user_id = ? AND $key = ?").use { sql ->
                sql.setString(1, userId)
                sql.setString(2, id)
                sql.executeQuery().use { rows -> if (rows.next()) decode(rows.getString(1)) else null }
            }

        fun write(connection: Connection, userId: String, row: T, exists: Boolean) {
            val payload = Json.encodeToString(serializer, row)
            val seq = connection.createStatement().use { sql ->
                sql.executeQuery("SELECT nextval('v1_sync_seq')").use { rows -> check(rows.next()); rows.getLong(1) }
            }
            val rowValues = values(row) + listOf(row.updatedAt, row.deletedAt, seq, payload)
            val keyValues = listOf(userId, row.syncId)
            val parameters = if (exists) rowValues + keyValues else keyValues + rowValues
            connection.prepareStatement(if (exists) update else insert).use { sql ->
                parameters.forEachIndexed { index, value -> sql.setObject(index + 1, value) }
                check(sql.executeUpdate() == 1)
            }
        }
    }

    private companion object {
        val booksTable = SyncTable("v1_books", "v1_books", "id",
            "is_default BOOLEAN NOT NULL DEFAULT FALSE, created_at BIGINT NOT NULL",
            listOf("is_default", "created_at"), BookDto.serializer()) { listOf(it.isDefault, it.createdAt) }
        val itemsTable = SyncTable("v1_items", "v1_items", "id",
            "book_id VARCHAR(64) NOT NULL, created_at BIGINT NOT NULL",
            listOf("book_id", "created_at"), ItemDto.serializer()) { listOf(it.bookId, it.createdAt) }
        val attachmentsTable = SyncTable("v1_attachments", "v1_attachments", "id",
            "item_id VARCHAR(64) NOT NULL, created_at BIGINT NOT NULL",
            listOf("item_id", "created_at"), AttachmentDto.serializer()) { listOf(it.itemId, it.createdAt) }
        val collageTable = SyncTable("v1_collage_states", "v1_collage", "book_id",
            "last_cycle_at BIGINT NOT NULL", listOf("last_cycle_at"), CollageStateDto.serializer()) { listOf(it.lastCycleAt) }
        val tables = listOf(booksTable, itemsTable, attachmentsTable, collageTable)
        val pullSql = tables.joinToString(" UNION ALL ", postfix = " ORDER BY seq LIMIT ${SYNC_PAGE_SIZE + 1}") {
            "(SELECT '${it.kind}' AS kind, seq, payload FROM ${it.name} WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ${SYNC_PAGE_SIZE + 1})"
        }
        val cursorSql = tables.joinToString(" UNION ALL ", prefix = "SELECT COALESCE(MAX(seq), 0) FROM (", postfix = ") cursors") {
            "SELECT MAX(seq) AS seq FROM ${it.name} WHERE user_id = ?"
        }
    }
}

internal fun Route.v1SyncRoutes(services: V1Services) {
    post("/sync/push") {
        val userId = call.requireV1User(services.accounts)
        val version = call.request.headers.getAll(SYNC_VERSION_HEADER)?.singleOrNull()?.trim(' ', '\t')
        if (version != WRITE_VERSION) {
            throw v1Error(V1ErrorCode.VALIDATION_FAILED, "동기화하려면 앱이나 웹을 업데이트해 주세요.", HttpStatusCode.PreconditionFailed)
        }
        call.respond(services.sync.push(userId, SyncWriteRequest.decode(call.receive<JsonObject>())))
    }
    get("/sync/pull") {
        val userId = call.requireV1User(services.accounts)
        val raw = call.request.queryParameters["cursor"]
        val cursor = if (raw == null) 0L else raw.toLongOrNull()?.takeIf { it >= 0 }
            ?: throw v1Error(V1ErrorCode.VALIDATION_FAILED, "동기화 커서가 올바르지 않아요.")
        val result = services.sync.pull(userId, cursor)
        call.response.header(SYNC_VERSION_HEADER, WRITE_VERSION)
        call.respond(result)
    }
}
