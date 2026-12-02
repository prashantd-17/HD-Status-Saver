# HD Status Saver — R8 rules for the release build.
#
# The app is a Capacitor shell around a first-party Kotlin plugin, so the reflective
# surfaces are: the bridge itself, @CapacitorPlugin classes and their @PluginMethod
# entry points, the WebView JS interface, and the two bundled ML Kit models. Everything
# else (the Angular bundle) is minified already and is not touched by R8.

# Crash reports stay readable: the on-device crash log and any Play Console stack trace
# must map back to real source lines.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Capacitor bridge and every plugin reachable through reflection.
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keep class * extends com.getcapacitor.Plugin { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
}

# The app's own plugin package (registered by class name in MainActivity).
-keep class app.hdstatussaver.** { *; }

# WebView bridges (JS interfaces are looked up by name at runtime).
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class * extends android.webkit.WebViewClient { *; }
-keepclassmembers class * extends android.webkit.WebChromeClient { *; }

# ML Kit text recognition — bundled models are loaded through reflection.
-keep class com.google.mlkit.** { *; }
-keep class com.google.android.gms.internal.mlkit_** { *; }
-dontwarn com.google.mlkit.**

# Advertising SDK: linked but never initialised while AdsConfig.ENABLED is false. Its
# automatic init provider is stripped in the manifest, so no ad code runs at startup.
-keep class com.google.android.gms.ads.** { *; }
-keep class com.google.android.ump.** { *; }
-dontwarn com.google.android.gms.**

# AndroidX biometric prompt.
-keep class androidx.biometric.** { *; }

# Standard safety nets for serialised/enumerated types.
-keepclassmembers enum * {
    public static **[] values();
    public static ** valueOf(java.lang.String);
}
-keepclassmembers class * implements android.os.Parcelable {
    public static final ** CREATOR;
}
