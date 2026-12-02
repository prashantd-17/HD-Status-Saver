package app.hdstatussaver.plugins.statussaver.db

/** A user collection. Metadata only: media bytes are never copied into a collection. */
data class CollectionRow(
    val id: String,
    val name: String,
    val coverUri: String?,
    val createdAt: Long,
    val updatedAt: Long,
    val itemIds: List<String>,
)

/**
 * A file the app moved out of the library. `recoverable` is only true when the private copy
 * was actually written — the UI must not offer restore for a row that says otherwise.
 */
data class TrashRow(
    val id: String,
    val downloadId: String,
    val fileName: String,
    val mimeType: String,
    val mediaType: String,
    val fileSize: Long,
    val deletedAt: Long,
    val expiresAt: Long,
    val recoverable: Boolean,
)
