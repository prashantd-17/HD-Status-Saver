package app.hdstatussaver.plugins.statussaver

import android.content.Context
import android.net.Uri
import android.util.Base64
import android.util.Log
import app.hdstatussaver.plugins.statussaver.db.DownloadRecord
import app.hdstatussaver.plugins.statussaver.db.StatusSaverDb
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Chunked creation export — the Android half of the studio's export path.
 *
 * The WebView renders a creation on a canvas and hands the bytes over in base64 chunks of at
 * most [MAX_CHUNK_BYTES]. Nothing larger than one chunk is ever held in memory on either
 * side: each chunk is decoded, written and dropped. The finished file is published through
 * the same verified [DownloadEngine] the download flow uses, so a studio export is subject
 * to exactly the same rules — write, read back, check the size, only then report success.
 *
 * Originals are never touched: creations are always new files with new names.
 */
class CreationExport(
    private val context: Context,
    private val db: StatusSaverDb,
    private val downloads: DownloadEngine,
) {

    data class Request(
        val fileName: String,
        val mimeType: String,
        val kind: MediaType,
        val category: String,
        val tool: String,
        val width: Int,
        val height: Int,
        val sizeBytes: Long,
        val durationMs: Long?,
    )

    data class Handle(val uploadId: String, val maxChunkBytes: Int)

    private class Session(val request: Request, val file: File, val output: FileOutputStream) {
        var written: Long = 0
    }

    private val sessions = ConcurrentHashMap<String, Session>()

    fun begin(request: Request): Handle {
        if (request.sizeBytes <= 0 || request.sizeBytes > MAX_EXPORT_BYTES) {
            throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Refusing ${request.sizeBytes} bytes")
        }
        if (request.fileName.isBlank()) {
            throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing file name")
        }
        if (sessions.size >= MAX_CONCURRENT) {
            throw PluginFailure(ErrorCode.WRITE_FAILED, "Too many exports in flight")
        }
        val uploadId = UUID.randomUUID().toString()
        val directory = File(context.cacheDir, TEMP_FOLDER)
        if (!directory.exists() && !directory.mkdirs()) {
            throw PluginFailure(ErrorCode.STORAGE_UNAVAILABLE, "No cache directory")
        }
        val file = File(directory, "$uploadId.part")
        val output = try {
            FileOutputStream(file)
        } catch (error: IOException) {
            throw PluginFailure(ErrorCode.WRITE_FAILED, error.message)
        }
        sessions[uploadId] = Session(request, file, output)
        return Handle(uploadId, MAX_CHUNK_BYTES)
    }

    /** Returns the number of bytes written so far. */
    fun append(uploadId: String, chunk: String): Long {
        val session = sessions[uploadId]
            ?: throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Unknown upload $uploadId")
        // Bound the decode before it happens: a huge base64 string would be expanded in
        // memory first, which is a trivial way to exhaust the heap from the web layer.
        if (chunk.length > MAX_CHUNK_ENCODED_LENGTH) {
            abort(uploadId)
            throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Chunk exceeds $MAX_CHUNK_BYTES bytes")
        }
        val bytes = try {
            Base64.decode(chunk, Base64.DEFAULT)
        } catch (error: IllegalArgumentException) {
            abort(uploadId)
            throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Malformed chunk")
        }
        if (session.written + bytes.size > session.request.sizeBytes) {
            abort(uploadId)
            throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Export exceeds the declared size")
        }
        synchronized(session) {
            try {
                session.output.write(bytes)
                session.output.flush()
            } catch (error: IOException) {
                abort(uploadId)
                throw PluginFailure(ErrorCode.WRITE_FAILED, error.message)
            }
            session.written += bytes.size
            return session.written
        }
    }

    fun finish(uploadId: String): DownloadRecord {
        val session = sessions.remove(uploadId)
            ?: throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Unknown upload $uploadId")
        try {
            synchronized(session) {
                session.output.flush()
                session.output.close()
            }
            val written = session.written
            if (written <= 0 || session.file.length() != written) {
                throw PluginFailure(
                    ErrorCode.WRITE_FAILED,
                    "Verification failed (written=$written onDisk=${session.file.length()})",
                )
            }
            val outcome = downloads.save(
                DownloadEngine.Request(
                    id = uploadId,
                    sourceUri = Uri.fromFile(session.file).toString(),
                    fileName = session.request.fileName,
                    mimeType = session.request.mimeType,
                    mediaType = session.request.kind,
                    sourceApplication = SOURCE_APPLICATION,
                    fileSizeHint = written,
                ),
            )
            val record = outcome.record.copy(
                creationCategory = session.request.category,
                tool = session.request.tool,
            )
            if (!db.saveDownload(record)) {
                throw PluginFailure(ErrorCode.DATABASE_FAILED, "Could not record the creation")
            }
            return record
        } finally {
            sessions.remove(uploadId)
            session.file.delete()
        }
    }

    fun abort(uploadId: String): Boolean {
        val session = sessions.remove(uploadId) ?: return false
        try {
            synchronized(session) {
                runCatching { session.output.close() }
            }
        } catch (error: Exception) {
            Log.w(TAG, "Could not close ${uploadId}: ${error.message}")
        }
        return session.file.delete()
    }

    /** Drops any half-written files left behind by a previous process death. */
    fun clearTemporaryFiles() {
        val directory = File(context.cacheDir, TEMP_FOLDER)
        val stale = directory.listFiles() ?: return
        for (file in stale) {
            if (sessions.values.none { it.file == file }) file.delete()
        }
    }

    companion object {
        private const val TAG = "HdsCreationExport"
        const val MAX_CHUNK_BYTES = 96 * 1024

        /** base64 inflates by 4/3; allow the padding plus one line of tolerance. */
        private const val MAX_CHUNK_ENCODED_LENGTH = (MAX_CHUNK_BYTES / 3 + 1) * 4 + 8
        private const val MAX_EXPORT_BYTES = 64L * 1024 * 1024
        private const val MAX_CONCURRENT = 4
        private const val TEMP_FOLDER = "studio-export"
        const val SOURCE_APPLICATION = "studio"
    }
}
