package app.hdstatussaver.plugins.statussaver

import android.app.Activity
import android.os.Build
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity

/**
 * Optional app lock.
 *
 * Uses Android's own BiometricPrompt with the device-credential fallback — the app never
 * sees or stores a password, and it cannot fall back to a weaker check of its own. If the
 * device has no enrolled screen lock the feature reports itself unavailable and the setting
 * is not offered.
 */
object BiometricGate {
    private const val AUTHENTICATORS =
        BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL

    fun availability(activity: Activity): Pair<Boolean, String?> {
        if (activity !is FragmentActivity) return false to "unsupported"
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            // Device-credential authentication needs API 30; below that only biometrics work.
            val manager = BiometricManager.from(activity)
            return when (manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK)) {
                BiometricManager.BIOMETRIC_SUCCESS -> true to null
                BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> false to "no-enrollment"
                else -> false to "unavailable"
            }
        }
        return when (BiometricManager.from(activity).canAuthenticate(AUTHENTICATORS)) {
            BiometricManager.BIOMETRIC_SUCCESS -> true to null
            BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> false to "no-enrollment"
            else -> false to "unavailable"
        }
    }

    fun authenticate(activity: Activity, title: String, cancel: String, onDone: (Boolean) -> Unit): Boolean {
        if (activity !is FragmentActivity) {
            onDone(false)
            return false
        }
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle(title)
            .setNegativeButtonText(cancel)
            .setAllowedAuthenticators(AUTHENTICATORS)
            .build()
        val prompt = BiometricPrompt(
            activity,
            ContextCompat.getMainExecutor(activity),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    onDone(true)
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    onDone(false)
                }
            },
        )
        activity.runOnUiThread { prompt.authenticate(info) }
        return true
    }
}
