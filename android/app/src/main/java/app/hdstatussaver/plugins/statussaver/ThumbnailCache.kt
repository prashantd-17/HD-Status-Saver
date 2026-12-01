package app.hdstatussaver.plugins.statussaver

import android.content.ContentResolver
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.util.Log
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest

/**
 * Small, cached previews.
 *
 * Decoding a 12 MP status image at full size in a grid would exhaust memory, so every
 * tile gets a downscaled JPEG (≤ [TARGET_PX] px) written once to the app cache and served
 * to the WebView from there. Full-resolution files are only streamed when the user opens
 * the immersive preview.
 */
class ThumbnailCache(
    private val context: Context,
    private val resolver: ContentResolver,
) {

    private val directory: File by lazy {
        File(context.cacheDir, DIRECTORY_NAME).apply { mkdirs() }
    }

    /** Returns a `file://` path to the cached thumbnail, or null when it cannot be built. */
    fun thumbnailFor(uri: Uri, mediaType: MediaType, version: Long = 0L): String? {
        val cacheFile = File(directory, "${fingerprint(uri, mediaType, version)}.jpg")
        if (cacheFile.exists() && cacheFile.length() > 0) return "file://${cacheFile.absolutePath}"

        val bitmap = try {
            if (mediaType == MediaType.VIDEO) videoFrame(uri) else imageBitmap(uri)
        } catch (error: Exception) {
            Log.w(TAG, "Thumbnail failed for $uri: ${error.message}")
            null
        } ?: return null

        return try {
            FileOutputStream(cacheFile).use { output ->
                bitmap.compress(Bitmap.CompressFormat.JPEG, QUALITY, output)
            }
            "file://${cacheFile.absolutePath}"
        } catch (error: Exception) {
            Log.w(TAG, "Could not cache thumbnail for $uri: ${error.message}")
            null
        } finally {
            bitmap.recycle()
        }
    }

    fun clear() {
        directory.listFiles()?.forEach { it.delete() }
    }

    fun sizeBytes(): Long = directory.listFiles()?.sumOf { it.length() } ?: 0L

    private fun imageBitmap(uri: Uri): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

        val options = BitmapFactory.Options().apply {
            inSampleSize = sampleSizeFor(bounds.outWidth, bounds.outHeight, TARGET_PX)
            inPreferredConfig = Bitmap.Config.RGB_565
        }
        return resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
    }

    private fun videoFrame(uri: Uri): Bitmap? {
        val retriever = MediaMetadataRetriever()
        return try {
            retriever.setDataSource(context, uri)
            val frame = retriever.getFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC) ?: return null
            scale(frame, TARGET_PX)
        } catch (error: Exception) {
            Log.w(TAG, "Video frame failed: ${error.message}")
            null
        } finally {
            runCatching { retriever.release() }
        }
    }

    private fun scale(source: Bitmap, maxPx: Int): Bitmap {
        val longest = maxOf(source.width, source.height)
        if (longest <= maxPx) return source
        val ratio = maxPx.toFloat() / longest
        val width = (source.width * ratio).toInt().coerceAtLeast(1)
        val height = (source.height * ratio).toInt().coerceAtLeast(1)
        val scaled = Bitmap.createScaledBitmap(source, width, height, true)
        if (scaled !== source) source.recycle()
        return scaled
    }

    private fun fingerprint(uri: Uri, mediaType: MediaType, version: Long): String {
        val raw = "${uri}|${mediaType.value}|$version|$TARGET_PX"
        return MessageDigest.getInstance("SHA-1").digest(raw.toByteArray())
            .joinToString(separator = "") { byte -> "%02x".format(byte) }
    }

    private fun sampleSizeFor(width: Int, height: Int, targetPx: Int): Int {
        var sample = 1
        while (width / (sample * 2) >= targetPx && height / (sample * 2) >= targetPx) sample *= 2
        return sample
    }

    private companion object {
        const val TAG = "HdsThumbnails"
        const val DIRECTORY_NAME = "status-thumbnails"
        const val TARGET_PX = 360
        const val QUALITY = 80
    }
}
