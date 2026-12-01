package app.hdstatussaver.plugins.statussaver

/**
 * Which files count as status media.
 *
 * Deliberately narrow: only formats the Android WebView can actually render are
 * accepted, so the gallery never advertises a file the preview cannot open. Anything
 * else is counted as "skipped" and reported, never silently dropped without a trace.
 */
enum class MediaType(val value: String) {
    IMAGE("image"),
    VIDEO("video"),
}

object MediaClassifier {
    /** Raster formats the WebView decodes reliably on API 23+. */
    val IMAGE_EXTENSIONS: Set<String> = setOf("jpg", "jpeg", "png", "webp")

    /** Container/codec combinations Android's MediaCodec handles on all supported APIs. */
    val VIDEO_EXTENSIONS: Set<String> = setOf("mp4", "m4v", "3gp", "webm")

    private val MIME_BY_EXTENSION: Map<String, String> = mapOf(
        "jpg" to "image/jpeg",
        "jpeg" to "image/jpeg",
        "png" to "image/png",
        "webp" to "image/webp",
        "mp4" to "video/mp4",
        "m4v" to "video/x-m4v",
        "3gp" to "video/3gpp",
        "webm" to "video/webm",
    )

    /** Lower-case extension without the dot, or "" when the name has none. */
    fun extensionOf(fileName: String): String {
        val cleaned = fileName.trim()
        val dot = cleaned.lastIndexOf('.')
        if (dot <= 0 || dot == cleaned.length - 1) return ""
        return cleaned.substring(dot + 1).lowercase()
    }

    fun mediaTypeOf(fileName: String, mimeType: String? = null): MediaType? {
        val extension = extensionOf(fileName)
        if (extension in IMAGE_EXTENSIONS) return MediaType.IMAGE
        if (extension in VIDEO_EXTENSIONS) return MediaType.VIDEO
        // Providers sometimes hand back a generic name but a precise MIME type.
        val mime = mimeType?.lowercase() ?: return null
        return when {
            mime.startsWith("image/") && mime.removePrefix("image/") in IMAGE_EXTENSIONS -> MediaType.IMAGE
            mime.startsWith("video/") && mime.removePrefix("video/") in VIDEO_EXTENSIONS -> MediaType.VIDEO
            else -> null
        }
    }

    fun isSupported(fileName: String, mimeType: String? = null): Boolean = mediaTypeOf(fileName, mimeType) != null

    /** Best-known MIME type: the provider's, when usable, else derived from the name. */
    fun mimeTypeOf(fileName: String, providerMimeType: String?): String {
        val mime = providerMimeType?.trim()?.lowercase()
        if (!mime.isNullOrEmpty() && mime != "application/octet-stream" && mime != "*/*") {
            if (mime.startsWith("image/") || mime.startsWith("video/")) return mime
        }
        return MIME_BY_EXTENSION[extensionOf(fileName)] ?: "application/octet-stream"
    }
}
