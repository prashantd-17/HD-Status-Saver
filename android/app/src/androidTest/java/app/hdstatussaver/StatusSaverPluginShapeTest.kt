package app.hdstatussaver

import app.hdstatussaver.plugins.statussaver.StatusSaverPlugin
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.PluginMethod
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Guard rail for the JS bridge contract: renaming a @PluginMethod silently breaks the
 * Angular layer, so the names that layer depends on are asserted here.
 */
class StatusSaverPluginShapeTest {

    private val expected = setOf(
        "getEngineInfo",
        "probeStatusFolders",
        "openWhatsApp",
        "getSelectedFolder",
        "requestStatusFolderAccess",
        "verifyFolderAccess",
        "revokeFolderAccess",
        "selectMediaFiles",
        "listImports",
        "removeImport",
        "scanStatuses",
        "refreshStatuses",
        "getMediaFileInformation",
        "getMediaThumbnail",
        "clearThumbnailCache",
        "downloadStatus",
        "downloadMultipleStatuses",
        "getDownloadProgress",
        "listDownloads",
        "verifyDownloads",
        "deleteDownload",
        "shareMedia",
        "shareMultipleMedia",
        "openInPlayer",
        "getAvailableStorage",
        "toggleFavorite",
        "listFavorites",
        "beginCreationExport",
        "appendCreationExport",
        "finishCreationExport",
        "abortCreationExport",
        "getVideoInfo",
        "trimVideo",
        "compressVideo",
        "muteVideo",
        "captureVideoFrame",
        "recognizeText",
    )

    @Test
    fun pluginNameIsStable() {
        val annotation = StatusSaverPlugin::class.java.getAnnotation(CapacitorPlugin::class.java)
        assertEquals("StatusSaver", annotation?.name)
    }

    @Test
    fun everyBridgeMethodExists() {
        val declared = StatusSaverPlugin::class.java.declaredMethods
            .filter { it.isAnnotationPresent(PluginMethod::class.java) }
            .map { it.name }
            .toSet()
        assertTrue("missing bridge methods: ${expected - declared}", declared.containsAll(expected))
    }
}
