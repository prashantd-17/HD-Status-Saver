package app.hdstatussaver.plugins.statussaver

import android.content.ContentResolver
import android.net.Uri
import android.util.Log

/**
 * The status detection engine.
 *
 * Scope rules, deliberately conservative:
 *  - only the authorised tree is read, one level deep (plus a `.Statuses` child when the
 *    user picked a parent such as `…/Media`),
 *  - only formats the preview can render are reported,
 *  - unreadable rows are counted and skipped, never guessed at,
 *  - no WhatsApp database, message, contact or credential is touched.
 */
class StatusScanner(
    private val resolver: ContentResolver,
    private val enumerator: TreeEnumerator,
) {

    data class ScanResult(
        val folderUri: String,
        val media: List<StatusMedia>,
        val skippedFiles: Int,
        val unreadableFiles: Int,
        val scannedFolderLabel: String?,
    )

    fun scan(treeUri: Uri): ScanResult {
        val rootDocs = enumerator.listChildren(treeUri)
        val folders = resolveMediaFolders(treeUri, rootDocs)

        var skipped = 0
        var unreadable = 0
        val byUri = LinkedHashMap<String, StatusMedia>()

        for (folder in folders) {
            for (document in folder.documents) {
                if (document.isDirectory) continue
                val mediaType = MediaClassifier.mediaTypeOf(document.displayName, document.mimeType)
                if (mediaType == null) {
                    skipped++
                    continue
                }
                if (!isReadable(document.uri)) {
                    unreadable++
                    continue
                }
                val uri = document.uri.toString()
                if (byUri.containsKey(uri)) continue
                byUri[uri] = StatusMedia(
                    id = MediaIds.forUri(uri),
                    fileName = document.displayName,
                    mimeType = MediaClassifier.mimeTypeOf(document.displayName, document.mimeType),
                    mediaType = mediaType.value,
                    sourceUri = uri,
                    fileSize = document.size,
                    lastModified = document.lastModified,
                    sourceApplication = sourceApplicationFor(uri),
                    previewUri = uri,
                    thumbnailUri = null,
                    origin = "status",
                )
            }
        }

        val media = byUri.values.sortedWith(
            compareByDescending<StatusMedia> { it.lastModified }.thenByDescending { it.fileName },
        )
        return ScanResult(
            folderUri = treeUri.toString(),
            media = media,
            skippedFiles = skipped,
            unreadableFiles = unreadable,
            scannedFolderLabel = folders.firstOrNull()?.label,
        )
    }

    /**
     * The tree root itself when it holds media; otherwise recognised `.Statuses`
     * sub-folders. Returns an empty list when nothing usable is present.
     */
    private fun resolveMediaFolders(
        treeUri: Uri,
        rootDocs: List<TreeEnumerator.DocumentRef>,
    ): List<Folder> {
        val rootHasMedia = rootDocs.any { !it.isDirectory && MediaClassifier.isSupported(it.displayName, it.mimeType) }
        if (rootHasMedia) return listOf(Folder(label = null, documents = rootDocs))

        val nested = rootDocs
            .filter { it.isDirectory && isStatusFolderName(it.displayName) }
            .take(MAX_NESTED_FOLDERS)
            .mapNotNull { directory ->
                try {
                    Folder(label = directory.displayName, documents = enumerator.listChildren(treeUri, directory.documentId))
                } catch (error: Exception) {
                    Log.w(TAG, "Skipping unreadable sub-folder ${directory.displayName}: ${error.message}")
                    null
                }
            }
        if (nested.isNotEmpty()) return nested
        return listOf(Folder(label = null, documents = rootDocs))
    }

    private fun isStatusFolderName(name: String): Boolean =
        name.trim().equals(STATUS_FOLDER_NAME, ignoreCase = true)

    /** A cheap accessibility check: the row exists and can be opened, not just listed. */
    private fun isReadable(uri: Uri): Boolean = try {
        resolver.openInputStream(uri)?.use { true } ?: false
    } catch (error: Exception) {
        Log.w(TAG, "Unreadable document $uri: ${error.message}")
        false
    }

    /**
     * Where a file came from, inferred from its own URI only — no app data is inspected.
     */
    fun sourceApplicationFor(uri: String): String {
        val lowered = uri.lowercase()
        return when {
            lowered.contains("com.whatsapp.w4b") || lowered.contains("whatsapp%20business") -> "business"
            lowered.contains("com.whatsapp") || lowered.contains("whatsapp") -> "whatsapp"
            else -> "unknown"
        }
    }

    private data class Folder(val label: String?, val documents: List<TreeEnumerator.DocumentRef>)

    private companion object {
        const val TAG = "HdsStatusScanner"
        const val STATUS_FOLDER_NAME = ".Statuses"
        const val MAX_NESTED_FOLDERS = 2
    }
}
