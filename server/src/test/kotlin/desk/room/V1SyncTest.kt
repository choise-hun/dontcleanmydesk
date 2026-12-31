package desk.room

import desk.room.v1.*
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.header
import io.ktor.client.request.options
import io.ktor.client.request.get
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.serialization.json.Json
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeout
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.test.AfterTest
import kotlin.test.assertFailsWith
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class V1SyncTest {
    private val clock = TestClock()
    private val deps = testDeps(clock, dbUrl = concurrencyDbUrl())

    @AfterTest
    fun closePool() {
        (deps.store.ds as AutoCloseable).close()
    }

    private fun app(block: suspend ApplicationTestBuilder.() -> Unit) = testApplication {
        application { module(deps) }
        block()
    }

    /** 계정 행은 첫 요청에서 서버가 만든다. */
    private fun account() = java.util.UUID.randomUUID().toString()

    private fun book(id: String, updatedAt: Long = 2, createdAt: Long = 1, default: Boolean = false) =
        BookDto(id, "노트 $id", default, BookView.COLLAGE, createdAt, updatedAt, period = "겨울")

    private fun item(id: String = "item", updatedAt: Long = 2, bookId: String = "book") =
        ItemDto(id, bookId, ItemType.LINK, true, "본문", ThumbnailSource.USER, listOf("태그"), "#aab1a0", 3, 1, updatedAt,
            title = "제목", sourceUrl = "https://example.test/item",
            linkMeta = ItemLinkMeta(title = "링크", description = "요약", fetchedAt = 1),
            lastSeenAt = 1, embedding = listOf(0.5, -0.25))

    private fun attachment(id: String = "attachment") =
        AttachmentDto(id, "item", AttachmentKind.MUSIC, "audio/mpeg", 17, UploadState.UPLOADED, 1, 2, durationMs = 42)

    private fun placement(id: String, updatedAt: Long = 2, x: Double = 0.25, removedAt: Long? = null) =
        PlacementDto(id, PageSide.RIGHT, x, -0.1, 15.0, 1.0, 0.9, 1, 1, updatedAt, removedAt)

    private fun batch(
        books: List<BookDto> = emptyList(),
        items: List<ItemDto> = emptyList(),
        attachments: List<AttachmentDto> = emptyList(),
        collages: List<CollageStateDto> = emptyList(),
        bases: List<BookBase> = books.map { BookBase(it.id, null) },
    ) = SyncWriteRequest(books, items, attachments, collages, bases)

    private suspend fun ApplicationTestBuilder.requestPush(user: String?, json: String, versions: List<String> = listOf("2")) =
        client.post("/v1/sync/push") {
            versions.forEach { header("X-Sync-Write-Version", it) }
            user?.let { bearerAuth(V1TestTokens.issue(it, clock.now)) }
            contentType(ContentType.Application.Json)
            setBody(json)
        }

    private suspend fun ApplicationTestBuilder.push(user: String, payload: SyncWriteRequest): SyncPushResponse =
        requestPush(user, Json.encodeToString(payload)).decode()

    private suspend fun ApplicationTestBuilder.pull(user: String?, cursor: String? = null) =
        client.get("/v1/sync/pull" + if (cursor == null) "" else "?cursor=$cursor") {
            user?.let { bearerAuth(V1TestTokens.issue(it, clock.now)) }
        }

    private suspend inline fun <reified T> HttpResponse.decode(): T {
        val json = bodyAsText()
        assertEquals(HttpStatusCode.OK, status, json)
        return Json.decodeFromString(json)
    }

    private suspend fun HttpResponse.assertError(status: HttpStatusCode, code: String) {
        assertEquals(status, this.status)
        assertEquals(code, Json.decodeFromString<V1ErrorBody>(bodyAsText()).error.code)
    }

    @Test
    fun `S-11 all collections round trip and incremental cursor`() = app {
        val user = account()
        val collage = CollageStateDto("book", listOf(placement("item")), 2, 2)
        val request = batch(listOf(book("book")), listOf(item()), listOf(attachment()), listOf(collage))
        val json = Json.encodeToString(request)
            .replace("\"name\":", "\"coverLocalUri\":\"idb-file:cover\",\"name\":")
            .replace("\"content\":", "\"thumbnailLocalUri\":\"idb-file:thumbnail\",\"content\":")
            .replace("\"mimeType\":", "\"localUri\":\"idb-file:original\",\"mimeType\":")
        val written = requestPush(user, json).decode<SyncPushResponse>()
        assertEquals(SyncApplied(listOf("book"), listOf("item"), listOf("attachment"), listOf("book")), written.applied)
        assertEquals(SyncPushRequest(emptyList(), emptyList(), emptyList(), emptyList()), written.conflicts)
        val response = pull(user)
        val responseJson = response.bodyAsText()
        assertFalse("idb-file:" in responseJson)
        val received = response.decode<SyncPullResponse>()
        assertEquals(SyncPullResponse(request.books, request.items, request.attachments, request.collageStates, written.cursor, false), received)
        val edited = item(updatedAt = 3).copy(content = "두 번째 기기", title = null, linkMeta = null)
        val second = push(user, batch(items = listOf(edited)))
        assertTrue(second.cursor > received.nextCursor)
        val delta = pull(user, received.nextCursor.toString()).decode<SyncPullResponse>()
        assertEquals(SyncPullResponse(emptyList(), listOf(edited), emptyList(), emptyList(), second.cursor, false), delta)
        assertEquals(SyncPullResponse(emptyList(), emptyList(), emptyList(), emptyList(), second.cursor, false),
            pull(user, delta.nextCursor.toString()).decode())

        val remoteWrite = book("from-b")
        val localWrite = book("from-a")
        push(user, batch(books = listOf(remoteWrite)))
        val localPush = push(user, batch(books = listOf(localWrite)))
        assertEquals(listOf("from-a"), localPush.applied.books)
        // The previous pull cursor must still retrieve a different device's intervening changes.
        assertEquals(listOf(remoteWrite, localWrite), pull(user, delta.nextCursor.toString()).decode<SyncPullResponse>().books)
    }

    @Test
    fun `S-12 rolls back earlier collection writes when a later write fails`() = app {
        val user = account()
        fun alter(sql: String) = deps.store.ds.connection.use { c -> c.createStatement().use { it.execute(sql) } }
        val sentinel = "rollback-$user"
        val failed = batch(books = listOf(book("book")), items = listOf(item(id = sentinel)))
        alter("ALTER TABLE v1_items ADD CONSTRAINT wp32_test_rollback CHECK (id <> '$sentinel')")
        try {
            requestPush(user, Json.encodeToString(failed)).assertError(HttpStatusCode.InternalServerError, "internal")
            assertEquals(SyncPullResponse(emptyList(), emptyList(), emptyList(), emptyList(), 0, false), pull(user).decode())
        } finally {
            alter("ALTER TABLE v1_items DROP CONSTRAINT wp32_test_rollback")
        }
        val retry = push(user, failed)
        assertEquals(listOf("book"), retry.applied.books)
        assertEquals(listOf(sentinel), retry.applied.items)
    }

    @Test
    fun `S-12 stale and equal LWW conflict, tombstone propagates`() = app {
        val user = account()
        val original = item(updatedAt = 10)
        val cursor = push(user, batch(items = listOf(original))).cursor
        val retry = push(user, batch(items = listOf(item(updatedAt = 9), original.copy(title = "equal"))))
        assertEquals(emptyList(), retry.applied.items)
        assertEquals(listOf(original), retry.conflicts.items)
        assertEquals(cursor, retry.cursor)
        assertEquals(emptyList(), pull(user, cursor.toString()).decode<SyncPullResponse>().items)
        val tombstone = original.copy(updatedAt = 11, deletedAt = 11, title = null)
        push(user, batch(items = listOf(tombstone)))
        assertEquals(listOf(tombstone), pull(user, cursor.toString()).decode<SyncPullResponse>().items)
    }

    @Test
    fun `S-13 merges placements independently and keeps the newer removal`() = app {
        val user = account()
        val first = placement("one")
        val second = placement("two")
        val third = placement("three")
        val base = CollageStateDto("book", listOf(first, second, third), 2, 2)
        push(user, batch(collages = listOf(base)))
        val movedOne = first.copy(x = 0.8, updatedAt = 5)
        push(user, batch(collages = listOf(base.copy(placements = listOf(movedOne, second, third), lastCycleAt = 5, updatedAt = 5))))
        val movedTwo = second.copy(x = 0.6, updatedAt = 4)
        val removed = third.copy(removedAt = 4, updatedAt = 4)
        val merged = push(user, batch(collages = listOf(base.copy(placements = listOf(first, movedTwo, removed), updatedAt = 4))))
        val expected = base.copy(placements = listOf(movedOne, movedTwo, removed), lastCycleAt = 5, updatedAt = 5)
        assertEquals(listOf("book"), merged.applied.collageStates)
        assertEquals(listOf(expected), merged.conflicts.collageStates)
        val replay = push(user, batch(collages = listOf(base.copy(placements = listOf(movedOne.copy(x = 0.0), second, third)))))
        assertEquals(emptyList(), replay.applied.collageStates)
        assertEquals(merged.cursor, replay.cursor)
        assertEquals(listOf(expected), replay.conflicts.collageStates)
        val equalTimestampCoordTie = push(user, batch(collages = listOf(expected.copy(placements = listOf(movedOne.copy(x = 0.0), movedTwo, removed)))))
        assertEquals(emptyList(), equalTimestampCoordTie.applied.collageStates)
        assertEquals(merged.cursor, equalTimestampCoordTie.cursor)
        assertEquals(listOf(expected), equalTimestampCoordTie.conflicts.collageStates)
        val equalTimestampRemovalTie = push(user, batch(collages = listOf(expected.copy(placements = listOf(movedOne, movedTwo, removed.copy(removedAt = null))))))
        assertEquals(emptyList(), equalTimestampRemovalTie.applied.collageStates)
        assertEquals(merged.cursor, equalTimestampRemovalTie.cursor)
        assertEquals(listOf(expected), equalTimestampRemovalTie.conflicts.collageStates)
        val identical = push(user, batch(collages = listOf(expected)))
        assertEquals(emptyList(), identical.applied.collageStates)
        assertEquals(merged.cursor, identical.cursor)
        assertEquals(emptyList(), identical.conflicts.collageStates)
        assertEquals(listOf(expected), pull(user).decode<SyncPullResponse>().collageStates)
    }

    @Test
    fun `S-14 concurrent pushes leave one default and return a demotion`() = app {
        val user = account()
        val earliest = book("a", updatedAt = clock.now + 10, default = true)
        val tie = book("b", updatedAt = clock.now + 10, default = true)
        val later = book("later", updatedAt = 3, createdAt = 2, default = true)
        val deleted = book("deleted", default = true).copy(deletedAt = 2)
        val results = coroutineScope {
            val first = async { push(user, batch(books = listOf(tie, later))) }
            val second = async { push(user, batch(books = listOf(earliest, deleted))) }
            listOf(first.await(), second.await())
        }
        val expectedTie = tie.copy(isDefault = false, updatedAt = tie.updatedAt + 1)
        val expectedLater = later.copy(isDefault = false, updatedAt = clock.now)
        assertEquals(setOf(expectedTie, expectedLater), results.flatMap { it.conflicts.books }.toSet())
        val received = pull(user).decode<SyncPullResponse>()
        assertEquals(setOf(earliest, expectedTie, expectedLater, deleted), received.books.toSet())
        assertEquals(results.maxOf { it.cursor }, received.nextCursor)
        assertTrue(results[0].cursor != results[1].cursor)
    }

    @Test
    fun `T5 push waits for the account row lock and other accounts do not`() = app {
        val user = account()
        val other = account()
        push(user, batch(books = listOf(book("first"))))
        push(other, batch(books = listOf(book("first"))))
        coroutineScope {
            deps.store.ds.connection.use { holder ->
                holder.autoCommit = false
                holder.prepareStatement("SELECT id FROM v1_accounts WHERE id = ? FOR UPDATE").use {
                    it.setString(1, user)
                    it.executeQuery().use { rows -> assertTrue(rows.next()) }
                }
                val waiting = async(Dispatchers.IO) { push(user, batch(books = listOf(book("second")))) }
                push(other, batch(books = listOf(book("second"))))
                delay(300)
                assertFalse(waiting.isCompleted, "잠금을 쥔 동안 같은 계정의 push가 끝나면 안 된다")
                holder.rollback()
                assertEquals(listOf("second"), waiting.await().applied.books)
            }
        }
    }

    @Test
    fun `T5 a reader following the cursor sees every concurrent push`() = app {
        repeat(5) {
            val user = account()
            val expected = List(24) { "book-$it" }.toSet()
            val seen = mutableListOf<String>()
            coroutineScope {
                val writers = expected.map { id ->
                    async(Dispatchers.IO) { push(user, batch(books = listOf(book(id)), items = List(5) { item("$id-item-$it") })) }
                }
                var cursor = 0L
                while (true) {
                    val finished = writers.all { it.isCompleted }
                    val page = pull(user, cursor.toString()).decode<SyncPullResponse>()
                    seen += page.books.map { it.id }
                    cursor = page.nextCursor
                    if (finished && !page.hasMore) break
                }
                assertEquals(24, writers.awaitAll().map { it.cursor }.toSet().size)
            }
            assertEquals(expected, seen.toSet())
            assertEquals(expected.size, seen.size)
        }
    }

    @Test
    fun `S-15 limits push and paginates a mixed 505 row dataset`() = app {
        val user = account()
        val books = List(499) { book("book-$it") }
        val rejected = batch(books, listOf(item()), List(5) { attachment("attachment-$it") })
        requestPush(user, Json.encodeToString(rejected)).assertError(HttpStatusCode.BadRequest, "validation_failed")
        val empty = SyncPullResponse(emptyList(), emptyList(), emptyList(), emptyList(), 0, false)
        assertEquals(empty, pull(user).decode())
        val firstWrite = push(user, batch(books, listOf(item())))
        val secondWrite = push(user, batch(attachments = rejected.attachments))
        val first = pull(user, "0").decode<SyncPullResponse>()
        assertEquals(SyncPullResponse(books, rejected.items, emptyList(), emptyList(), firstWrite.cursor, true), first)
        assertEquals(SyncPullResponse(emptyList(), emptyList(), rejected.attachments, emptyList(), secondWrite.cursor, false),
            pull(user, first.nextCursor.toString()).decode())
        for (cursor in listOf("-1", "1.5", "9223372036854775808", "")) {
            pull(user, cursor).assertError(HttpStatusCode.BadRequest, "validation_failed")
        }
        for (body in listOf("{}", Json.encodeToString(batch(listOf(book("invalid")))).replace("\"collage\"", "\"unknown\""))) {
            requestPush(user, body).assertError(HttpStatusCode.BadRequest, "validation_failed")
        }
        assertEquals(secondWrite.cursor, pull(user, secondWrite.cursor.toString()).decode<SyncPullResponse>().nextCursor)
    }

    @Test
    fun `S-16 separates users even with identical IDs and forged owner fields`() = app {
        val a = account()
        val b = account()
        val ownerData = batch(listOf(book("book")), listOf(item()), listOf(attachment()), listOf(CollageStateDto("book", emptyList(), 2, 2)))
        val aCursor = push(a, ownerData).cursor
        pull(null).assertError(HttpStatusCode.Unauthorized, "unauthorized")
        requestPush(null, "{}").assertError(HttpStatusCode.Unauthorized, "unauthorized")
        assertEquals(SyncPullResponse(emptyList(), emptyList(), emptyList(), emptyList(), 0, false), pull(b).decode())
        val bBook = book("book", updatedAt = 20).copy(name = "B 소유")
        val spoofed = Json.encodeToString(batch(listOf(bBook))).replaceFirst("{", "{\"userId\":\"$a\",")
        requestPush(b, spoofed).decode<SyncPushResponse>()
        assertEquals(listOf(bBook), pull(b).decode<SyncPullResponse>().books)
        assertEquals(SyncPullResponse(ownerData.books, ownerData.items, ownerData.attachments, ownerData.collageStates, aCursor, false),
            pull(a).decode())
    }

    @Test
    fun `V1 version before decoding and after authentication`() = app {
        val user = account()
        val empty = """{"books":[],"items":[],"attachments":[],"collageStates":[],"bookBases":[]}"""
        requestPush(null, "{", emptyList()).assertError(HttpStatusCode.Unauthorized, "unauthorized")
        for (v in listOf("", "0", "1", "-2", "+2", "02", "2.0", "2,2", "3", "２", "9".repeat(80)).map { listOf(it) } +
            listOf(emptyList(), listOf("2", "2"))) {
            requestPush(user, "{", v).assertError(HttpStatusCode.PreconditionFailed, "validation_failed")
        }
        for (body in listOf(empty, Json.encodeToString(batch(items = listOf(item()))),
            Json.encodeToString(batch(listOf(book("d").copy(deletedAt = 2)), listOf(item()))))) {
            requestPush(user, body, emptyList()).assertError(HttpStatusCode.PreconditionFailed, "validation_failed")
        }
        client.post("/v1/sync/push?version=2") {
            bearerAuth(V1TestTokens.issue(user, clock.now))
            header("User-Agent", "X-Sync-Write-Version: 2")
            contentType(ContentType.Application.Json)
            setBody(empty.replaceFirst("{", "{\"version\":2,"))
        }.assertError(HttpStatusCode.PreconditionFailed, "validation_failed")
        requestPush(user, "{").assertError(HttpStatusCode.BadRequest, "validation_failed")
        assertEquals(0L, requestPush(user, empty).decode<SyncPushResponse>().cursor)
        assertEquals(0L, requestPush(user, empty, listOf(" 2 ")).decode<SyncPushResponse>().cursor)
        val version = "X-Sync-Write-Version"
        val origin = "https://web.example.test"
        val options = client.options("/v1/sync/push") {
            header("Origin", origin)
            header("Access-Control-Request-Method", "POST")
            header("Access-Control-Request-Headers", "authorization,content-type,x-sync-write-version")
        }
        assertEquals(HttpStatusCode.OK, options.status)
        assertTrue(options.headers["Access-Control-Allow-Headers"].orEmpty().contains(version, true))
        val result = client.get("/v1/sync/pull") {
            bearerAuth(V1TestTokens.issue(user, clock.now))
            header("Origin", origin)
        }
        assertEquals("2", result.headers[version])
        assertTrue(result.headers["Access-Control-Expose-Headers"].orEmpty().contains(version, true))
        assertEquals(0L, result.decode<SyncPullResponse>().nextCursor)
    }

    @Test
    fun `V2 stale base rejects even a newer submitted time`() = app {
        val user = account()
        val original = book("b")
        fun body(row: BookDto, base: Long?) = Json.encodeToString(
            batch(listOf(row), bases = listOf(BookBase(row.id, base))))
        requestPush(user, body(original, null)).decode<SyncPushResponse>()
        requestPush(user, body(original.copy(updatedAt = 10, coverPreset = "cover-1"), 1))
            .assertError(HttpStatusCode.Conflict, "validation_failed")
        assertEquals(listOf(original), pull(user).decode<SyncPullResponse>().books)
    }

    private fun snapshot(vararg users: String) = deps.store.ds.connection.use { connection ->
        buildList {
            for (table in listOf("v1_books", "v1_items", "v1_attachments", "v1_collage_states")) {
                val flag = if (table == "v1_books") ", is_default" else ""
                connection.prepareStatement("SELECT seq, payload, updated_at, deleted_at$flag FROM $table WHERE user_id=? ORDER BY seq").use { sql ->
                    for (user in users) {
                        sql.setString(1, user)
                        sql.executeQuery().use { rows ->
                            while (rows.next()) add(listOf(user, table) + (1..rows.metaData.columnCount).map { rows.getString(it) })
                        }
                    }
                }
            }
        }
    }

    private fun sequence() = deps.store.ds.connection.use { c ->
        val query = if (c.metaData.databaseProductName == "PostgreSQL") "SELECT last_value FROM v1_sync_seq"
            else "SELECT base_value FROM information_schema.sequences WHERE sequence_name='v1_sync_seq'"
        c.createStatement().use { sql -> sql.executeQuery(query).use { rows -> check(rows.next()); rows.getLong(1) } }
    }

    @Test
    fun `V2 all collections survive rejected batches across owners and cover gates`() = app {
        val a = account()
        val b = account()
        val desk = book("desk", default = true)
        val zine = book("z").copy(coverPreset = "zine-1")
        val dead = book("dead").copy(deletedAt = 2)
        val seed = batch(listOf(desk, zine, dead), listOf(item()), listOf(attachment()),
            listOf(CollageStateDto("book", emptyList(), 2, 2)))
        pull(a).decode<SyncPullResponse>()
        val enabled = V1SyncStore(deps.store.ds, clock::read, zineWriteEnabled = true)
        enabled.push(a, seed)
        push(b, batch(listOf(book("z", 7))))
        val before = snapshot(a, b)
        val seq = sequence()
        val initial = pull(a).decode<SyncPullResponse>()
        val changed = zine.copy(updatedAt = 9, name = "rename")
        val mixed = batch(listOf(book("first", default = true), changed), listOf(item(updatedAt = 9)),
            listOf(attachment("new")), listOf(CollageStateDto("new", emptyList(), 9, 9)),
            listOf(BookBase("z", 2), BookBase("first", null)))
        suspend fun reject(req: SyncWriteRequest, status: HttpStatusCode) {
            requestPush(a, Json.encodeToString(req)).assertError(status, "validation_failed")
        }
        val conflict = HttpStatusCode.Conflict
        val bad = HttpStatusCode.BadRequest
        val raw = Json.encodeToString(mixed)
        requestPush(a, raw, emptyList()).assertError(HttpStatusCode.PreconditionFailed, "validation_failed")
        reject(mixed.copy(bookBases = listOf(BookBase("first", null), BookBase("z", 7))), conflict)
        reject(batch(listOf(changed)), conflict)
        reject(batch(listOf(dead.copy(updatedAt = 20))), conflict)
        reject(batch(listOf(book("new")), bases = listOf(BookBase("new", 2))), conflict)
        for (time in listOf(1L, 2L)) reject(batch(listOf(zine.copy(updatedAt = time)), bases = listOf(BookBase("z", 2))), conflict)
        for (cover in listOf("zine-1", "zine-2", "zine-3", "zine-4")) {
            reject(batch(listOf(book("new").copy(coverPreset = cover))), HttpStatusCode.Forbidden)
        }
        reject(mixed.copy(books = listOf(book("first"), changed.copy(coverPreset = "zine-2"))), HttpStatusCode.Forbidden)
        for (cover in listOf("zine-0", "zine-5", "solid-9", "cover-0", "future")) {
            reject(batch(listOf(book("new").copy(coverPreset = cover))), bad)
        }
        reject(mixed.copy(books = listOf(changed, changed)), bad)
        reject(mixed.copy(bookBases = emptyList()), bad)
        reject(mixed.copy(bookBases = List(2) { BookBase("z", 2) }), bad)
        reject(mixed.copy(bookBases = mixed.bookBases + BookBase("extra", null)), bad)
        reject(batch(listOf(book("later", MAX_SAFE_TIME, createdAt = 3, default = true))), bad)
        reject(batch(List(501) { book("id-$it") }), bad)
        for (json in listOf(
            Json.encodeToString(SyncPushRequest(emptyList(), emptyList(), emptyList(), emptyList())),
            raw.replace(",\"baseUpdatedAt\":null", ""),
            raw.replace("\"updatedAt\":9", "\"updatedAt\":9007199254740992"),
            raw.replace("\"updatedAt\":9", "\"updatedAt\":\"9\""),
        ) + listOf("\"2\"", "2.5", "true", "9007199254740992", "-9007199254740992").map {
            raw.replace("\"baseUpdatedAt\":2", "\"baseUpdatedAt\":$it")
        }) requestPush(a, json).assertError(bad, "validation_failed")
        assertFailsWith<IllegalArgumentException> { enabled.push(a, batch(listOf(desk.copy(id = "x", coverPreset = "zine-2")))) }
        assertFailsWith<IllegalArgumentException> { enabled.push(a, batch(listOf(book("x").copy(coverPreset = "zine-5")))) }
        assertEquals(conflict, assertFailsWith<V1ApiException> { enabled.push(a, batch(listOf(changed))) }.status)
        assertEquals(seq, sequence())
        assertEquals(before, snapshot(a, b))
        assertEquals(initial, pull(a).decode<SyncPullResponse>())
        val other = snapshot(b)
        val ok = push(a, mixed.copy(books = listOf(book("first"), changed)))
        assertEquals(listOf("first", "z"), ok.applied.books)
        assertEquals(changed, pull(a).decode<SyncPullResponse>().books.single { it.id == "z" })
        val deleted = changed.copy(updatedAt = 10, deletedAt = 10)
        push(a, batch(listOf(deleted), bases = listOf(BookBase("z", 9))))
        val restored = changed.copy(updatedAt = 11, coverPreset = "solid-8")
        push(a, batch(listOf(restored), bases = listOf(BookBase("z", 10))))
        assertEquals(restored, pull(a).decode<SyncPullResponse>().books.single { it.id == "z" })
        assertEquals(other, snapshot(b))
        assertFalse(snapshot(a).flatten().any { it?.contains("bookBases") == true })
    }

    @Test
    fun `V2 DEF-045 existing zine cannot become the default desk`() = app {
        val user = account()
        pull(user).decode<SyncPullResponse>()
        val enabled = V1SyncStore(deps.store.ds, clock::read, zineWriteEnabled = true)
        val z = book("z").copy(coverPreset = "zine-3")
        enabled.push(user, batch(listOf(z)))
        val before = snapshot(user)
        val seq = sequence()
        requestPush(user, Json.encodeToString(batch(listOf(z.copy(isDefault = true, updatedAt = 5)), bases = listOf(BookBase("z", 2)))))
            .assertError(HttpStatusCode.BadRequest, "validation_failed")
        assertFailsWith<IllegalArgumentException> {
            enabled.push(user, batch(listOf(z.copy(isDefault = true, updatedAt = 5)), bases = listOf(BookBase("z", 2))))
        }
        assertEquals(before, snapshot(user))
        assertEquals(seq, sequence())
        push(user, batch(listOf(z.copy(name = "n", updatedAt = 5)), bases = listOf(BookBase("z", 2))))
        push(user, batch(listOf(z.copy(coverPreset = null, updatedAt = 6)), bases = listOf(BookBase("z", 5))))
        requestPush(user, Json.encodeToString(batch(listOf(z.copy(updatedAt = 7)), bases = listOf(BookBase("z", 6)))))
            .assertError(HttpStatusCode.Forbidden, "validation_failed")
    }

    @Test
    fun `V2 preserve unknown originals and hold unrepresentable legacy rows`() = app {
        val user = account()
        push(user, batch(listOf(book("legacy"), book("unsafe"))))
        val legacy = book("legacy").copy(coverPreset = "future")
        val unsafe = book("unsafe", MAX_SAFE_TIME + 1)
        deps.store.ds.connection.use { c ->
            c.prepareStatement("UPDATE v1_books SET updated_at=?, payload=? WHERE user_id=? AND id=?").use { sql ->
                for (row in listOf(legacy, unsafe)) {
                    sql.setLong(1, row.updatedAt)
                    sql.setString(2, Json.encodeToString(row))
                    sql.setString(3, user)
                    sql.setString(4, row.id)
                    assertEquals(1, sql.executeUpdate())
                }
            }
        }
        val edited = legacy.copy(name = "renamed", updatedAt = 3)
        push(user, batch(listOf(edited), bases = listOf(BookBase("legacy", 2))))
        val before = snapshot(user)
        val attempt = batch(listOf(book("unsafe", MAX_SAFE_TIME)), bases = listOf(BookBase("unsafe", 2)))
        requestPush(user, Json.encodeToString(attempt)).assertError(HttpStatusCode.Conflict, "validation_failed")
        assertEquals(before, snapshot(user))
        assertEquals(setOf(edited, unsafe), pull(user).decode<SyncPullResponse>().books.toSet())
    }

    @Test
    fun `V3 two devices queue on one base and replay cannot advance the cursor`() = app {
        val user = account()
        val cursor = push(user, batch(listOf(book("same")))).cursor
        fun change(time: Long) = Json.encodeToString(batch(listOf(book("same", time)), bases = listOf(BookBase("same", 2))))
        coroutineScope {
            deps.store.ds.connection.use { holder ->
                holder.autoCommit = false
                holder.prepareStatement("SELECT id FROM v1_accounts WHERE id=? FOR UPDATE").use {
                    it.setString(1, user)
                    it.executeQuery().use { rows -> check(rows.next()) }
                }
                val postgres = holder.metaData.databaseProductName == "PostgreSQL"
                suspend fun waitForLocks(count: Int) {
                    if (postgres) withTimeout(10000) {
                        holder.createStatement().use { sql ->
                            while (true) {
                                sql.execute("SELECT pg_stat_clear_snapshot()")
                                val waiting = sql.executeQuery("""
                                    WITH RECURSIVE waiting(pid) AS (
                                        SELECT pg_backend_pid()
                                        UNION
                                        SELECT a.pid FROM pg_stat_activity a JOIN waiting w
                                          ON w.pid = ANY(pg_blocking_pids(a.pid))
                                    )
                                    SELECT count(*) - 1 FROM waiting
                                """.trimIndent()).use {
                                    it.next()
                                    it.getInt(1)
                                }
                                if (waiting >= count) break
                                delay(10)
                            }
                        }
                    }
                }
                val first = async(Dispatchers.IO) { requestPush(user, change(3)) }
                val second = try {
                    waitForLocks(1)
                    async(Dispatchers.IO) { requestPush(user, change(4)) }.also { waitForLocks(2) }
                } finally {
                    holder.rollback()
                }
                val responses = listOf(first.await(), second.await())
                assertEquals(listOf(200, 409), responses.map { it.status.value }.sorted())
                responses.single { it.status == HttpStatusCode.Conflict }.assertError(HttpStatusCode.Conflict, "validation_failed")
                // Discard the winning response body and recover from the previous pull cursor.
                val delta = pull(user, cursor.toString()).decode<SyncPullResponse>()
                val winner = delta.books.single()
                assertEquals(book("same", if (responses.first().status.value == 200) 3 else 4), winner)
                val seq = sequence()
                for (time in listOf(winner.updatedAt, 5L)) {
                    requestPush(user, change(time)).assertError(HttpStatusCode.Conflict, "validation_failed")
                }
                assertEquals(seq, sequence())
                assertEquals(delta, pull(user, cursor.toString()).decode<SyncPullResponse>())
            }
        }
    }

    @Test
    fun `V3 cancellation after all writes rolls back and propagates`() = app {
        val user = account()
        val initial = push(user, batch(listOf(book("desk", default = true))))
        val before = snapshot(user)
        val reached = CompletableDeferred<Unit>()
        val release = CountDownLatch(1)
        val store = V1SyncStore(deps.store.ds, nowMillis = {
            reached.complete(Unit)
            check(release.await(10, TimeUnit.SECONDS))
            clock.now
        })
        coroutineScope {
            val attempt = async(Dispatchers.IO) {
                store.push(user, batch(listOf(book("new")), listOf(item()), listOf(attachment()),
                    listOf(CollageStateDto("book", emptyList(), 2, 2))))
            }
            try {
                withTimeout(10000) { reached.await() }
                attempt.cancel()
            } finally {
                release.countDown()
            }
            assertFailsWith<CancellationException> { attempt.await() }
        }
        assertEquals(before, snapshot(user))
        assertEquals(initial.cursor, pull(user).decode<SyncPullResponse>().nextCursor)
    }
}
