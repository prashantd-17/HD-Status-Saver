package app.hdstatussaver.plugins.statussaver.db

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import app.hdstatussaver.plugins.statussaver.ErrorCode
import app.hdstatussaver.plugins.statussaver.PluginFailure

/**
 * Local metadata store.
 *
 * Three concerns live here — downloads, favourites and the authorised folder — plus a
 * small `imports` table for files chosen manually. Only metadata is stored; media bytes
 * stay in device storage and are referenced by content URI.
 *
 * Migrations are applied one version at a time so future schema changes can ship without
 * dropping a user's history.
 */
class StatusSaverDb(context: Context) : SQLiteOpenHelper(context, DATABASE_NAME, null, DATABASE_VERSION) {

    override fun onCreate(db: SQLiteDatabase) {
        MIGRATIONS[1]?.invoke(db)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        for (version in (oldVersion + 1)..newVersion) {
            val migration = MIGRATIONS[version]
                ?: throw PluginFailure(ErrorCode.DATABASE_FAILED, "Missing migration $version")
            migration.invoke(db)
        }
    }

    override fun onConfigure(db: SQLiteDatabase) {
        db.setForeignKeyConstraintsEnabled(true)
    }

    /* ── Downloads ──────────────────────────────────────────────────────── */

    @Synchronized
    fun saveDownload(record: DownloadRecord): Boolean = write { db ->
        db.insertWithOnConflict(TABLE_DOWNLOADS, null, record.toValues(), SQLiteDatabase.CONFLICT_REPLACE) != -1L
    }

    @Synchronized
    fun listDownloads(): List<DownloadRecord> = read { db ->
        db.query(
            TABLE_DOWNLOADS,
            null,
            null,
            null,
            null,
            null,
            "$COL_DOWNLOADED_AT DESC",
        ).use { cursor ->
            buildList {
                while (cursor.moveToNext()) add(cursor.toDownloadRecord())
            }
        }
    }

    @Synchronized
    fun findDownload(id: String): DownloadRecord? = read { db ->
        db.query(TABLE_DOWNLOADS, null, "$COL_ID = ?", arrayOf(id), null, null, null).use { cursor ->
            if (cursor.moveToFirst()) cursor.toDownloadRecord() else null
        }
    }

    /** Used to answer "is this exact file already saved?" without re-reading the source. */
    @Synchronized
    fun findDownloadByOriginal(originalFileName: String, fileSize: Long): DownloadRecord? = read { db ->
        db.query(
            TABLE_DOWNLOADS,
            null,
            "$COL_ORIGINAL_NAME = ? AND $COL_FILE_SIZE = ?",
            arrayOf(originalFileName, fileSize.toString()),
            null,
            null,
            "$COL_DOWNLOADED_AT DESC",
            "1",
        ).use { cursor -> if (cursor.moveToFirst()) cursor.toDownloadRecord() else null }
    }

    @Synchronized
    fun deleteDownload(id: String): Boolean = write { db ->
        db.delete(TABLE_DOWNLOADS, "$COL_ID = ?", arrayOf(id)) > 0
    }

    /* ── Favourites ─────────────────────────────────────────────────────── */

    @Synchronized
    fun addFavorite(mediaId: String, id: String, createdAt: Long): Boolean = write { db ->
        val values = ContentValues().apply {
            put(COL_ID, id)
            put("media_id", mediaId)
            put(COL_CREATED_AT, createdAt)
        }
        db.insertWithOnConflict(TABLE_FAVORITES, null, values, SQLiteDatabase.CONFLICT_IGNORE) != -1L
    }

    @Synchronized
    fun removeFavorite(mediaId: String): Boolean = write { db ->
        db.delete(TABLE_FAVORITES, "media_id = ?", arrayOf(mediaId)) > 0
    }

    @Synchronized
    fun isFavorite(mediaId: String): Boolean = read { db ->
        db.query(TABLE_FAVORITES, arrayOf("media_id"), "media_id = ?", arrayOf(mediaId), null, null, null)
            .use { it.count > 0 }
    }

    @Synchronized
    fun listFavorites(): List<FavoriteRecord> = read { db ->
        db.query(TABLE_FAVORITES, null, null, null, null, null, "$COL_CREATED_AT DESC").use { cursor ->
            buildList {
                while (cursor.moveToNext()) {
                    add(
                        FavoriteRecord(
                            id = cursor.getString(cursor.getColumnIndexOrThrow(COL_ID)),
                            mediaId = cursor.getString(cursor.getColumnIndexOrThrow("media_id")),
                            createdAt = cursor.getLong(cursor.getColumnIndexOrThrow(COL_CREATED_AT)),
                        ),
                    )
                }
            }
        }
    }

    /* ── Authorised folder ──────────────────────────────────────────────── */

