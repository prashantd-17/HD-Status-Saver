package app.hdstatussaver.plugins.statussaver

import android.content.Context
import android.os.Environment
import android.os.StatFs
import java.io.File

/** Free space on the volume downloads land on, plus the app's own cache usage. */
class StorageStats(private val context: Context) {

    data class Usage(
        val freeBytes: Long,
        val totalBytes: Long,
        val cacheBytes: Long,
        val downloadFolder: String,
    )

    fun usage(): Usage {
        val target = Environment.getExternalStorageDirectory()
        val stat = try {
            StatFs(target.absolutePath)
        } catch (error: Exception) {
            throw PluginFailure(ErrorCode.STORAGE_UNAVAILABLE, error.message)
        }
        return Usage(
            freeBytes = stat.availableBytes,
            totalBytes = stat.totalBytes,
            cacheBytes = directorySize(context.cacheDir),
            downloadFolder = DownloadEngine.relativeFolder(MediaType.IMAGE),
        )
    }

    private fun directorySize(directory: File?): Long {
        if (directory == null || !directory.exists()) return 0L
        return directory.walkTopDown().filter { it.isFile }.sumOf { it.length() }
    }
}
