package app.hdstatussaver.plugins.statussaver

/**
 * Destination file naming.
 *
 * Status files are frequently named `abc123.jpg` or even `IMG-20240101-WA0001.jpg`
 * several times over, and a download must never clobber an earlier one. Names are
 * sanitised (no path traversal, no control characters) and de-duplicated with a
 * ` (1)`, ` (2)` … suffix, the same convention Android's own file managers use.
 */
object FileNamePolicy {
    private const val MAX_NAME_LENGTH = 96
    private const val FALLBACK_BASE = "status"

    /** Strips directories and illegal characters; keeps the extension intact. */
    fun sanitize(rawName: String): String {
        val withoutPath = rawName.substringAfterLast('/').substringAfterLast('\\')
        val cleaned = withoutPath
            .replace(Regex("[\\u0000-\\u001F\\u007F]"), "")
            .replace(Regex("[\\\\:*?\"<>|]"), "-")
            .trim()
            .trimStart('.')
        val name = cleaned.ifEmpty { FALLBACK_BASE }
        if (name.length <= MAX_NAME_LENGTH) return name
        val (base, extension) = splitExtension(name)
        val room = MAX_NAME_LENGTH - (if (extension.isEmpty()) 0 else extension.length + 1)
        val clipped = base.take(room.coerceAtLeast(1))
        return if (extension.isEmpty()) clipped else "$clipped.$extension"
    }

    fun splitExtension(fileName: String): Pair<String, String> {
        val dot = fileName.lastIndexOf('.')
        if (dot <= 0 || dot == fileName.length - 1) return fileName to ""
        return fileName.substring(0, dot) to fileName.substring(dot + 1)
    }

    /** `photo.jpg`, 2 → `photo (2).jpg`. */
    fun withSuffix(fileName: String, index: Int): String {
        if (index <= 0) return fileName
        val (base, extension) = splitExtension(fileName)
        val suffix = " ($index)"
        return if (extension.isEmpty()) "$base$suffix" else "$base$suffix.$extension"
    }

    /**
     * First free name according to [isTaken]. Guaranteed to terminate: after
     * [maxAttempts] the current timestamp keeps the name unique.
     *
     * [isTaken] is deliberately the second parameter, but it is *not* last: a trailing
     * lambda at a call site would bind to [maxAttempts] instead, which is what broke the
     * build in DownloadEngine. Always pass the predicate explicitly:
     * `uniqueName(name, { candidate -> taken(candidate) })`.
     */
    fun uniqueName(desiredName: String, isTaken: (String) -> Boolean, maxAttempts: Int = 999): String {
        val safe = sanitize(desiredName)
        if (!isTaken(safe)) return safe
        for (index in 1..maxAttempts) {
            val candidate = withSuffix(safe, index)
            if (!isTaken(candidate)) return candidate
        }
        val (base, extension) = splitExtension(safe)
        val stamp = System.currentTimeMillis()
        return if (extension.isEmpty()) "$base ($stamp)" else "$base ($stamp).$extension"
    }
}
