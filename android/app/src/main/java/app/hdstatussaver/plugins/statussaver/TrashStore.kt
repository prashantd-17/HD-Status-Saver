package app.hdstatussaver.plugins.statussaver

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import app.hdstatussaver.plugins.statussaver.db.StatusSaverDb
import app.hdstatussaver.plugins.statussaver.db.TrashRow
import java.io.File
import java.util.UUID

/**
 * Recently Deleted.
 *
 * Only files this app wrote are eligible: the row is looked up in `downloads`, the bytes are
 * copied into app-private storage, then the original is deleted through the ContentResolver.
 * If neither step succeeds nothing is recorded, so the library never loses an entry silently.
 *
 * `recoverable` is true only when the private copy really exists; the web layer refuses to
 * offer restore otherwise, which is why this class never guesses.
 *
 * WhatsApp's own status folder is never touched: only rows in `downloads` can be moved here.
 */
class TrashStore(
    private val context: Context,
    private val db: StatusSaverDb,
) {
    private val dir: File
        get() = File(context.filesDir, "trash").apply { if (!exists()) mkdirs() }

    fun move(downloadId: String, retentionDays: Int): TrashRow {
        val record = db.findDownload(downloadId)
            ?: throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Unknown download")
        val now = System.currentTimeMillis()
        val expiresAt = now + retentionDays.coerceIn(1, 90) * DAY_MS
        val rowId = UUID.randomUUID().toString()
        val copy = privateFile(rowId, record.savedFileName)

        val copied = try {
            context.contentResolver.openInputStream(android.net.Uri.parse(record.savedUri))?.use { input ->
                copy.outputStream().use { output -> input.copyTo(output, 64 * 1024) }
            }
            copy.exists() && copy.length() > 0
        } catch (_: Exception) {
            false
        }

        val originalDeleted = try {
            context.contentResolver.delete(android.net.Uri.parse(record.savedUri), null, null) > 0
        } catch (_: Exception) {
            false
        }

        if (!copied && !originalDeleted) {
            copy.delete()
            throw PluginFailure(ErrorCode.UNSUPPORTED_FORMAT, "This file cannot be moved")
        }

        val row = TrashRow(
            id = rowId,
            downloadId = downloadId,
            fileName = record.savedFileName,
            mimeType = record.mimeType,
            mediaType = record.mediaType,
            fileSize = if (copied) copy.length() else record.fileSize,
            deletedAt = now,
            expiresAt = expiresAt,
            recoverable = copied,
        )
        db.insertTrash(row)
        db.deleteDownload(downloadId)
        return row
    }

    /** Writes the private copy back into the gallery. Returns false when it cannot. */
    fun restore(trashId: String): Boolean {
        val row = db.findTrash(trashId) ?: return false
        if (!row.recoverable) return false
        val copy = privateFile(row.id, row.fileName)
        if (!copy.exists()) return false
        val written = writeToGallery(copy, row.fileName, row.mimeType, row.mediaType == "video")
            ?: return false
        copy.delete()
        db.deleteTrashRow(trashId)
        db.insertRestoredDownload(
            originalFileName = row.fileName,
            savedFileName = row.fileName,
            savedUri = written.first,
            mimeType = row.mimeType,
            mediaType = row.mediaType,
            fileSize = written.second,
            downloadedAt = System.currentTimeMillis(),
            sourceApplication = "import",
        )
        return true
    }

    fun purge(trashId: String): Boolean {
        val row = db.findTrash(trashId) ?: return false
        privateFile(row.id, row.fileName).delete()
        return db.deleteTrashRow(trashId)
    }

    fun empty(): Int {
        var removed = 0
        for (row in db.listTrash(System.currentTimeMillis())) {
            privateFile(row.id, row.fileName).delete()
            if (db.deleteTrashRow(row.id)) removed += 1
        }
        return removed
    }

    /** Drops rows past their retention window together with their private copies. */
    fun purgeExpired(): Int {
        var removed = 0
        for (row in db.listExpiredTrash(System.currentTimeMillis())) {
            privateFile(row.id, row.fileName).delete()
            if (db.deleteTrashRow(row.id)) removed += 1
        }
        return removed
    }

    fun heldBytes(): Long = db.listTrash(System.currentTimeMillis()).sumOf { row ->
        if (!row.recoverable) 0L else privateFile(row.id, row.fileName).let { if (it.exists()) it.length() else 0L }
    }

    private fun privateFile(id: String, fileName: String): File =
        File(dir, "$id.${fileName.substringAfterLast('.', "bin")}")

    private fun writeToGallery(file: File, fileName: String, mimeType: String, isVideo: Boolean): Pair<String, Long>? {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val collection = if (isVideo) {
                    MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                } else {
                    MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                }
                val relative = if (isVideo) {
                    "${Environment.DIRECTORY_MOVIES}/HD Status Saver"
                } else {
                    "${Environment.DIRECTORY_PICTURES}/HD Status Saver"
                }
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, fileName)
                    put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, relative)
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val uri = context.contentResolver.insert(collection, values) ?: return null
                context.contentResolver.openOutputStream(uri)?.use { output ->
                    file.inputStream().use { input -> input.copyTo(output, 64 * 1024) }
                } ?: return null
                values.clear()
                values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                context.contentResolver.update(uri, values, null, null)
                uri.toString() to file.length()
            } else {
                @Suppress("DEPRECATION")
                val root = if (isVideo) Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES)
                else Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES)
                val folder = File(root, "HD Status Saver").apply { if (!exists()) mkdirs() }
                val target = File(folder, fileName)
                file.copyTo(target, overwrite = false)
                android.net.Uri.fromFile(target).toString() to target.length()
            }
        } catch (_: Exception) {
            null
        }
    }

    private companion object {
        const val DAY_MS = 24L * 60L * 60L * 1000L
    }
}
