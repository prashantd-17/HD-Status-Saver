package app.hdstatussaver.plugins.statussaver

import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract
import app.hdstatussaver.plugins.statussaver.db.StatusSaverDb
import java.io.File

/**
 * Authorises every URI that JavaScript hands to the native layer.
 *
 * The WebView is our own bundle, but it is still untrusted input: a compromised page, a
 * future feature bug or a supply-chain problem in the web layer must not be able to make the
 * native side read, share or decode files the user never chose. Before this guard existed,
 * `shareMedia`, `getMediaFileInformation`, `getMediaThumbnail`, `openInPlayer`, the video
 * studio and OCR all accepted any string and passed it straight to `ContentResolver`.
 *
 * An URI is accepted only when it is one of:
 *
 *  1. a document inside a Storage Access Framework tree the user granted (persisted read),
 *  2. a `content://` URI this app itself wrote (MediaStore / legacy export, recorded in the
 *     `downloads` table),
 *  3. an imported document the user picked and we recorded in the `imports` table,
 *  4. a `content://` URI from this app's own FileProvider (`cache`/`files` only), or
 *  5. a `file://` path inside this app's private `filesDir`/`cacheDir`.
 *
 * Everything else — another app's provider, `/sdcard/DCIM`, `content://media` rows we did not
 * create, a `file://` path outside the sandbox — is rejected with a stable error code. Note
 * that the OS permission check still applies; this guard removes the *extra* reach the app
 * has because the user once granted it a folder.
 */
class MediaUriGuard(
    private val context: Context,
    private val grants: FolderGrants,
    private val db: StatusSaverDb,
) {

    fun require(raw: String, what: String): Uri {
        val uri = runCatching { Uri.parse(raw.trim()) }.getOrNull()
            ?: throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Unparseable $what")
        when (uri.scheme?.lowercase()) {
            "content" -> {
                if (isInGrantedTree(uri) || isOwnProvider(uri) || isRecordedByApp(uri)) return uri
                throw PluginFailure(
                    ErrorCode.INVALID_ARGUMENT,
                    "$what is outside the folders this app is allowed to read",
                )
            }
            "file" -> {
                val path = uri.path ?: throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Empty $what")
                if (isInsideAppStorage(path)) return uri
                throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "$what points outside app storage")
            }
            else -> throw PluginFailure(
                ErrorCode.INVALID_ARGUMENT,
                "$what must be a content:// or app-private file:// URI",
            )
        }
    }

    /** Tree grants cover both the tree itself and every document below it. */
    private fun isInGrantedTree(uri: Uri): Boolean {
        if (grants.covers(uri)) return true
        val documentId = runCatching { DocumentsContract.getDocumentId(uri) }.getOrNull() ?: return false
        return grants.persistedReadUris().any { grant ->
            val treeId = runCatching { DocumentsContract.getTreeDocumentId(grant) }.getOrNull()
            treeId != null &&
                (documentId == treeId ||
                    documentId.startsWith("$treeId/") ||
                    documentId.startsWith("$treeId:"))
        }
    }

    private fun isOwnProvider(uri: Uri): Boolean =
        uri.authority?.equals("${context.packageName}.fileprovider", ignoreCase = true) == true

    /** MediaStore/legacy files we wrote, and documents the user imported through the app. */
    private fun isRecordedByApp(uri: Uri): Boolean {
        val raw = uri.toString()
        return runCatching { db.hasSavedUri(raw) || db.hasImportUri(raw) }.getOrDefault(false)
    }

    private fun isInsideAppStorage(path: String): Boolean {
        val candidate = runCatching { File(path).canonicalFile }.getOrNull() ?: return false
        val roots = listOf(context.filesDir, context.cacheDir, context.noBackupFilesDir)
        return roots.any { root ->
            val canonicalRoot = runCatching { root.canonicalFile }.getOrNull() ?: return@any false
            val prefix = canonicalRoot.path + File.separator
            candidate.path.startsWith(prefix) &&
                // Defeat a symlink that escapes the sandbox after canonicalisation.
                candidate.canonicalPath.startsWith(prefix)
        }
    }
}
