package app.hdstatussaver.plugins.statussaver

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/**
 * Download and export notifications.
 *
 * Two channels, no file names in the visible text (a lock screen is not the place for
 * someone else's file names), and nothing is posted unless the Android 13+ runtime
 * permission is granted *and* the user left notifications on.
 */
object AppNotifications {
    const val CHANNEL_DOWNLOADS = "downloads"
    const val CHANNEL_EXPORTS = "exports"

    private var enabled = true

    fun setEnabled(value: Boolean) {
        enabled = value
    }

    fun isEnabled(): Boolean = enabled

    fun supported(): Boolean = true

    fun permissionRequired(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU

    fun granted(context: Context): Boolean =
        if (!permissionRequired()) true
        else ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_DOWNLOADS, "Downloads", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Finished and failed downloads"
                setShowBadge(false)
            },
        )
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_EXPORTS, "Exports", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Finished exports from the creator"
                setShowBadge(false)
            },
        )
    }

    /** @param title user-facing summary; never contains a file name. */
    fun post(context: Context, channel: String, title: String, body: String, id: Int) {
        if (!enabled || !granted(context)) return
        ensureChannels(context)
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        val open = context.packageManager.getLaunchIntentForPackage(context.packageName)
        val pending = open?.let {
            PendingIntent.getActivity(
                context,
                id,
                it.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
        }
        val notification = NotificationCompat.Builder(context, channel)
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(pending)
            .build()
        runCatching { manager.notify(id, notification) }
    }
}
