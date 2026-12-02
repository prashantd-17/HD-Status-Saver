package app.hdstatussaver.plugins.statussaver.db

/** Metadata for one saved copy. Media bytes always live in device storage, never here. */
data class DownloadRecord(
    val id: String,
    val originalFileName: String,
    val savedFileName: String,
    val savedUri: String,
    val mimeType: String,
    val mediaType: String,
    val fileSize: Long,
    val downloadedAt: Long,
    val sourceApplication: String,
    val contentHash: String? = null,
    /**
     * Phase 3: set only for studio exports, so the Library can group creations.
     * One of edited-photo | created-status | collage | quote-meme | edited-video.
     */
    val creationCategory: String? = null,
    /** Phase 3: which studio tool produced the row (photo-editor, collage, trim, …). */
    val tool: String? = null,
)

data class FavoriteRecord(
    val id: String,
    val mediaId: String,
    val createdAt: Long,
)

/** A file the user picked manually with ACTION_OPEN_DOCUMENT. */
data class ImportRecord(
    val id: String,
    val uri: String,
    val displayName: String,
    val mimeType: String,
    val fileSize: Long,
    val addedAt: Long,
)

/** The single authorised status folder. */
data class StorageSetting(
    val folderUri: String,
    val folderType: String,
    val createdAt: Long,
    val updatedAt: Long,
)
