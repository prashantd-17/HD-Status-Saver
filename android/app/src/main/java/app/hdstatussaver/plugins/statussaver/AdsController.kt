package app.hdstatussaver.plugins.statussaver

import android.app.Activity
import android.content.Context
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup
import android.widget.FrameLayout
import com.google.android.gms.ads.AdRequest
import com.google.android.gms.ads.AdSize
import com.google.android.gms.ads.AdView
import com.google.android.gms.ads.MobileAds
import com.google.android.ump.ConsentInformation
import com.google.android.ump.UserMessagingPlatform

/**
 * Advertising — compiled in, switched off.
 *
 * `AdsConfig.ENABLED` is the single source of truth. While it is false this class never
 * touches the SDK: no initialisation, no request, no consent dialog, no placeholder view.
 * Only a small banner is implemented; there is no interstitial, rewarded, app-open or
 * native code path anywhere in this app.
 *
 * To enable in a future release: set ENABLED = true, fill APP_ID and the four unit ids,
 * rebuild and ship. There is no remote configuration and no web advertising.
 */
object AdsConfig {
    const val ENABLED = false
    const val ANDROID_ENABLED = false
    const val APP_ID = ""
    val BANNER_UNITS = mapOf(
        "home" to "",
        "statuses" to "",
        "library" to "",
        "tools" to "",
    )
    const val BANNER_HEIGHT_DP = 50

    fun configured(): Boolean = ENABLED && ANDROID_ENABLED && APP_ID.isNotBlank() &&
        BANNER_UNITS.values.all { it.isNotBlank() }
}

class AdsController(private val activity: Activity) {

    private var initialised = false
    private var consentObtained = false
    private var banner: AdView? = null
    private var container: FrameLayout? = null

    fun state(): Map<String, Any> = mapOf(
        "enabled" to AdsConfig.ENABLED,
        "configured" to AdsConfig.configured(),
        "initialised" to initialised,
        "consentRequired" to AdsConfig.configured(),
        "consentObtained" to consentObtained,
    )

    fun requestConsent(onDone: (required: Boolean, obtained: Boolean, supported: Boolean) -> Unit) {
        if (!AdsConfig.configured()) {
            onDone(false, false, false)
            return
        }
        // UMP 3.x takes only the listener here; the request parameters belong to
        // ConsentInformation.requestConsentInfoUpdate(). Irrelevant while ads are disabled
        // (this method is unreachable: AdsConfig.configured() is false), but it must compile.
        UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity) { formError ->
            val info: ConsentInformation = UserMessagingPlatform.getConsentInformation(activity)
            val obtained = formError == null && info.canRequestAds()
            consentObtained = obtained
            onDone(true, obtained, true)
        }
    }

    fun initialize(onDone: (Boolean) -> Unit) {
        if (!AdsConfig.configured()) {
            onDone(false)
            return
        }
        if (initialised) {
            onDone(true)
            return
        }
        MobileAds.initialize(activity) {
            initialised = true
            onDone(true)
        }
    }

    /** @return true when a banner is actually attached. */
    fun showBanner(placement: String, unitId: String): Boolean {
        if (!AdsConfig.configured() || !initialised) return false
        if (unitId.isBlank() || !AdsConfig.BANNER_UNITS.containsKey(placement)) return false
        hideBanner()
        val metrics = activity.resources.displayMetrics
        // AdSize takes dp; the wrapper is sized in pixels so both agree. `gravity` lives on
        // FrameLayout.LayoutParams, not on FrameLayout itself.
        val widthDp = (metrics.widthPixels / metrics.density).toInt()
        val adView = AdView(activity).apply {
            adUnitId = unitId
            setAdSize(AdSize(AdsConfig.BANNER_HEIGHT_DP, widthDp))
            loadAd(AdRequest.Builder().build())
        }
        val heightPx = TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            AdsConfig.BANNER_HEIGHT_DP.toFloat(),
            metrics,
        ).toInt()
        val wrapper = FrameLayout(activity).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                heightPx,
            ).apply { gravity = Gravity.BOTTOM }
            addView(adView)
        }
        val root = activity.findViewById<ViewGroup>(android.R.id.content) ?: return false
        root.addView(wrapper)
        banner = adView
        container = wrapper
        return true
    }

    fun hideBanner() {
        container?.let { wrapper ->
            (wrapper.parent as? ViewGroup)?.removeView(wrapper)
            banner?.destroy()
        }
        container = null
        banner = null
    }

    fun context(): Context = activity
}
