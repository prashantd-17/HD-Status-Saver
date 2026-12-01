package app.hdstatussaver.plugins.statussaver

import android.content.ContentResolver
import android.net.Uri
import android.provider.DocumentsContract
import android.webkit.MimeTypeMap

/**
 * Lists the direct children of a SAF tree, one level only.
 *
 * Scoped to the folder the user authorised: no recursive walk, no other providers, no
 * neighbouring directories. Unreadable rows are skipped instead of failing the scan.
 */
class TreeEnumerator(private val resolver: ContentResolver) {

    data class DocumentRef(
        val uri: Uri,
        val documentId: String,
        val displayName: String,
        val mimeType: String?,
        val size: Long,
        val lastModified: Long,
        val isDirectory: Boolean,
    )

    /**
     * @param mainThread true when a UI-thread caller is acceptable (pickers); background
     *        scans pass false and therefore never touch the main thread.
     */
    fun listChildren(treeUri: Uri, parentDocumentId: String? = null, mainThread: Boolean = false): List<DocumentRef> {
        requireTreeUri(treeUri)
        val parentId = parentDocumentId ?: runCatching { DocumentsContract.getTreeDocumentId(treeUri) }
            .getOrElse { throw PluginFailure(ErrorCode.FOLDER_UNREADABLE, "Not a tree URI: $treeUri") }

        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentId)
        val projection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE,
            DocumentsContract.Document.COLUMN_LAST_MODIFIED,
        )

        val documents = ArrayList<DocumentRef>()
        val cursor = try {
            resolver.query(childrenUri, projection, null, null, null)
        } catch (error: SecurityException) {
            throw PluginFailure(ErrorCode.FOLDER_PERMISSION_LOST, error.message)
        } catch (error: Exception) {
            throw PluginFailure(ErrorCode.FOLDER_UNREADABLE, error.message)
        } ?: throw PluginFailure(ErrorCode.FOLDER_UNREADABLE, "No cursor for $childrenUri")

        cursor.use {
            val idIndex = it.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
            val nameIndex = it.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
            val mimeIndex = it.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
            val sizeIndex = it.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE)
            val modifiedIndex = it.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)
            if (idIndex < 0 || nameIndex < 0 || mimeIndex < 0) {
                throw PluginFailure(ErrorCode.FOLDER_UNREADABLE, "Provider returned an unexpected projection")
            }
            while (it.moveToNext()) {
                val documentId = it.getString(idIndex) ?: continue
                val name = it.getString(nameIndex) ?: continue
                val mime = it.getString(mimeIndex)
                val isDirectory = mime == DocumentsContract.Document.MIME_TYPE_DIR
                documents.add(
                    DocumentRef(
                        uri = DocumentsContract.buildDocumentUriUsingTree(treeUri, documentId),
                        documentId = documentId,
                        displayName = name,
                        mimeType = if (isDirectory) null else mime ?: guessMimeType(name),
                        size = if (sizeIndex >= 0 && !it.isNull(sizeIndex)) it.getLong(sizeIndex) else 0L,
                        lastModified = if (modifiedIndex >= 0 && !it.isNull(modifiedIndex)) it.getLong(modifiedIndex) else 0L,
                        isDirectory = isDirectory,
                    ),
                )
            }
        }
        return documents.sortedWith(compareByDescending<DocumentRef> { it.lastModified }.thenBy { it.displayName })
    }

    private fun requireTreeUri(uri: Uri) {
        if (!DocumentsContract.isTreeUri(uri)) {
            throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Expected a document tree URI")
        }
    }

    private fun guessMimeType(fileName: String): String? {
        val extension = MediaClassifier.extensionOf(fileName)
        if (extension.isEmpty()) return null
        return MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension)
    }
}
