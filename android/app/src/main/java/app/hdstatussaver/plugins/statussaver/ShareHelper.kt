package app.hdstatussaver.plugins.statussaver

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Log

/**
 * Android Sharesheet, with temporary read grants.
 *
 * WhatsApp is never hard-coded: every app that can receive the MIME type gets offered.
 * The chooser is launched with `FLAG_GRANT_READ_URI_PERMISSION` and each resolvable
 * target also receives an explicit `grantUriPermission`, which is what makes previews
 * work in receiving apps on stricter OEM builds.
 */
class ShareHelper(private val context: Context) {

    fun share(uris: List<Uri>, mimeTypes: List<String>) {
        if (uris.isEmpty()) throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Nothing to share")

        val mimeType = commonMimeType(mimeTypes)
        val send = if (uris.size == 1) {
            Intent(Intent.ACTION_SEND).apply {
                type = mimeType
                putExtra(Intent.EXTRA_STREAM, uris.first())
            }
        } else {
            Intent(Intent.ACTION_SEND_MULTIPLE).apply {
                type = mimeType
                putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(uris))
            }
        }
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)

        val targets = context.packageManager.queryIntentActivities(send, 0)
        if (targets.isEmpty()) throw PluginFailure(ErrorCode.NO_SHARE_TARGET, "No app can receive this media")
        for (target in targets) {
            val packageName = target.activityInfo?.packageName ?: continue
            for (uri in uris) {
                try {
                    context.grantUriPermission(packageName, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                } catch (error: SecurityException) {
                    Log.w(TAG, "Could not grant a share URI to $packageName: ${error.message}")
                }
            }
        }

        val chooser = Intent.createChooser(send, null).apply {
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(chooser)
    }

    /** Hands a video to the device's own player — the fallback when in-app playback fails. */
    fun openInPlayer(uri: Uri, mimeType: String) {
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, mimeType)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        if (intent.resolveActivity(context.packageManager) == null) {
            throw PluginFailure(ErrorCode.PLAYER_UNAVAILABLE, "No video player installed")
        }
        context.startActivity(intent)
    }

    private fun commonMimeType(mimeTypes: List<String>): String {
        val distinct = mimeTypes.filter { it.isNotBlank() }.distinct()
        if (distinct.size == 1) return distinct.first()
        if (distinct.isEmpty()) return "*/*"
        if (distinct.all { it.startsWith("image/") }) return "image/*"
        if (distinct.all { it.startsWith("video/") }) return "video/*"
        return "*/*"
    }

    private companion object {
        const val TAG = "HdsShare"
    }
}
