package app.hdstatussaver.plugins.statussaver

import android.content.ContentResolver
import android.content.ContentValues
import android.content.Context
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.StatFs
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Log
import app.hdstatussaver.plugins.statussaver.db.DownloadRecord
import app.hdstatussaver.plugins.statussaver.db.StatusSaverDb
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.util.UUID

/**
 * Writes copies into the device gallery.
 *
 * Rules that matter for trust:
 *  - the original bytes are streamed, never re-encoded,
 *  - nothing is reported as saved until the written file is read back and verified,
 *  - the source URI is only read; WhatsApp's own file is never modified or deleted,
 *  - a failure removes the half-written entry so the gallery is never left with debris.
 */
class DownloadEngine(
    private val context: Context,
    private val db: StatusSaverDb,
    private val onProgress: (String, Int) -> Unit,
) {

    data class Request(
        val id: String,
        val sourceUri: String,
        val fileName: String,
        val mimeType: String?,
        val mediaType: MediaType,
        val sourceApplication: String,
        val fileSizeHint: Long,
    )

    data class Outcome(
        val record: DownloadRecord,
        val duplicate: Boolean,
        val bytesCopied: Long,
    )

    private val resolver: ContentResolver get() = context.contentResolver

    fun save(request: Request): Outcome {
        val sourceUri = runCatching { Uri.parse(request.sourceUri) }
            .getOrElse { throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Unparseable source URI") }

        val size = sourceSize(sourceUri, request.fileSizeHint)
        ensureSourceReadable(sourceUri, size)
        reportDuplicate(request, size)?.let { return it }
        ensureFreeSpace(size)

        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            saveThroughMediaStore(request, sourceUri, size)
        } else {
            saveToPublicFolder(request, sourceUri, size)
        }
    }

    /** Removes the stored copy. Returns false when it had already gone. */
    fun deleteStoredFile(record: DownloadRecord): Boolean = try {
        val uri = Uri.parse(record.savedUri)
        when (uri.scheme) {
            "content" -> resolver.delete(uri, null, null) > 0
            "file" -> uri.path?.let { File(it).delete() } ?: false
            else -> false
        }
    } catch (error: Exception) {
        Log.w(TAG, "Could not delete a stored copy: ${error.message}")
        false
    }

    fun storedFileExists(record: DownloadRecord): Boolean = try {
        when (Uri.parse(record.savedUri).scheme) {
            "content" -> resolver.openInputStream(Uri.parse(record.savedUri))?.use { true } ?: false
            "file" -> Uri.parse(record.savedUri).path?.let { File(it).exists() } ?: false
            else -> false
        }
    } catch (error: Exception) {
        false
    }

    private fun saveThroughMediaStore(request: Request, sourceUri: Uri, expectedSize: Long): Outcome {
        val mimeType = MediaClassifier.mimeTypeOf(request.fileName, request.mimeType)
        val folder = relativePathWithSlash(request.mediaType)
        // isTaken goes in as the *second argument*: it is not the last parameter of
        // uniqueName(), so a trailing lambda would bind to maxAttempts instead.
        val displayName = FileNamePolicy.uniqueName(
            FileNamePolicy.sanitize(request.fileName),
            { candidate -> mediaStoreHasFile(folder, candidate) },
        )
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, displayName)
            put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
            put(MediaStore.MediaColumns.RELATIVE_PATH, folder)
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val collection = collectionFor(request.mediaType)
        val target = try {
            resolver.insert(collection, values)
        } catch (error: Exception) {
            throw PluginFailure(ErrorCode.WRITE_FAILED, error.message)
        } ?: throw PluginFailure(ErrorCode.WRITE_FAILED, "MediaStore refused the insert")

        val copied = try {
            copyWithProgress(sourceUri, target, request.id, expectedSize)
        } catch (failure: Exception) {
            resolver.delete(target, null, null)
            throw failure
        }

        val verifiedSize = sizeOf(target)
        if (copied <= 0 || (verifiedSize != null && verifiedSize != copied)) {
            resolver.delete(target, null, null)
            throw PluginFailure(
                ErrorCode.WRITE_FAILED,
                "Verification failed (copied=$copied reported=$verifiedSize)",
            )
        }

        values.clear()
        values.put(MediaStore.MediaColumns.IS_PENDING, 0)
        resolver.update(target, values, null, null)

        return persist(request, target.toString(), displayName, mimeType, copied)
    }

    @Suppress("DEPRECATION")
    private fun saveToPublicFolder(request: Request, sourceUri: Uri, expectedSize: Long): Outcome {
        val mimeType = MediaClassifier.mimeTypeOf(request.fileName, request.mimeType)
        val base = Environment.getExternalStoragePublicDirectory(
            if (request.mediaType == MediaType.VIDEO) Environment.DIRECTORY_MOVIES else Environment.DIRECTORY_PICTURES,
        )
        val folder = File(base, FOLDER_NAME)
        if (!folder.exists() && !folder.mkdirs()) {
            throw PluginFailure(ErrorCode.WRITE_FAILED, "Could not create ${folder.absolutePath}")
        }
        val displayName = FileNamePolicy.uniqueName(
            FileNamePolicy.sanitize(request.fileName),
            { candidate -> File(folder, candidate).exists() },
        )
        val target = File(folder, displayName)
        val copied = try {
            FileOutputStream(target).use { output ->
                resolver.openInputStream(sourceUri)?.use { input ->
                    pump(input, output, request.id, expectedSize)
                } ?: throw PluginFailure(ErrorCode.SOURCE_MISSING, "Source stream unavailable")
            }
        } catch (failure: Exception) {
            target.delete()
            throw if (failure is PluginFailure) failure else PluginFailure(ErrorCode.WRITE_FAILED, failure.message)
        }

        if (copied <= 0 || target.length() != copied) {
            target.delete()
            throw PluginFailure(ErrorCode.WRITE_FAILED, "Verification failed after legacy write")
        }

        MediaScannerConnection.scanFile(context, arrayOf(target.absolutePath), arrayOf(mimeType), null)
        val uri = Uri.fromFile(target)
        return persist(request, uri.toString(), displayName, mimeType, copied)
    }

    private fun persist(
        request: Request,
        savedUri: String,
        savedFileName: String,
        mimeType: String,
        bytes: Long,
    ): Outcome {
        val record = DownloadRecord(
            id = request.id.ifEmpty { UUID.randomUUID().toString() },
            originalFileName = request.fileName,
            savedFileName = savedFileName,
            savedUri = savedUri,
            mimeType = mimeType,
            mediaType = request.mediaType.value,
            fileSize = bytes,
            downloadedAt = System.currentTimeMillis(),
            sourceApplication = request.sourceApplication,
            contentHash = null,
        )
        if (!db.saveDownload(record)) {
            throw PluginFailure(ErrorCode.DATABASE_FAILED, "Could not record the download")
        }
        onProgress(request.id, 100)
        return Outcome(record = record, duplicate = false, bytesCopied = bytes)
    }

    private fun reportDuplicate(request: Request, size: Long): Outcome? {
        if (size <= 0) return null
        val existing = db.findDownloadByOriginal(request.fileName, size) ?: return null
        if (!storedFileExists(existing)) return null
        onProgress(request.id, 100)
        return Outcome(record = existing, duplicate = true, bytesCopied = 0)
    }

    private fun copyWithProgress(source: Uri, target: Uri, id: String, expectedSize: Long): Long {
        val input = resolver.openInputStream(source)
            ?: throw PluginFailure(ErrorCode.SOURCE_MISSING, "Source stream unavailable")
        val output = resolver.openOutputStream(target)
            ?: run {
                input.close()
                throw PluginFailure(ErrorCode.WRITE_FAILED, "Output stream unavailable")
            }
        return input.use { from ->
            output.use { to -> pump(from, to, id, expectedSize) }
        }
    }

    private fun pump(input: java.io.InputStream, output: java.io.OutputStream, id: String, expectedSize: Long): Long {
        val buffer = ByteArray(BUFFER_SIZE)
        var total = 0L
        var lastPercent = -1
        while (true) {
            val read = input.read(buffer)
            if (read <= 0) break
            try {
                output.write(buffer, 0, read)
            } catch (error: IOException) {
                throw PluginFailure(ErrorCode.WRITE_FAILED, error.message)
            }
            total += read
            if (expectedSize > 0) {
                val percent = ((total * 100) / expectedSize).toInt().coerceIn(0, 99)
                if (percent != lastPercent) {
                    lastPercent = percent
                    onProgress(id, percent)
                }
            }
        }
        try {
            output.flush()
        } catch (error: IOException) {
            throw PluginFailure(ErrorCode.WRITE_FAILED, error.message)
        }
        return total
    }

    private fun sourceSize(uri: Uri, hint: Long): Long {
        if (hint > 0) return hint
        return try {
            resolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst() && !cursor.isNull(0)) cursor.getLong(0) else 0L
            } ?: 0L
        } catch (error: Exception) {
            0L
        }
    }

    private fun ensureSourceReadable(uri: Uri, size: Long) {
        val stream = try {
            resolver.openInputStream(uri)
        } catch (error: SecurityException) {
            throw PluginFailure(ErrorCode.FOLDER_PERMISSION_LOST, error.message)
        } catch (error: Exception) {
            throw PluginFailure(ErrorCode.READ_FAILED, error.message)
        } ?: throw PluginFailure(ErrorCode.SOURCE_MISSING, "Source is no longer available")
        stream.use {
            if (size > 0) {
                val first = ByteArray(1)
                try {
                    if (it.read(first) < 0) throw PluginFailure(ErrorCode.SOURCE_MISSING, "Source is empty")
                } catch (error: IOException) {
                    throw PluginFailure(ErrorCode.READ_FAILED, error.message)
                }
            }
        }
    }

    private fun ensureFreeSpace(size: Long) {
        val stat = try {
            StatFs(Environment.getExternalStorageDirectory().absolutePath)
        } catch (error: Exception) {
            throw PluginFailure(ErrorCode.STORAGE_UNAVAILABLE, error.message)
        }
        val required = size + HEADROOM_BYTES
        if (stat.availableBytes < required) {
            throw PluginFailure(ErrorCode.INSUFFICIENT_STORAGE, "Needed $required, free ${stat.availableBytes}")
        }
    }

    private fun collectionFor(mediaType: MediaType): Uri = if (mediaType == MediaType.VIDEO) {
        MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
    } else {
        MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
    }

    private fun sizeOf(uri: Uri): Long? = try {
        resolver.query(uri, arrayOf(MediaStore.MediaColumns.SIZE), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst() && !cursor.isNull(0)) cursor.getLong(0) else null
        }
    } catch (error: Exception) {
        null
    }

    private fun mediaStoreHasFile(folder: String, displayName: String): Boolean = try {
        resolver.query(
            collectionFor(if (folder.startsWith(Environment.DIRECTORY_MOVIES)) MediaType.VIDEO else MediaType.IMAGE),
            arrayOf(MediaStore.MediaColumns._ID),
            "${MediaStore.MediaColumns.RELATIVE_PATH} = ? AND ${MediaStore.MediaColumns.DISPLAY_NAME} = ?",
            arrayOf(folder, displayName),
            null,
        )?.use { it.count > 0 } ?: false
    } catch (error: Exception) {
        false
    }

    companion object {
        private const val TAG = "HdsDownloads"
        const val FOLDER_NAME = "HD Status Saver"
        private const val BUFFER_SIZE = 128 * 1024
        private const val HEADROOM_BYTES = 5L * 1024 * 1024

        fun relativeFolder(mediaType: MediaType): String = if (mediaType == MediaType.VIDEO) {
            "${Environment.DIRECTORY_MOVIES}/$FOLDER_NAME"
        } else {
            "${Environment.DIRECTORY_PICTURES}/$FOLDER_NAME"
        }

        private fun relativePathWithSlash(mediaType: MediaType): String = "${relativeFolder(mediaType)}/"
    }
}