    @Synchronized
    fun saveStorageSetting(folderUri: String, folderType: String): Boolean = write { db ->
        val now = System.currentTimeMillis()
        val existingUpdatedAt = read { inner ->
            inner.query(TABLE_SETTINGS, arrayOf(COL_CREATED_AT), "$COL_ID = 1", null, null, null, null).use {
                if (it.moveToFirst()) it.getLong(0) else now
            }
        }
        val values = ContentValues().apply {
            put(COL_ID, 1)
            put("selected_folder_uri", folderUri)
            put("folder_type", folderType)
            put(COL_CREATED_AT, existingUpdatedAt)
            put("updated_at", now)
        }
        db.insertWithOnConflict(TABLE_SETTINGS, null, values, SQLiteDatabase.CONFLICT_REPLACE) != -1L
    }

    @Synchronized
    fun storageSetting(): StorageSetting? = read { db ->
        db.query(TABLE_SETTINGS, null, "$COL_ID = 1", null, null, null, null).use { cursor ->
            if (!cursor.moveToFirst()) return@read null
            StorageSetting(
                folderUri = cursor.getString(cursor.getColumnIndexOrThrow("selected_folder_uri")),
                folderType = cursor.getString(cursor.getColumnIndexOrThrow("folder_type")),
                createdAt = cursor.getLong(cursor.getColumnIndexOrThrow(COL_CREATED_AT)),
                updatedAt = cursor.getLong(cursor.getColumnIndexOrThrow("updated_at")),
            )
        }
    }

    @Synchronized
    fun clearStorageSetting(): Boolean = write { db ->
        db.delete(TABLE_SETTINGS, "$COL_ID = 1", null) >= 0
    }

    /* ── Manual imports ─────────────────────────────────────────────────── */

    @Synchronized
    fun saveImport(record: ImportRecord): Boolean = write { db ->
        db.insertWithOnConflict(TABLE_IMPORTS, null, record.toValues(), SQLiteDatabase.CONFLICT_REPLACE) != -1L
    }

    @Synchronized
    fun listImports(): List<ImportRecord> = read { db ->
        db.query(TABLE_IMPORTS, null, null, null, null, null, "$COL_ADDED_AT DESC").use { cursor ->
            buildList {
                while (cursor.moveToNext()) {
                    add(
                        ImportRecord(
                            id = cursor.getString(cursor.getColumnIndexOrThrow(COL_ID)),
                            uri = cursor.getString(cursor.getColumnIndexOrThrow("uri")),
                            displayName = cursor.getString(cursor.getColumnIndexOrThrow("display_name")),
                            mimeType = cursor.getString(cursor.getColumnIndexOrThrow("mime_type")),
                            fileSize = cursor.getLong(cursor.getColumnIndexOrThrow("file_size")),
                            addedAt = cursor.getLong(cursor.getColumnIndexOrThrow(COL_ADDED_AT)),
                        ),
                    )
                }
            }
        }
    }

    @Synchronized
    fun removeImport(id: String): Boolean = write { db ->
        db.delete(TABLE_IMPORTS, "$COL_ID = ?", arrayOf(id)) > 0
    }

    @Synchronized
    fun clearImports(): Boolean = write { db ->
        db.delete(TABLE_IMPORTS, null, null) >= 0
    }

    /* ── Plumbing ───────────────────────────────────────────────────────── */

    private inline fun <T> read(work: (SQLiteDatabase) -> T): T = try {
        work(readableDatabase)
    } catch (failure: PluginFailure) {
        throw failure
    } catch (error: Exception) {
        throw PluginFailure(ErrorCode.DATABASE_FAILED, error.message)
    }

    private inline fun <T> write(work: (SQLiteDatabase) -> T): T = try {
        work(writableDatabase)
    } catch (failure: PluginFailure) {
        throw failure
    } catch (error: Exception) {
        throw PluginFailure(ErrorCode.DATABASE_FAILED, error.message)
    }

    private fun DownloadRecord.toValues(): ContentValues = ContentValues().apply {
        put(COL_ID, id)
        put(COL_ORIGINAL_NAME, originalFileName)
        put(COL_SAVED_NAME, savedFileName)
        put("saved_uri", savedUri)
        put("mime_type", mimeType)
        put("media_type", mediaType)
        put(COL_FILE_SIZE, fileSize)
        put(COL_DOWNLOADED_AT, downloadedAt)
        put("source_application", sourceApplication)
        put("content_hash", contentHash)
        put(COL_CREATION_CATEGORY, creationCategory)
        put(COL_TOOL, tool)
    }

    private fun ImportRecord.toValues(): ContentValues = ContentValues().apply {
        put(COL_ID, id)
        put("uri", uri)
        put("display_name", displayName)
        put("mime_type", mimeType)
        put(COL_FILE_SIZE, fileSize)
        put(COL_ADDED_AT, addedAt)
    }

