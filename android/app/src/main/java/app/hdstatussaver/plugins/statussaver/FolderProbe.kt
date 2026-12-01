package app.hdstatussaver.plugins.statussaver

import android.content.ContentResolver
import android.content.Context
import android.net.Uri
import android.os.Environment
import android.provider.DocumentsContract
import android.util.Log

/**
 * Where status media can live, and whether the app can reach it *right now*.
 *
 * This is a report, not a promise. A folder is only marked readable when a persisted
 * grant covers it and enumerating it actually returns rows; everything else is
 * `unknown`, because an app without a grant genuinely cannot see the folder. The web
 * layer uses this to explain the situation instead of pretending a scan succeeded.
 */
class FolderProbe(
    private val context: Context,
    private val resolver: ContentResolver,
    private val grants: FolderGrants,
) {

    data class Candidate(
        val key: String,
        val sourceApplication: String,
        val treeUri: String,
        val initialDocumentUri: String,
        val coveredByGrant: Boolean,
        val readable: Boolean,
        val childCount: Int?,
    )

    data class Volume(
        val key: String,
        val path: String,
        val removable: Boolean,
        val available: Boolean,
    )

    fun probe(): List<Candidate> {
        val candidates = ArrayList<Candidate>()
        for (volume in volumes()) {
            val root = volume.path.substringAfter("/storage/", "")
            if (root.isEmpty()) continue
            for (app in APP_FOLDERS) {
                val documentId = "$root:${app.path}"
                val tree = runCatching {
                    DocumentsContract.buildTreeDocumentUri(EXTERNAL_STORAGE_AUTHORITY, documentId)
                }.getOrNull() ?: continue
                val initial = runCatching {
                    DocumentsContract.buildDocumentUri(EXTERNAL_STORAGE_AUTHORITY, documentId)
                }.getOrNull() ?: continue
                val covered = grants.covers(tree)
                val readable = covered && grants.canEnumerate(tree)
                candidates.add(
                    Candidate(
                        key = "${volume.key}-${app.key}",
                        sourceApplication = app.sourceApplication,
                        treeUri = tree.toString(),
                        initialDocumentUri = initial.toString(),
                        coveredByGrant = covered,
                        readable = readable,
                        childCount = null,
                    ),
                )
            }
        }
        return candidates
    }

    /** Storage roots the device reports. Used only to build candidate URIs. */
    fun volumes(): List<Volume> {
        val volumes = ArrayList<Volume>()
        val primary = Environment.getExternalStorageDirectory()
        volumes.add(
            Volume(
                key = "primary",
                path = primary.absolutePath,
                removable = Environment.isExternalStorageRemovable(primary),
                available = Environment.getExternalStorageState(primary) == Environment.MEDIA_MOUNTED,
            ),
        )
        context.getExternalFilesDirs(null).filterNotNull().forEachIndexed { index, dir ->
            val absolute = dir.absolutePath
            val storagePath = absolute.substringBefore("/Android/data")
            if (storagePath.isBlank() || storagePath == primary.absolutePath) return@forEachIndexed
            volumes.add(
                Volume(
                    key = "volume-$index",
                    path = storagePath,
                    removable = Environment.isExternalStorageRemovable(dir),
                    available = Environment.getExternalStorageState(dir) == Environment.MEDIA_MOUNTED,
                ),
            )
        }
        return volumes
    }

    private data class AppFolder(
        val key: String,
        val sourceApplication: String,
        val path: String,
    )

    private companion object {
        const val TAG = "HdsFolderProbe"
        const val EXTERNAL_STORAGE_AUTHORITY = "com.android.externalstorage.documents"

        /** Conventional WhatsApp Messenger / Business media locations (never assumed to exist). */
        val APP_FOLDERS = listOf(
            AppFolder("whatsapp", "whatsapp", "Android/media/com.whatsapp/WhatsApp/Media/.Statuses"),
            AppFolder("business", "business", "Android/media/com.whatsapp.w4b/WhatsApp Business/Media/.Statuses"),
            // Legacy (pre-scoped-storage) locations; still present on some devices.
            AppFolder("whatsapp-legacy", "whatsapp", "WhatsApp/Media/.Statuses"),
            AppFolder("business-legacy", "business", "WhatsApp Business/Media/.Statuses"),
        )
    }

    fun logVolumes() {
        // Volume names and paths are user data: log the count only, never the path.
        Log.d(TAG, "${volumes().size} storage volume(s) probed")
    }

    fun coverageFor(uri: Uri): Boolean = grants.covers(uri)
}
