package app.hdstatussaver.plugins.statussaver

import android.app.Activity
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup
import android.widget.FrameLayout
import com.google.android.gms.ads.AdRequest
import com.google.android.gms.ads.AdSize
import com.google.android.gms.ads.AdView
import com.google.android.gms.ads.MobileAds
import com.google.android.ump.ConsentInformation
import com.google.android.ump.ConsentRequestParameters
import com.google.android.ump.UserMessagingPlatform

/**
 * Advertising — compiled in, switched off.
 *
 * `AdsConfig.ENABLED` is the single source of truth. While it is false this class never
 * touches the SDK: no initialisation, no consent dialog, no request, no banner view, no
 * placeholder. Only a small banner exists; there is no interstitial, rewarded, app-open or
 * native code path anywhere in this app.
 *
 * ## Why it has to be exact
 *
 * The SDK's own `MobileAdsInitProvider` is stripped from the merged manifest
 * (AndroidManifest.xml) so nothing initialises before [AdsConfig.configured] can be
 * checked — see docs/SECURITY-AUDIT.md SEC-12. Everything below is therefore reachable
 * only through an explicit call from the plugin, and every one of those calls is guarded.
 *
 * ## Correct UMP sequence (3.x)
 *
 * `loadAndShowConsentFormIfRequired(activity, listener)` takes **only** a listener. The
 * request parameters belong to `ConsentInformation.requestConsentInfoUpdate(activity,
 * params, onSuccess, onFailure)`, which must run first, and `canRequestAds()` is consulted
 * before anything may initialise advertising.
 *
 * To enable in a future release: set ENABLED/ANDROID_ENABLED true, fill APP_ID and the four
 * unit ids, remove the provider strip in the manifest, rebuild, and verify on a device.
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

    /** Minimum banner height in dp; the adaptive size can be taller than this. */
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

    /**
     * UMP 3.x: request the consent info first, then show the form if the SDK says one is
     * required. Both callbacks are handled; a failed update means advertising stays off.
     */
    fun requestConsent(onDone: (required: Boolean, obtained: Boolean, supported: Boolean) -> Unit) {
        if (!AdsConfig.configured()) {
            onDone(false, false, false)
            return
        }
        val params = ConsentRequestParameters.Builder()
            .setTagForUnderAgeOfConsent(false)
            .build()
        val information = UserMessagingPlatform.getConsentInformation(activity)
        information.requestConsentInfoUpdate(
            activity,
            params,
            {
                UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity) { formError ->
                    val refreshed = UserMessagingPlatform.getConsentInformation(activity)
                    val obtained = formError == null && refreshed.canRequestAds()
                    consentObtained = obtained
                    onDone(true, obtained, true)
                }
            },
            {
                // Consent information could not be fetched: no advertising, ever.
                consentObtained = false
                onDone(true, false, true)
            },
        )
    }

    /** Advertising initialization is gated on `canRequestAds()`, not on our own flag alone. */
    fun initialize(onDone: (Boolean) -> Unit) {
        if (!AdsConfig.configured()) {
            onDone(false)
            return
        }
        if (initialised) {
            onDone(true)
            return
        }
        val information = UserMessagingPlatform.getConsentInformation(activity)
        if (!information.canRequestAds() || !consentObtained) {
            onDone(false)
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
        val widthDp = (metrics.widthPixels / metrics.density).toInt()
        // Anchored adaptive is the supported sizing API; it needs at least 320dp of width
        // and falls back to the fixed 320x50 banner on narrower screens.
        val adSize = if (widthDp >= 320) {
            AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(activity, widthDp)
        } else {
            AdSize.BANNER
        }

        val adView = AdView(activity).apply {
            adUnitId = unitId
            setAdSize(adSize)
            loadAd(AdRequest.Builder().build())
        }

        // The wrapper is sized in pixels, never below the configured minimum height, and is
        // pinned to the bottom through its own LayoutParams (FrameLayout has no `gravity`).
        val minimumHeightPx = TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            AdsConfig.BANNER_HEIGHT_DP.toFloat(),
            metrics,
        ).toInt()
        val heightPx = maxOf(adSize.getHeightInPixels(activity), minimumHeightPx)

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
        }
        banner?.destroy()
        banner = null
        container = null
    }
}