    private fun Cursor.toDownloadRecord(): DownloadRecord = DownloadRecord(
        id = getString(getColumnIndexOrThrow(COL_ID)),
        originalFileName = getString(getColumnIndexOrThrow(COL_ORIGINAL_NAME)),
        savedFileName = getString(getColumnIndexOrThrow(COL_SAVED_NAME)),
        savedUri = getString(getColumnIndexOrThrow("saved_uri")),
        mimeType = getString(getColumnIndexOrThrow("mime_type")),
        mediaType = getString(getColumnIndexOrThrow("media_type")),
        fileSize = getLong(getColumnIndexOrThrow(COL_FILE_SIZE)),
        downloadedAt = getLong(getColumnIndexOrThrow(COL_DOWNLOADED_AT)),
        sourceApplication = getString(getColumnIndexOrThrow("source_application")),
        contentHash = if (isNull(getColumnIndexOrThrow("content_hash"))) null
        else getString(getColumnIndexOrThrow("content_hash")),
        creationCategory = nullableString(COL_CREATION_CATEGORY),
        tool = nullableString(COL_TOOL),
    )

    /** Columns added by later migrations may be absent from an old cursor; treat as null. */
    private fun Cursor.nullableString(column: String): String? {
        val index = getColumnIndex(column)
        return if (index < 0 || isNull(index)) null else getString(index)
    }

    companion object {
        const val DATABASE_NAME = "hd_status_saver.db"
        const val DATABASE_VERSION = 2

        private const val TABLE_DOWNLOADS = "downloads"
        private const val TABLE_FAVORITES = "favorites"
        private const val TABLE_SETTINGS = "storage_settings"
        private const val TABLE_IMPORTS = "imports"

        private const val COL_ID = "id"
        private const val COL_ORIGINAL_NAME = "original_file_name"
        private const val COL_SAVED_NAME = "saved_file_name"
        private const val COL_FILE_SIZE = "file_size"
        private const val COL_DOWNLOADED_AT = "downloaded_at"
        private const val COL_CREATED_AT = "created_at"
        private const val COL_ADDED_AT = "added_at"
        private const val COL_CREATION_CATEGORY = "creation_category"
        private const val COL_TOOL = "tool"

        /** version → migration. New versions append here; existing entries never change. */
        private val MIGRATIONS: Map<Int, (SQLiteDatabase) -> Unit> = mapOf(
            1 to { db ->
                db.execSQL(
                    """
                    CREATE TABLE $TABLE_DOWNLOADS (
                        $COL_ID TEXT PRIMARY KEY NOT NULL,
                        $COL_ORIGINAL_NAME TEXT NOT NULL,
                        $COL_SAVED_NAME TEXT NOT NULL,
                        saved_uri TEXT NOT NULL,
                        mime_type TEXT NOT NULL,
                        media_type TEXT NOT NULL,
                        $COL_FILE_SIZE INTEGER NOT NULL DEFAULT 0,
                        $COL_DOWNLOADED_AT INTEGER NOT NULL,
                        source_application TEXT NOT NULL DEFAULT 'unknown',
                        content_hash TEXT
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE INDEX idx_downloads_downloaded_at ON $TABLE_DOWNLOADS($COL_DOWNLOADED_AT DESC)")
                db.execSQL("CREATE INDEX idx_downloads_media_type ON $TABLE_DOWNLOADS(media_type)")
                db.execSQL("CREATE UNIQUE INDEX idx_downloads_saved_uri ON $TABLE_DOWNLOADS(saved_uri)")

                db.execSQL(
                    """
                    CREATE TABLE $TABLE_FAVORITES (
                        $COL_ID TEXT PRIMARY KEY NOT NULL,
                        media_id TEXT NOT NULL UNIQUE,
                        $COL_CREATED_AT INTEGER NOT NULL
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE INDEX idx_favorites_created_at ON $TABLE_FAVORITES($COL_CREATED_AT DESC)")

                db.execSQL(
                    """
                    CREATE TABLE $TABLE_SETTINGS (
                        $COL_ID INTEGER PRIMARY KEY NOT NULL CHECK ($COL_ID = 1),
                        selected_folder_uri TEXT NOT NULL,
                        folder_type TEXT NOT NULL DEFAULT 'unknown',
                        $COL_CREATED_AT INTEGER NOT NULL,
                        updated_at INTEGER NOT NULL
                    )
                    """.trimIndent(),
                )

                db.execSQL(
                    """
                    CREATE TABLE $TABLE_IMPORTS (
                        $COL_ID TEXT PRIMARY KEY NOT NULL,
                        uri TEXT NOT NULL,
                        display_name TEXT NOT NULL,
                        mime_type TEXT NOT NULL,
                        $COL_FILE_SIZE INTEGER NOT NULL DEFAULT 0,
                        $COL_ADDED_AT INTEGER NOT NULL
                    )
                    """.trimIndent(),
                )
                db.execSQL("CREATE INDEX idx_imports_added_at ON $TABLE_IMPORTS($COL_ADDED_AT DESC)")
            },
            // v2 — Phase 3 studio outputs are downloads too, with their category recorded.
            2 to { db ->
                db.execSQL("ALTER TABLE $TABLE_DOWNLOADS ADD COLUMN $COL_CREATION_CATEGORY TEXT")
                db.execSQL("ALTER TABLE $TABLE_DOWNLOADS ADD COLUMN $COL_TOOL TEXT")
                db.execSQL("CREATE INDEX idx_downloads_creation ON $TABLE_DOWNLOADS($COL_CREATION_CATEGORY)")
            },
        )
    }
}
