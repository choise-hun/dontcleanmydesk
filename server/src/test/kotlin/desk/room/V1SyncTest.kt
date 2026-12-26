package desk.room

import desk.room.v1.*
import io.ktor.client.request.bearerAuth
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
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class V1SyncTest {
    private val clock = TestClock()
    private val deps = testDeps(clock, dbUrl = concurrencyDbUrl())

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
    ) = SyncPushRequest(books, items, attachments, collages)

    private suspend fun ApplicationTestBuilder.requestPush(user: String?, json: String) = client.post("/v1/sync/push") {
        user?.let { bearerAuth(V1TestTokens.issue(it, clock.now)) }
        contentType(ContentType.Application.Json)
        setBody(json)
    }

    private suspend fun ApplicationTestBuilder.push(user: String, payload: SyncPushRequest): SyncPushResponse =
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
        assertEquals(batch(), written.conflicts)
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
        val failed = batch(books = listOf(book("book")), items = listOf(item(id = "rollback-sentinel")))
        alter("ALTER TABLE v1_items ADD CONSTRAINT wp32_test_rollback CHECK (id <> 'rollback-sentinel')")
        try {
            requestPush(user, Json.encodeToString(failed)).assertError(HttpStatusCode.InternalServerError, "internal")
            assertEquals(SyncPullResponse(emptyList(), emptyList(), emptyList(), emptyList(), 0, false), pull(user).decode())
        } finally {
            alter("ALTER TABLE v1_items DROP CONSTRAINT wp32_test_rollback")
        }
        val retry = push(user, failed)
        assertEquals(listOf("book"), retry.applied.books)
        assertEquals(listOf("rollback-sentinel"), retry.applied.items)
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
}
