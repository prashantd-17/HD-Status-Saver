package app.hdstatussaver.plugins.statussaver

import java.security.MessageDigest

/** One accessible status file. Mirrors the TypeScript `StatusMedia` contract. */
data class StatusMedia(
    val id: String,
    val fileName: String,
    val mimeType: String,
    val mediaType: String,
    val sourceUri: String,
    val fileSize: Long,
    val lastModified: Long,
    val sourceApplication: String,
    val previewUri: String,
    val thumbnailUri: String?,
    val origin: String,
)

object MediaIds {
    /** Stable, opaque id derived from the document URI (never exposes the path). */
    fun forUri(uri: String): String {
        val digest = MessageDigest.getInstance("SHA-1").digest(uri.toByteArray())
        return digest.joinToString(separator = "") { byte -> "%02x".format(byte) }
    }
}
