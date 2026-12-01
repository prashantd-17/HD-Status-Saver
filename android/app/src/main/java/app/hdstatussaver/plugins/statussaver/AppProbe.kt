package app.hdstatussaver.plugins.statussaver

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager

/** Detects WhatsApp / WhatsApp Business installations without touching their data. */
class AppProbe(private val context: Context) {

    data class Installed(val whatsapp: Boolean, val business: Boolean)

    fun installed(): Installed = Installed(
        whatsapp = isInstalled(WHATSAPP_PACKAGE),
        business = isInstalled(BUSINESS_PACKAGE),
    )

    /** Opens WhatsApp's launcher screen so the user can view a status first. */
    fun launch(packageName: String = WHATSAPP_PACKAGE): Boolean {
        val intent = context.packageManager.getLaunchIntentForPackage(packageName)
            ?: return false
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try {
            context.startActivity(intent)
            true
        } catch (error: Exception) {
            false
        }
    }

    private fun isInstalled(packageName: String): Boolean = try {
        context.packageManager.getPackageInfo(packageName, 0)
        true
    } catch (error: PackageManager.NameNotFoundException) {
        false
    }

    companion object {
        const val WHATSAPP_PACKAGE = "com.whatsapp"
        const val BUSINESS_PACKAGE = "com.whatsapp.w4b"
    }
}
