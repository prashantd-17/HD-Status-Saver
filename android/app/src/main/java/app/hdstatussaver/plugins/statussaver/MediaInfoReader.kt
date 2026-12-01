package app.hdstatussaver.plugins.statussaver

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Log

/**
 * Reads just enough metadata about one URI to answer "is it still there?" and
 * "how long is this video?" without loading media bytes into memory.
 */
class MediaInfoReader(private val context: Context) {

    data class Info(
        val exists: Boolean,
        val sizeBytes: Long,
        val displayName: String?,
        val mimeType: String?,
        val lastModified: Long,
        val durationMs: Long?,
    )

    fun read(uri: Uri, mimeType: String?, withDuration: Boolean = false): Info {
        var name: String? = null
        var size = 0L
        var modified = 0L
        var exists = false

        try {
            context.contentResolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
                null,
                null,
                null,
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    exists = true
                    name = if (cursor.isNull(0)) null else cursor.getString(0)
                    size = if (cursor.isNull(1)) 0L else cursor.getLong(1)
                }
            }
        } catch (error: Exception) {
            Log.w(TAG, "Metadata query failed for $uri: ${error.message}")
        }

        if (!exists) {
            exists = try {
                context.contentResolver.openInputStream(uri)?.use { true } ?: false
            } catch (error: Exception) {
                false
            }
        }

        if (exists && size == 0L) {
            size = try {
                context.contentResolver.openInputStream(uri)?.use { it.available().toLong() } ?: 0L
            } catch (error: Exception) {
                0L
            }
        }

        val duration = if (withDuration && exists) durationOf(uri) else null
        return Info(
            exists = exists,
            sizeBytes = size,
            displayName = name,
            mimeType = mimeType ?: name?.let { MediaClassifier.mimeTypeOf(it, null) },
            lastModified = modified,
            durationMs = duration,
        )
    }

    private fun durationOf(uri: Uri): Long? {
        val retriever = MediaMetadataRetriever()
        return try {
            retriever.setDataSource(context, uri)
            retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()
        } catch (error: Exception) {
            Log.w(TAG, "Duration unavailable for $uri: ${error.message}")
            null
        } finally {
            runCatching { retriever.release() }
        }
    }

    private companion object {
        const val TAG = "HdsMediaInfo"
    }
}
