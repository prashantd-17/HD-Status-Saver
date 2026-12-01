package app.hdstatussaver.plugins.statussaver

import android.content.ContentResolver
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.util.Log

/**
 * Persistent Storage Access Framework grants.
 *
 * A tree URI is persisted with `takePersistableUriPermission(…, READ)` only — the app
 * never asks for write access to WhatsApp's folder, because saving goes through
 * MediaStore instead. Grants survive process death but the user (or the system) can
 * revoke them at any time, so every read path re-validates before use.
 */
class FolderGrants(private val resolver: ContentResolver) {

    /** All persisted read grants, newest first is not guaranteed — callers compare URIs. */
    fun persistedReadUris(): List<Uri> =
        resolver.persistedUriPermissions
            .asSequence()
            .filter { it.isReadPermission }
            .map { it.uri }
            .toList()

    fun hasPersistedRead(uri: Uri): Boolean = persistedReadUris().any { it.toString() == uri.toString() }

    /** Persists read access; returns false when the provider refuses (non-tree documents). */
    fun persistRead(uri: Uri): Boolean = try {
        resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        true
    } catch (error: SecurityException) {
        Log.w(TAG, "Could not persist read access for $uri: ${error.message}")
        false
    }

    fun release(uri: Uri) {
        try {
            resolver.releasePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (error: SecurityException) {
            Log.w(TAG, "Grant already gone for $uri: ${error.message}")
        }
    }

    /**
     * True when a persisted grant is either the URI itself or one of its ancestors —
     * e.g. the user picked `WhatsApp/Media`, which legitimately covers `.Statuses`.
     */
    fun covers(candidate: Uri): Boolean {
        if (!DocumentsContract.isTreeUri(candidate)) return hasPersistedRead(candidate)
        val candidateDocId = runCatching { DocumentsContract.getTreeDocumentId(candidate) }.getOrNull()
            ?: return hasPersistedRead(candidate)
        return persistedReadUris().any { grant ->
            if (grant.toString() == candidate.toString()) return true
            if (!DocumentsContract.isTreeUri(grant)) return false
            val grantDocId = runCatching { DocumentsContract.getTreeDocumentId(grant) }.getOrNull() ?: return false
            grantDocId == candidateDocId ||
                candidateDocId.startsWith("$grantDocId/") ||
                candidateDocId.startsWith("$grantDocId:")
        }
    }

    /** A cheap read test: can the tree root's children actually be listed? */
    fun canEnumerate(treeUri: Uri): Boolean = try {
        TreeEnumerator(resolver).listChildren(treeUri, mainThread = false).isNotEmpty()
    } catch (failure: PluginFailure) {
        false
    } catch (error: Exception) {
        Log.w(TAG, "Enumeration failed for $treeUri: ${error.message}")
        false
    }

    private companion object {
        const val TAG = "HdsFolderGrants"
    }
}
