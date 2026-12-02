package app.hdstatussaver.plugins.statussaver

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import androidx.activity.result.ActivityResult
import app.hdstatussaver.plugins.statussaver.db.CollectionRow
import app.hdstatussaver.plugins.statussaver.db.DownloadRecord
import app.hdstatussaver.plugins.statussaver.db.FavoriteRecord
import app.hdstatussaver.plugins.statussaver.db.ImportRecord
import app.hdstatussaver.plugins.statussaver.db.StatusSaverDb
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.File
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * StatusSaver — the native half of the status engine.
 *
 * Design notes
 * ------------
 * • **Authority is the user's.** Nothing is read until a Storage Access Framework tree is
 *   granted, and only that tree is ever enumerated. No MANAGE_EXTERNAL_STORAGE, no
 *   WhatsApp databases, no message or contact access.
 * • **Codes, not copy.** Every rejection carries a stable [ErrorCode]; the Angular layer
 *   owns the translated text, so all eleven languages stay in one place.
 * • **No base64 media.** Thumbnails are small JPEGs in the app cache, full media stays in
 *   storage and is streamed by the WebView through Capacitor's content/file handlers.
 * • **Nothing is claimed before it is verified.** Downloads resolve only after the written
 *   file has been read back and its size checked.
 */
@CapacitorPlugin(
    name = "StatusSaver",
    permissions = [
        Permission(
            alias = StatusSaverPlugin.LEGACY_STORAGE_ALIAS,
            strings = [Manifest.permission.WRITE_EXTERNAL_STORAGE],
        ),
        Permission(
            alias = StatusSaverPlugin.NOTIFICATIONS_ALIAS,
            strings = [Manifest.permission.POST_NOTIFICATIONS],
        ),
    ],
)
class StatusSaverPlugin : Plugin() {

    private lateinit var db: StatusSaverDb
    private lateinit var grants: FolderGrants
    private lateinit var enumerator: TreeEnumerator
    private lateinit var scanner: StatusScanner
    private lateinit var thumbnails: ThumbnailCache
    private lateinit var downloads: DownloadEngine
    private lateinit var sharing: ShareHelper
    private lateinit var probe: FolderProbe
    private lateinit var apps: AppProbe
    private lateinit var storage: StorageStats
    private lateinit var mediaInfo: MediaInfoReader
    private lateinit var creations: CreationExport
    private lateinit var videos: VideoStudio
    private lateinit var ocr: OcrEngine
    private lateinit var uriGuard: MediaUriGuard
    private lateinit var vault: VaultStore

    /** URIs from an ACTION_SEND / ACTION_SEND_MULTIPLE launch, awaiting the web layer. */
    private val pendingShared = mutableListOf<Uri>()

    private val io = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "hds-status-io").apply { isDaemon = true }
    }
    private val activeProgress = ConcurrentHashMap<String, Int>()

    @Volatile
    private var adsControllerInstance: AdsController? = null

    /** Retained only for the duration of a permission round-trip (main thread only). */
    private var pendingAfterPermission: (() -> Unit)? = null

    override fun load() {
        val resolver = context.contentResolver
        db = StatusSaverDb(context)
        grants = FolderGrants(resolver)
        enumerator = TreeEnumerator(resolver)
        scanner = StatusScanner(resolver, enumerator)
        thumbnails = ThumbnailCache(context, resolver)
        downloads = DownloadEngine(context, db) { id, percent -> publishProgress(id, percent) }
        sharing = ShareHelper(context)
        probe = FolderProbe(context, resolver, grants)
        apps = AppProbe(context)
        storage = StorageStats(context)
        mediaInfo = MediaInfoReader(context)
        creations = CreationExport(context, db, downloads)
        videos = VideoStudio(context)
        ocr = OcrEngine(context)
        uriGuard = MediaUriGuard(context, grants, db)
        vault = VaultStore(context)
        activity?.intent?.let { captureSharedIntent(it) }
        io.execute { runCatching { creations.clearTemporaryFiles() } }
    }

    override fun handleOnDestroy() {
        runCatching { vault.lock() }
        io.shutdownNow()
        super.handleOnDestroy()
    }

    /** The vault re-locks whenever the app leaves the foreground. */
    override fun handleOnStop() {
        runCatching { vault.lock() }
        super.handleOnStop()
    }

    override fun handleOnNewIntent(intent: Intent) {
        super.handleOnNewIntent(intent)
        captureSharedIntent(intent)
    }

    /**
     * Share-sheet intake (ACTION_SEND and ACTION_SEND_MULTIPLE for image and video media).
     *
     * URIs arrive with a temporary read grant for this activity. They are remembered here
     * and handed to the web layer through `getSharedMedia`, which records them as imports
     * (persisting the grant through the normal document flow where Android allows it) and
     * saves them through the verified download pipeline. Non-media shares are ignored.
     */
    private fun captureSharedIntent(intent: Intent?) {
        if (intent == null) return
        val uris = mutableListOf<Uri>()
        when (intent.action) {
            Intent.ACTION_SEND -> {
                @Suppress("DEPRECATION")
                (intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM))?.let { uris.add(it) }
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                @Suppress("DEPRECATION")
                intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.addAll(it) }
            }
            else -> return
        }
        val media = uris.filter { uri ->
            val mime = runCatching { context.contentResolver.getType(uri) }.getOrNull() ?: ""
            mime.startsWith("image/") || mime.startsWith("video/")
        }
        if (media.isEmpty()) return
        synchronized(pendingShared) { pendingShared.addAll(media) }
        notifyListeners("sharedMedia", JSObject().put("count", media.size), true)
    }

    /* ── Engine information ─────────────────────────────────────────────── */

    @PluginMethod
    fun getEngineInfo(call: PluginCall) {
        val installed = apps.installed()
        val result = JSObject()
            .put("androidSdk", Build.VERSION.SDK_INT)
            .put("manufacturer", Build.MANUFACTURER)
            .put("model", Build.MODEL)
            .put("databaseVersion", StatusSaverDb.DATABASE_VERSION)
            .put("whatsappInstalled", installed.whatsapp)
            .put("businessInstalled", installed.business)
            .put("supportedImageExtensions", JSArray(MediaClassifier.IMAGE_EXTENSIONS.toList()))
            .put("supportedVideoExtensions", JSArray(MediaClassifier.VIDEO_EXTENSIONS.toList()))
            .put("downloadFolderImages", DownloadEngine.relativeFolder(MediaType.IMAGE))
            .put("downloadFolderVideos", DownloadEngine.relativeFolder(MediaType.VIDEO))
            .put("legacyStoragePermission", Build.VERSION.SDK_INT < Build.VERSION_CODES.Q)
        call.resolve(result)
    }

    @PluginMethod
    fun probeStatusFolders(call: PluginCall) {
        call.guard {
            val installed = apps.installed()
            val candidates = JSArray()
            for (candidate in probe.probe()) {
                candidates.put(
                    JSObject()
                        .put("key", candidate.key)
                        .put("sourceApplication", candidate.sourceApplication)
                        .put("treeUri", candidate.treeUri)
                        .put("initialDocumentUri", candidate.initialDocumentUri)
                        .put("coveredByGrant", candidate.coveredByGrant)
                        .put("readable", candidate.readable),
                )
            }
            val volumes = JSArray()
            for (volume in probe.volumes()) {
                volumes.put(
                    JSObject()
                        .put("key", volume.key)
                        .put("path", volume.path)
                        .put("removable", volume.removable)
                        .put("available", volume.available),
                )
            }
            call.resolve(
                JSObject()
                    .put("whatsappInstalled", installed.whatsapp)
                    .put("businessInstalled", installed.business)
                    .put("candidates", candidates)
                    .put("volumes", volumes),
            )
        }
    }

    @PluginMethod
    fun openWhatsApp(call: PluginCall) {
        val requested = call.getString("sourceApplication") ?: "whatsapp"
        val target = if (requested == "business") AppProbe.BUSINESS_PACKAGE else AppProbe.WHATSAPP_PACKAGE
        if (!apps.launch(target)) {
            call.rejectWith(PluginFailure(ErrorCode.WHATSAPP_NOT_INSTALLED, "No launch intent for $target"))
            return
        }
        call.resolve(JSObject().put("opened", true))
    }

    /* ── Folder access (Storage Access Framework) ──────────────────────── */

    @PluginMethod
    fun getSelectedFolder(call: PluginCall) {
        call.guard { call.resolve(folderAccessPayload().toJsObject()) }
    }

    @PluginMethod
    fun requestStatusFolderAccess(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
            addFlags(Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
        }
        val initial = call.getString("initialDocumentUri")
            ?: preferredInitialUri(call.getString("preferredFolder") ?: "whatsapp")
        if (!initial.isNullOrBlank()) {
            // Public API since Android 8; pickers that do not support it ignore the extra.
            intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, Uri.parse(initial))
        }
        startActivityForResult(call, intent, "folderAccessResult")
    }

    @ActivityCallback
    private fun folderAccessResult(call: PluginCall, result: ActivityResult) {
        if (result.resultCode != Activity.RESULT_OK) {
            call.rejectWith(PluginFailure(ErrorCode.PICKER_CANCELLED, "Folder picker dismissed"))
            return
        }
        val uri = result.data?.data
        if (uri == null) {
            call.rejectWith(PluginFailure(ErrorCode.PICKER_UNAVAILABLE, "Picker returned no folder"))
            return
        }
        call.guard {
            val persisted = grants.persistRead(uri)
            val readable = grants.canEnumerate(uri)
            if (readable) {
                db.saveStorageSetting(uri.toString(), folderTypeFor(uri.toString()))
            }
            call.resolve(folderAccessPayload(overrideUri = uri, persistedOverride = persisted, readableOverride = readable).toJsObject())
        }
    }

    @PluginMethod
    fun verifyFolderAccess(call: PluginCall) {
        call.guard {
            val setting = db.storageSetting()
                ?: throw PluginFailure(ErrorCode.NO_FOLDER_SELECTED, "No folder selected yet")
            val uri = Uri.parse(setting.folderUri)
            val persisted = grants.hasPersistedRead(uri)
            val readable = persisted && grants.canEnumerate(uri)
            if (!readable) {
                call.rejectWith(
                    PluginFailure(
                        ErrorCode.FOLDER_PERMISSION_LOST,
                        "Grant for ${setting.folderUri} is no longer valid (persisted=$persisted)",
                    ),
                )
                return@guard
            }
            call.resolve(folderAccessPayload(overrideUri = uri, persistedOverride = true, readableOverride = true).toJsObject())
        }
    }

    @PluginMethod
    fun revokeFolderAccess(call: PluginCall) {
        call.guard {
            db.storageSetting()?.let { setting ->
                val uri = Uri.parse(setting.folderUri)
                grants.release(uri)
            }
            db.clearStorageSetting()
            call.resolve(JSObject().put("revoked", true))
        }
    }

    /* ── Manual import (fallback when the folder cannot be picked) ─────── */

    @PluginMethod
    fun selectMediaFiles(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
        }
        startActivityForResult(call, intent, "mediaFilesResult")
    }

    @ActivityCallback
    private fun mediaFilesResult(call: PluginCall, result: ActivityResult) {
        if (result.resultCode != Activity.RESULT_OK) {
            call.rejectWith(PluginFailure(ErrorCode.PICKER_CANCELLED, "File picker dismissed"))
            return
        }
        val data = result.data ?: run {
            call.rejectWith(PluginFailure(ErrorCode.PICKER_UNAVAILABLE, "Picker returned no data"))
            return
        }
        val uris = mutableListOf<Uri>()
        data.clipData?.let { clip ->
            for (index in 0 until clip.itemCount) {
                clip.getItemAt(index)?.uri?.let { uris.add(it) }
            }
        }
        data.data?.let { uris.add(it) }

        call.guard {
            var skipped = 0
            val items = JSArray()
            for (uri in uris.distinct()) {
                val meta = importMetadata(uri)
                val mediaType = MediaClassifier.mediaTypeOf(meta.first, meta.third)
                if (mediaType == null) {
                    skipped++
                    continue
                }
                val id = MediaIds.forUri(uri.toString() + "#import")
                db.saveImport(
                    ImportRecord(
                        id = id,
                        uri = uri.toString(),
                        displayName = meta.first,
                        mimeType = meta.second,
                        fileSize = meta.fourth,
                        addedAt = System.currentTimeMillis(),
                    ),
                )
                items.put(importedMedia(ImportRecord(id, uri.toString(), meta.first, meta.second, meta.fourth, System.currentTimeMillis())).toJsObject())
            }
            call.resolve(JSObject().put("items", items).put("skipped", skipped))
        }
    }

    @PluginMethod
    fun listImports(call: PluginCall) {
        call.guard {
            val items = JSArray()
            for (record in db.listImports()) {
                items.put(importedMedia(record).toJsObject())
            }
            call.resolve(JSObject().put("items", items))
        }
    }

    @PluginMethod
    fun removeImport(call: PluginCall) {
        call.guard {
            val id = call.requireString("id")
            db.removeImport(id)
            call.resolve(JSObject().put("removed", true))
        }
    }

    /* ── Scanning ──────────────────────────────────────────────────────── */

    @PluginMethod
    fun scanStatuses(call: PluginCall) {
        scanInternal(call)
    }

    @PluginMethod
    fun refreshStatuses(call: PluginCall) {
        scanInternal(call)
    }

    private fun scanInternal(call: PluginCall) {
        val setting = db.storageSetting()
        if (setting == null) {
            call.rejectWith(PluginFailure(ErrorCode.NO_FOLDER_SELECTED, "No folder authorised"))
            return
        }
        val treeUri = Uri.parse(setting.folderUri)
        if (!grants.hasPersistedRead(treeUri)) {
            call.rejectWith(PluginFailure(ErrorCode.FOLDER_PERMISSION_LOST, "Persisted grant missing"))
            return
        }
        io.execute {
            try {
                val result = scanner.scan(treeUri)
                val items = JSArray()
                for (media in result.media) items.put(media.toJsObject())
                for (record in db.listImports()) items.put(importedMedia(record).toJsObject())
                call.resolve(
                    JSObject()
                        .put("folderUri", result.folderUri)
                        .put("folderType", setting.folderType)
                        .put("scannedFolderLabel", result.scannedFolderLabel)
                        .put("scannedAt", System.currentTimeMillis())
                        .put("media", items)
                        .put("skippedFiles", result.skippedFiles)
                        .put("unreadableFiles", result.unreadableFiles),
                )
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            } catch (error: Exception) {
                call.rejectWith(PluginFailure(ErrorCode.SCAN_FAILED, error.message))
            }
        }
    }

    @PluginMethod
    fun getMediaFileInformation(call: PluginCall) {
        val uri = call.authorizedUri("uri") ?: return
        val withDuration = call.getBoolean("withDuration", false) ?: false
        io.execute {
            try {
                val info = mediaInfo.read(uri, call.getString("mimeType"), withDuration)
                call.resolve(
                    JSObject()
                        .put("exists", info.exists)
                        .put("sizeBytes", info.sizeBytes)
                        .put("displayName", info.displayName)
                        .put("mimeType", info.mimeType)
                        .put("lastModified", info.lastModified)
                        .put("durationMs", info.durationMs),
                )
            } catch (error: Exception) {
                call.rejectWith(PluginFailure(ErrorCode.READ_FAILED, error.message))
            }
        }
    }

    @PluginMethod
    fun getMediaThumbnail(call: PluginCall) {
        val uri = call.authorizedUri("uri") ?: return
        val mediaType = parseMediaType(call.getString("mediaType")) ?: MediaType.IMAGE
        val version = call.getLong("version") ?: 0L
        io.execute {
            val thumb = try {
                thumbnails.thumbnailFor(uri, mediaType, version)
            } catch (error: Exception) {
                null
            }
            // A missing thumbnail is a normal, recoverable state — the grid shows a glyph.
            call.resolve(JSObject().put("thumbnailUri", thumb))
        }
    }

    @PluginMethod
    fun clearThumbnailCache(call: PluginCall) {
        io.execute {
            thumbnails.clear()
            call.resolve(JSObject().put("cleared", true))
        }
    }

    /* ── Downloads ─────────────────────────────────────────────────────── */

    @PluginMethod
    fun downloadStatus(call: PluginCall) {
        val request = runCatching { downloadRequest(call) }.getOrElse { failure ->
            call.rejectWith(if (failure is PluginFailure) failure else PluginFailure(ErrorCode.INVALID_ARGUMENT, failure.message))
            return
        }
        runWithLegacyStoragePermission(call) {
            io.execute {
                try {
                    val outcome = downloads.save(request)
                    call.resolve(outcome.toJsObject())
                } catch (failure: PluginFailure) {
                    call.rejectWith(failure)
                } catch (error: Exception) {
                    call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, error.message))
                }
            }
        }
    }

    @PluginMethod
    fun downloadMultipleStatuses(call: PluginCall) {
        val array = call.getArray("items") ?: run {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"items\""))
            return
        }
        if (array.length() > MAX_BATCH_DOWNLOADS) {
            // Bounded work: an unbounded batch is a denial-of-service on the I/O queue.
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Too many items in one batch"))
            return
        }
        val requests = ArrayList<DownloadEngine.Request>()
        for (index in 0 until array.length()) {
            val entry = array.getJSONObject(index) ?: continue
            requests.add(
                DownloadEngine.Request(
                    id = entry.optString("id", UUID.randomUUID().toString()),
                    sourceUri = entry.optString("sourceUri", ""),
                    fileName = entry.optString("fileName", "status"),
                    mimeType = entry.optString("mimeType", "").ifBlank { null },
                    mediaType = parseMediaType(entry.optString("mediaType", "image")) ?: MediaType.IMAGE,
                    sourceApplication = entry.optString("sourceApplication", "unknown"),
                    fileSizeHint = entry.optLong("fileSize", 0L),
                ),
            )
        }
        runWithLegacyStoragePermission(call) {
            io.execute {
                val saved = JSArray()
                val duplicates = JSArray()
                val failed = JSArray()
                for (request in requests) {
                    try {
                        val outcome = downloads.save(request)
                        if (outcome.duplicate) duplicates.put(outcome.toJsObject()) else saved.put(outcome.toJsObject())
                    } catch (failure: PluginFailure) {
                        failed.put(
                            JSObject()
                                .put("id", request.id)
                                .put("code", failure.errorCode.code)
                                .put("detail", failure.message),
                        )
                    } catch (error: Exception) {
                        failed.put(
                            JSObject()
                                .put("id", request.id)
                                .put("code", ErrorCode.WRITE_FAILED.code)
                                .put("detail", error.message),
                        )
                    }
                }
                call.resolve(
                    JSObject()
                        .put("saved", saved)
                        .put("duplicates", duplicates)
                        .put("failed", failed)
                        .put("savedCount", saved.length())
                        .put("duplicateCount", duplicates.length())
                        .put("failedCount", failed.length()),
                )
            }
        }
    }

    @PluginMethod
    fun getDownloadProgress(call: PluginCall) {
        val active = JSObject()
        for ((id, percent) in activeProgress) active.put(id, percent)
        call.resolve(JSObject().put("active", active))
    }

    @PluginMethod
    fun listDownloads(call: PluginCall) {
        io.execute {
            try {
                val items = JSArray()
                for (record in db.listDownloads()) items.put(record.toJsObject())
                call.resolve(JSObject().put("items", items))
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            }
        }
    }

    @PluginMethod
    fun verifyDownloads(call: PluginCall) {
        val prune = call.getBoolean("prune", false) ?: false
        io.execute {
            try {
                val stale = JSArray()
                for (record in db.listDownloads()) {
                    if (!downloads.storedFileExists(record)) {
                        stale.put(record.id)
                        if (prune) db.deleteDownload(record.id)
                    }
                }
                call.resolve(JSObject().put("staleIds", stale).put("pruned", prune))
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            }
        }
    }

    @PluginMethod
    fun deleteDownload(call: PluginCall) {
        val id = call.getString("id") ?: run {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"id\""))
            return
        }
        val deleteFile = call.getBoolean("deleteFile", false) ?: false
        io.execute {
            try {
                val record = db.findDownload(id)
                    ?: throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Unknown download $id")
                val fileDeleted = if (deleteFile) downloads.deleteStoredFile(record) else false
                val removed = db.deleteDownload(id)
                call.resolve(
                    JSObject()
                        .put("removed", removed)
                        .put("fileDeleted", fileDeleted),
                )
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            }
        }
    }

    /* ── Sharing ───────────────────────────────────────────────────────── */

    @PluginMethod
    fun shareMedia(call: PluginCall) {
        val entries = mediaUris(call)
        if (entries.isEmpty()) {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "No media to share"))
            return
        }
        if (entries.size > MAX_SHARE_ITEMS) {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Too many items to share"))
            return
        }
        call.guard {
            // Every URI is authorised before anything leaves the app: a share grant is the
            // one operation that hands a file to another application.
            val authorized = entries.map { (raw, mime) ->
                uriGuard.require(raw, "\"uri\"") to sanitizedMimeType(mime)
            }
            sharing.share(authorized.map { it.first }, authorized.map { it.second })
            call.resolve(JSObject().put("shared", true))
        }
    }

    @PluginMethod
    fun shareMultipleMedia(call: PluginCall) {
        shareMedia(call)
    }

    @PluginMethod
    fun openInPlayer(call: PluginCall) {
        val uri = call.authorizedUri("uri") ?: return
        call.guard {
            sharing.openInPlayer(uri, sanitizedMimeType(call.getString("mimeType"), "video/mp4"))
            call.resolve(JSObject().put("opened", true))
        }
    }

    /* ── Storage information ───────────────────────────────────────────── */

    @PluginMethod
    fun getAvailableStorage(call: PluginCall) {
        io.execute {
            try {
                val usage = storage.usage()
                call.resolve(
                    JSObject()
                        .put("freeBytes", usage.freeBytes)
                        .put("totalBytes", usage.totalBytes)
                        .put("cacheBytes", usage.cacheBytes)
                        .put("thumbnailCacheBytes", thumbnails.sizeBytes())
                        .put("downloadFolder", usage.downloadFolder),
                )
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            } catch (error: Exception) {
                call.rejectWith(PluginFailure(ErrorCode.STORAGE_UNAVAILABLE, error.message))
            }
        }
    }

    /* ── Creative Studio (Phase 3) ─────────────────────────────────────── */

    @PluginMethod
    fun beginCreationExport(call: PluginCall) {
        val request = try {
            creationExportRequest(call)
        } catch (failure: PluginFailure) {
            call.rejectWith(failure)
            return
        }
        runWithLegacyStoragePermission(call) {
            io.execute {
                try {
                    val handle = creations.begin(request)
                    call.resolve(
                        JSObject()
                            .put("uploadId", handle.uploadId)
                            .put("maxChunkBytes", handle.maxChunkBytes),
                    )
                } catch (failure: PluginFailure) {
                    call.rejectWith(failure)
                } catch (error: Exception) {
                    call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, error.message))
                }
            }
        }
    }

    @PluginMethod
    fun appendCreationExport(call: PluginCall) {
        val uploadId = call.getString("uploadId") ?: run {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"uploadId\""))
            return
        }
        val chunk = call.getString("chunk") ?: run {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"chunk\""))
            return
        }
        io.execute {
            try {
                call.resolve(JSObject().put("received", creations.append(uploadId, chunk)))
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            } catch (error: Exception) {
                call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, error.message))
            }
        }
    }

    @PluginMethod
    fun finishCreationExport(call: PluginCall) {
        val uploadId = call.getString("uploadId") ?: run {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"uploadId\""))
            return
        }
        io.execute {
            try {
                call.resolve(creations.finish(uploadId).toJsObject())
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            } catch (error: Exception) {
                call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, error.message))
            }
        }
    }

    @PluginMethod
    fun abortCreationExport(call: PluginCall) {
        val uploadId = call.getString("uploadId") ?: run {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"uploadId\""))
            return
        }
        io.execute {
            call.resolve(JSObject().put("aborted", creations.abort(uploadId)))
        }
    }

    @PluginMethod
    fun getVideoInfo(call: PluginCall) {
        val uri = call.authorizedUri("uri") ?: return
        io.execute {
            try {
                val media = videos.info(uri)
                call.resolve(
                    JSObject()
                        .put("uri", uri.toString())
                        .put("fileName", displayNameOf(uri))
                        .put("mimeType", media.mimeType)
                        .put("durationMs", media.durationMs)
                        .put("width", media.width)
                        .put("height", media.height)
                        .put("sizeBytes", media.sizeBytes)
                        .put("hasAudio", media.hasAudio)
                        .put("rotation", media.rotation),
                )
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            } catch (error: Exception) {
                call.rejectWith(PluginFailure(ErrorCode.READ_FAILED, error.message))
            }
        }
    }

    @PluginMethod
    fun trimVideo(call: PluginCall) {
        runVideoEdit(call, tool = "video-trim", mute = false, preset = VideoStudio.PRESET_ORIGINAL)
    }

    @PluginMethod
    fun muteVideo(call: PluginCall) {
        runVideoEdit(call, tool = "video-mute", mute = true, preset = VideoStudio.PRESET_ORIGINAL)
    }

    @PluginMethod
    fun compressVideo(call: PluginCall) {
        val preset = when (call.getString("preset")) {
            VideoStudio.PRESET_HIGH -> VideoStudio.PRESET_HIGH
            VideoStudio.PRESET_SMALL -> VideoStudio.PRESET_SMALL
            VideoStudio.PRESET_ORIGINAL -> VideoStudio.PRESET_ORIGINAL
            else -> VideoStudio.PRESET_BALANCED
        }
        runVideoEdit(call, tool = "video-compress", mute = call.getBoolean("mute") ?: false, preset = preset)
    }

    @PluginMethod
    fun convertVideo(call: PluginCall) {
        val preset = when (call.getString("preset")) {
            VideoStudio.PRESET_HIGH -> VideoStudio.PRESET_HIGH
            VideoStudio.PRESET_SMALL -> VideoStudio.PRESET_SMALL
            VideoStudio.PRESET_ORIGINAL -> VideoStudio.PRESET_ORIGINAL
            else -> VideoStudio.PRESET_BALANCED
        }
        runVideoEdit(call, tool = "video-convert", mute = call.getBoolean("mute") ?: false, preset = preset)
    }

    @PluginMethod
    fun mergeVideos(call: PluginCall) {
        val array = call.getArray("uris") ?: run {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"uris\""))
            return
        }
        val uris = mutableListOf<Uri>()
        for (index in 0 until array.length()) {
            val raw = array.optString(index, "")
            if (raw.isBlank()) continue
            val uri = try {
                uriGuard.require(raw, "\"uris\"")
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
                return
            }
            uris.add(uri)
        }
        if (uris.size < 2) {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Select at least two videos"))
            return
        }
        val fileName = call.getString("fileName") ?: "merged-video.mp4"
        runWithLegacyStoragePermission(call) {
            io.execute {
                var result: VideoStudio.MergeResult? = null
                try {
                    result = videos.merge(uris)
                    val record = publishVideo(
                        VideoStudio.Render(result.file, result.width, result.height, result.durationMs, true),
                        fileName,
                        "video-merge",
                    )
                    call.resolve(
                        JSObject()
                            .put("record", record.toJsObject())
                            .put("audioKept", result.audioKept)
                            .put("clipCount", result.clipCount),
                    )
                } catch (failure: PluginFailure) {
                    call.rejectWith(failure)
                } catch (error: Exception) {
                    call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, error.message))
                } finally {
                    result?.file?.delete()
                }
            }
        }
    }

    @PluginMethod
    fun createGif(call: PluginCall) {
        val uri = call.authorizedUri("uri") ?: return
        val fileName = call.getString("fileName") ?: "animation.gif"
        val startMs = call.getLong("startMs") ?: 0L
        val endMs = call.getLong("endMs") ?: 0L
        val fps = call.getInt("fps") ?: 10
        val width = call.getInt("width") ?: 480
        val height = call.getInt("height") ?: 270
        val loop = call.getBoolean("loop") ?: true
        runWithLegacyStoragePermission(call) {
            io.execute {
                var result: VideoStudio.GifResult? = null
                try {
                    result = videos.createGif(uri, startMs, endMs, fps, width, height, loop)
                    val outcome = downloads.save(
                        DownloadEngine.Request(
                            id = UUID.randomUUID().toString(),
                            sourceUri = Uri.fromFile(result.file).toString(),
                            fileName = FileNamePolicy.sanitize(fileName),
                            mimeType = "image/gif",
                            mediaType = MediaType.IMAGE,
                            sourceApplication = CreationExport.SOURCE_APPLICATION,
                            fileSizeHint = result.file.length(),
                        ),
                    )
                    val record = outcome.record.copy(creationCategory = CREATION_PHOTO, tool = "gif-creator")
                    if (!db.saveDownload(record)) {
                        throw PluginFailure(ErrorCode.DATABASE_FAILED, "Could not record the GIF")
                    }
                    call.resolve(
                        JSObject()
                            .put("record", record.toJsObject())
                            .put("frameCount", result.frameCount)
                            .put("durationMs", result.durationMs),
                    )
                } catch (failure: PluginFailure) {
                    call.rejectWith(failure)
                } catch (error: Exception) {
                    call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, error.message))
                } finally {
                    result?.file?.delete()
                }
            }
        }
    }

    /** Cooperative cancellation for the running video render/merge/GIF job. */
    @PluginMethod
    fun cancelMediaJobs(call: PluginCall) {
        videos.requestCancel()
        call.resolve(JSObject().put("cancelled", true))
    }

    @PluginMethod
    fun captureVideoFrame(call: PluginCall) {
        val uri = call.authorizedUri("uri") ?: return
        val fileName = call.getString("fileName") ?: "video"
        val atMs = call.getLong("atMs") ?: 0L
        runWithLegacyStoragePermission(call) {
            io.execute {
                var temp: File? = null
                try {
                    val bitmap = videos.captureFrame(uri, atMs)
                    temp = frameFile(bitmap)
                    bitmap.recycle()
                    call.resolve(publishFrame(temp, fileName).toJsObject())
                } catch (failure: PluginFailure) {
                    call.rejectWith(failure)
                } catch (error: Exception) {
                    call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, error.message))
                } finally {
                    temp?.delete()
                }
            }
        }
    }

    @PluginMethod
    fun recognizeText(call: PluginCall) {
        val uri = call.authorizedUri("uri") ?: return
        io.execute {
            try {
                val outcome = ocr.recognize(uri)
                call.resolve(
                    JSObject()
                        .put("text", outcome.text)
                        .put("script", outcome.script)
                        .put("languages", JSArray(outcome.languages)),
                )
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            } catch (error: Exception) {
                call.rejectWith(PluginFailure(ErrorCode.READ_FAILED, error.message))
            }
        }
    }

    private fun runVideoEdit(call: PluginCall, tool: String, mute: Boolean, preset: String) {
        val uri = call.authorizedUri("uri") ?: return
        val fileName = call.getString("fileName") ?: "video"
        val startMs = call.getLong("startMs") ?: 0L
        val endMs = call.getLong("endMs") ?: 0L
        runWithLegacyStoragePermission(call) {
            io.execute {
                var render: VideoStudio.Render? = null
                try {
                    render = videos.render(uri, startMs, endMs, mute, preset)
                    call.resolve(publishVideo(render, fileName, tool).toJsObject())
                } catch (failure: PluginFailure) {
                    call.rejectWith(failure)
                } catch (error: Exception) {
                    call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, error.message))
                } finally {
                    render?.file?.delete()
                }
            }
        }
    }

    private fun creationExportRequest(call: PluginCall): CreationExport.Request {
        val fileName = call.getString("fileName")?.trim().orEmpty()
        if (fileName.isEmpty()) {
            throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"fileName\"")
        }
        val kind = if (call.getString("kind") == MediaType.VIDEO.value) MediaType.VIDEO else MediaType.IMAGE
        val mimeType = call.getString("mimeType") ?: if (kind == MediaType.VIDEO) "video/mp4" else "image/jpeg"
        return CreationExport.Request(
            fileName = fileName,
            mimeType = mimeType,
            kind = kind,
            category = call.getString("category") ?: "edited-photo",
            tool = call.getString("tool") ?: "studio",
            width = call.getInt("width") ?: 0,
            height = call.getInt("height") ?: 0,
            sizeBytes = call.getLong("sizeBytes") ?: 0L,
            durationMs = call.getLong("durationMs"),
        )
    }

    private fun publishVideo(render: VideoStudio.Render, sourceName: String, tool: String): DownloadRecord {
        val outcome = downloads.save(
            DownloadEngine.Request(
                id = UUID.randomUUID().toString(),
                sourceUri = Uri.fromFile(render.file).toString(),
                fileName = FileNamePolicy.sanitize(sourceName),
                mimeType = "video/mp4",
                mediaType = MediaType.VIDEO,
                sourceApplication = CreationExport.SOURCE_APPLICATION,
                fileSizeHint = render.file.length(),
            ),
        )
        val record = outcome.record.copy(creationCategory = CREATION_VIDEO, tool = tool)
        if (!db.saveDownload(record)) {
            throw PluginFailure(ErrorCode.DATABASE_FAILED, "Could not record the edit")
        }
        return record
    }

    private fun publishFrame(frame: File, sourceName: String): DownloadRecord {
        val outcome = downloads.save(
            DownloadEngine.Request(
                id = UUID.randomUUID().toString(),
                sourceUri = Uri.fromFile(frame).toString(),
                fileName = FileNamePolicy.sanitize(frameName(sourceName)),
                mimeType = "image/jpeg",
                mediaType = MediaType.IMAGE,
                sourceApplication = CreationExport.SOURCE_APPLICATION,
                fileSizeHint = frame.length(),
            ),
        )
        val record = outcome.record.copy(creationCategory = CREATION_PHOTO, tool = "video-frame")
        if (!db.saveDownload(record)) {
            throw PluginFailure(ErrorCode.DATABASE_FAILED, "Could not record the frame")
        }
        return record
    }

    private fun frameFile(bitmap: android.graphics.Bitmap): File {
        val directory = File(context.cacheDir, "studio-frame")
        if (!directory.exists() && !directory.mkdirs()) {
            throw PluginFailure(ErrorCode.STORAGE_UNAVAILABLE, "No cache directory")
        }
        val file = File(directory, "frame-${UUID.randomUUID()}.jpg")
        try {
            java.io.FileOutputStream(file).use { output ->
                if (!bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG, 92, output)) {
                    throw PluginFailure(ErrorCode.WRITE_FAILED, "JPEG encoder refused the frame")
                }
            }
        } catch (error: java.io.IOException) {
            file.delete()
            throw PluginFailure(ErrorCode.WRITE_FAILED, error.message)
        }
        return file
    }

    private fun frameName(sourceName: String): String {
        val base = sourceName.substringBeforeLast('.', sourceName).ifEmpty { "Video" }
        return "HDS-FRAME-$base.jpg"
    }

    private fun displayNameOf(uri: Uri): String = try {
        context.contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { cursor -> if (cursor.moveToFirst() && !cursor.isNull(0)) cursor.getString(0) else null }
            ?: "video"
    } catch (error: Exception) {
        "video"
    }

    /**
     * A URI argument that has passed [MediaUriGuard]: only user-granted trees, files this app
     * wrote, imported documents and app-private paths survive. Everything else is rejected
     * with INVALID_ARGUMENT instead of reaching ContentResolver.
     */
    private fun PluginCall.authorizedUri(key: String): Uri? {
        val raw = getString(key) ?: run {
            rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"$key\""))
            return null
        }
        return try {
            uriGuard.require(raw, "\"$key\"")
        } catch (failure: PluginFailure) {
            rejectWith(failure)
            null
        }
    }

    /** Only media MIME types reach the Sharesheet or an external player. */
    private fun sanitizedMimeType(raw: String?, fallback: String = "*/*"): String {
        val mime = raw?.trim()?.lowercase().orEmpty()
        return when {
            mime.startsWith("image/") || mime.startsWith("video/") -> mime
            else -> fallback
        }
    }

    /* ── Favourites ────────────────────────────────────────────────────── */

    @PluginMethod
    fun toggleFavorite(call: PluginCall) {
        val mediaId = call.getString("mediaId") ?: run {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"mediaId\""))
            return
        }
        io.execute {
            try {
                val nowFavorite = if (db.isFavorite(mediaId)) {
                    db.removeFavorite(mediaId)
                    false
                } else {
                    db.addFavorite(mediaId, UUID.randomUUID().toString(), System.currentTimeMillis())
                    true
                }
                call.resolve(JSObject().put("favorite", nowFavorite))
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            }
        }
    }

    @PluginMethod
    fun listFavorites(call: PluginCall) {
        io.execute {
            try {
                val ids = JSArray()
                for (record in db.listFavorites()) ids.put(record.mediaId)
                call.resolve(JSObject().put("ids", ids))
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            }
        }
    }

    /* ── Legacy storage permission (Android 9 and below only) ──────────── */

    private fun runWithLegacyStoragePermission(call: PluginCall, action: () -> Unit) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ||
            getPermissionState(LEGACY_STORAGE_ALIAS) == PermissionState.GRANTED
        ) {
            action()
            return
        }
        pendingAfterPermission = action
        requestPermissionForAlias(LEGACY_STORAGE_ALIAS, call, "legacyStoragePermissionCallback")
    }

    @PermissionCallback
    private fun legacyStoragePermissionCallback(call: PluginCall) {
        val action = pendingAfterPermission
        pendingAfterPermission = null
        if (getPermissionState(LEGACY_STORAGE_ALIAS) != PermissionState.GRANTED) {
            call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, "Legacy storage permission denied"))
            return
        }
        action?.invoke() ?: call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, "No pending download"))
    }

    /* ── Helpers ───────────────────────────────────────────────────────── */

    private fun folderAccessPayload(
        overrideUri: Uri? = null,
        persistedOverride: Boolean? = null,
        readableOverride: Boolean? = null,
    ): FolderAccess {
        val setting = db.storageSetting()
        val uri = overrideUri ?: setting?.folderUri?.let(Uri::parse)
        val persisted = persistedOverride ?: (uri != null && grants.hasPersistedRead(uri))
        val readable = readableOverride ?: (persisted && uri != null && grants.canEnumerate(uri))
        return FolderAccess(
            uri = uri?.toString(),
            folderType = setting?.folderType ?: uri?.let { folderTypeFor(it.toString()) } ?: "unknown",
            granted = readable,
            persisted = persisted,
            readable = readable,
            selectedAt = setting?.updatedAt,
            needsRegrant = uri != null && !readable,
        )
    }

    private fun preferredInitialUri(preferredFolder: String): String? = try {
        val target = probe.probe().firstOrNull { it.sourceApplication == preferredFolder }
        target?.initialDocumentUri
    } catch (error: Exception) {
        null
    }

    private fun folderTypeFor(uri: String): String {
        val lowered = uri.lowercase()
        return when {
            lowered.contains("com.whatsapp.w4b") || lowered.contains("whatsapp%20business") -> "business"
            lowered.contains("com.whatsapp") || lowered.contains("whatsapp") -> "whatsapp"
            else -> "unknown"
        }
    }

    private fun parseMediaType(raw: String?): MediaType? = when (raw?.lowercase()) {
        "image" -> MediaType.IMAGE
        "video" -> MediaType.VIDEO
        else -> null
    }

    private fun downloadRequest(call: PluginCall): DownloadEngine.Request {
        val sourceUri = call.requireString("sourceUri")
        val mediaType = parseMediaType(call.getString("mediaType")) ?: MediaType.IMAGE
        return DownloadEngine.Request(
            id = call.getString("id") ?: UUID.randomUUID().toString(),
            sourceUri = sourceUri,
            fileName = call.getString("fileName") ?: "status",
            mimeType = call.getString("mimeType"),
            mediaType = mediaType,
            sourceApplication = call.getString("sourceApplication") ?: "unknown",
            fileSizeHint = call.getLong("fileSize") ?: 0L,
        )
    }

    /* ── Phase 5: collections ───────────────────────────────────────────── */

    @PluginMethod
    fun listCollections(call: PluginCall) {
        io.execute {
            try {
                val items = JSArray()
                for (row in db.listCollections()) {
                    items.put(
                        JSObject()
                            .put("id", row.id)
                            .put("name", row.name)
                            .put("coverUri", row.coverUri)
                            .put("createdAt", row.createdAt)
                            .put("updatedAt", row.updatedAt)
                            .put("itemIds", JSArray(row.itemIds)),
                    )
                }
                call.resolve(JSObject().put("items", items))
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            }
        }
    }

    @PluginMethod
    fun saveCollection(call: PluginCall) {
        val id = call.getString("id")
        val name = call.getString("name")
        if (id.isNullOrBlank() || name.isNullOrBlank()) {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Collection id and name are required"))
            return
        }
        // JSArray.toList() is generic (K/E/T) and leaves inference to the call site, which is
        // what broke here. Index it, keep only real strings, and say the element type out loud.
        val itemIds: List<String> = call.getArray("itemIds")?.let { array ->
            (0 until array.length())
                .mapNotNull { index -> array.opt(index) as? String }
                .filter { it.isNotBlank() }
        } ?: emptyList()
        io.execute {
            try {
                val now = System.currentTimeMillis()
                val existing = db.listCollections().firstOrNull { it.id == id }
                val saved = db.saveCollection(
                    CollectionRow(
                        id = id,
                        name = name.take(60),
                        coverUri = call.getString("coverUri"),
                        createdAt = existing?.createdAt ?: now,
                        updatedAt = now,
                        itemIds = itemIds,
                    ),
                )
                call.resolve(JSObject().put("saved", saved))
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            }
        }
    }

    @PluginMethod
    fun deleteCollection(call: PluginCall) {
        val id = call.getString("id")
        if (id.isNullOrBlank()) {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"id\""))
            return
        }
        io.execute {
            try {
                call.resolve(JSObject().put("removed", db.deleteCollection(id)))
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            }
        }
    }

    /* ── Phase 5: recently deleted ──────────────────────────────────────── */

    @PluginMethod
    fun listTrash(call: PluginCall) {
        io.execute {
            try {
                trashStore.purgeExpired()
                val items = JSArray()
                for (row in db.listTrash(System.currentTimeMillis())) {
                    items.put(
                        JSObject()
                            .put("id", row.id)
                            .put("downloadId", row.downloadId)
                            .put("fileName", row.fileName)
                            .put("mimeType", row.mimeType)
                            .put("mediaType", row.mediaType)
                            .put("fileSize", row.fileSize)
                            .put("deletedAt", row.deletedAt)
                            .put("expiresAt", row.expiresAt)
                            .put("recoverable", row.recoverable),
                    )
                }
                call.resolve(JSObject().put("items", items))
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            }
        }
    }

    @PluginMethod
    fun trashDownload(call: PluginCall) {
        val id = call.getString("id")
        if (id.isNullOrBlank()) {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"id\""))
            return
        }
        val retention = call.getInt("retentionDays") ?: DEFAULT_TRASH_DAYS
        io.execute {
            try {
                val row = trashStore.move(id, retention)
                call.resolve(
                    JSObject().put(
                        "record",
                        JSObject()
                            .put("id", row.id)
                            .put("downloadId", row.downloadId)
                            .put("fileName", row.fileName)
                            .put("mimeType", row.mimeType)
                            .put("mediaType", row.mediaType)
                            .put("fileSize", row.fileSize)
                            .put("deletedAt", row.deletedAt)
                            .put("expiresAt", row.expiresAt)
                            .put("recoverable", row.recoverable),
                    ),
                )
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            }
        }
    }

    @PluginMethod
    fun restoreTrash(call: PluginCall) {
        val id = call.getString("id")
        if (id.isNullOrBlank()) {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"id\""))
            return
        }
        io.execute {
            try {
                call.resolve(JSObject().put("restored", trashStore.restore(id)))
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            }
        }
    }

    @PluginMethod
    fun deleteTrash(call: PluginCall) {
        val id = call.getString("id")
        if (id.isNullOrBlank()) {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"id\""))
            return
        }
        io.execute {
            try {
                call.resolve(JSObject().put("deleted", trashStore.purge(id)))
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            }
        }
    }

    @PluginMethod
    fun emptyTrash(call: PluginCall) {
        io.execute {
            try {
                call.resolve(JSObject().put("deleted", trashStore.empty()))
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            }
        }
    }

    /* ── Phase 5: housekeeping, sharing, notifications ─────────────────── */

    @PluginMethod
    fun clearTemporaryFiles(call: PluginCall) {
        io.execute {
            var freed = 0L
            val cacheDir = context.cacheDir
            cacheDir.listFiles()?.forEach { file ->
                val size = file.walkBottomUp().filter { it.isFile }.sumOf { it.length() }
                if (file.deleteRecursively()) freed += size
            }
            call.resolve(JSObject().put("freedBytes", freed))
        }
    }

    @PluginMethod
    fun shareText(call: PluginCall) {
        val text = call.getString("text")
        if (text.isNullOrBlank()) {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"text\""))
            return
        }
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, text)
            call.getString("subject")?.let { putExtra(Intent.EXTRA_SUBJECT, it) }
        }
        val chooser = Intent.createChooser(intent, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(chooser)
            call.resolve(JSObject().put("shared", true))
        } catch (_: Exception) {
            call.rejectWith(PluginFailure(ErrorCode.NO_SHARE_TARGET, "No share target"))
        }
    }

    @PluginMethod
    fun notificationsState(call: PluginCall) {
        AppNotifications.ensureChannels(context)
        call.resolve(notificationStateObject())
    }

    @PluginMethod
    fun requestNotificationPermission(call: PluginCall) {
        if (!AppNotifications.permissionRequired() || AppNotifications.granted(context)) {
            call.resolve(notificationStateObject())
            return
        }
        requestPermissionForAlias(NOTIFICATIONS_ALIAS, call, "notificationsPermissionCallback")
    }

    @PermissionCallback
    private fun notificationsPermissionCallback(call: PluginCall) {
        AppNotifications.setEnabled(AppNotifications.granted(context))
        call.resolve(notificationStateObject())
    }

    @PluginMethod
    fun setNotificationsEnabled(call: PluginCall) {
        val enabled = call.getBoolean("enabled") ?: false
        AppNotifications.setEnabled(enabled)
        call.resolve(JSObject().put("applied", AppNotifications.isEnabled()))
    }

    @PluginMethod
    fun appLockAvailable(call: PluginCall) {
        val host = activity
        if (host == null) {
            call.resolve(JSObject().put("available", false).put("reason", "no-activity"))
            return
        }
        val (available, reason) = BiometricGate.availability(host)
        call.resolve(JSObject().put("available", available).put("reason", reason))
    }

    @PluginMethod
    fun appLockAuthenticate(call: PluginCall) {
        val host = activity
        if (host == null) {
            call.resolve(JSObject().put("unlocked", false))
            return
        }
        val started = BiometricGate.authenticate(
            host,
            call.getString("title") ?: "Unlock HD Status Saver",
            call.getString("cancel") ?: "Cancel",
        ) { unlocked -> call.resolve(JSObject().put("unlocked", unlocked)) }
        if (!started) call.resolve(JSObject().put("unlocked", false))
    }

    /* ── System bars ───────────────────────────────────────────────────── */

    /**
     * Paints the status and navigation bars to match the app theme and flips the icon
     * brightness, so the clock, battery and gesture pill stay legible in both themes.
     *
     * From targetSdk 35 Android draws the WebView edge-to-edge; the web layer owns the top
     * inset (env(safe-area-inset-top) on the header) and this owns appearance only. Called
     * by SystemBarsService on every theme resolution, including at startup.
     */
    @PluginMethod
    fun setSystemBars(call: PluginCall) {
        val light = call.getBoolean("light") ?: true
        activity?.runOnUiThread {
            val host = activity ?: return@runOnUiThread
            val window = host.window
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                @Suppress("DEPRECATION")
                window.statusBarColor = android.graphics.Color.TRANSPARENT
                @Suppress("DEPRECATION")
                window.decorView.systemUiVisibility = applyBarFlags(
                    window.decorView.systemUiVisibility,
                    light,
                )
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                @Suppress("DEPRECATION")
                run { window.navigationBarColor = android.graphics.Color.TRANSPARENT }
            }
        }
        call.resolve()
    }

    private fun applyBarFlags(current: Int, light: Boolean): Int {
        var flags = current
        val status = android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
        flags = if (light) flags or status else flags and status.inv()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val navigation = android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
            flags = if (light) flags or navigation else flags and navigation.inv()
        }
        return flags
    }

    /* ── Share-sheet intake ─────────────────────────────────────────────── */

    /**
     * Returns shared-in URIs once (they are consumed). Each entry is also recorded as an
     * import so the URI stays authorised for the download pipeline afterwards.
     */
    @PluginMethod
    fun getSharedMedia(call: PluginCall) {
        val drained = synchronized(pendingShared) {
            val copy = pendingShared.toList()
            pendingShared.clear()
            copy
        }
        call.guard {
            val items = JSArray()
            for (uri in drained) {
                runCatching { context.grantUriPermission(context.packageName, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
                val meta = importMetadata(uri)
                if (MediaClassifier.mediaTypeOf(meta.first, meta.third) == null) continue
                val id = MediaIds.forUri(uri.toString() + "#shared")
                db.saveImport(
                    ImportRecord(id, uri.toString(), meta.first, meta.second, meta.fourth, System.currentTimeMillis()),
                )
                items.put(importedMedia(ImportRecord(id, uri.toString(), meta.first, meta.second, meta.fourth, System.currentTimeMillis())).toJsObject())
            }
            call.resolve(JSObject().put("items", items))
        }
    }

    /* ── Private Vault ──────────────────────────────────────────────────── */

    private fun VaultStore.Item.toJsObject(): JSObject = JSObject()
        .put("id", id)
        .put("fileName", fileName)
        .put("mimeType", mimeType)
        .put("mediaType", mediaType)
        .put("sizeBytes", sizeBytes)
        .put("encryptedBytes", encryptedBytes)
        .put("createdAt", createdAt)

    private fun vaultStateObject(): JSObject {
        val host = activity
        val biometric = host?.let { BiometricGate.availability(it).first } ?: false
        return JSObject()
            .put("configured", vault.isConfigured)
            .put("unlocked", vault.isUnlocked)
            .put("biometricAvailable", biometric)
            .put("itemCount", vault.itemCount)
            .put("totalBytes", vault.totalBytes())
    }

    @PluginMethod
    fun vaultState(call: PluginCall) {
        call.resolve(vaultStateObject())
    }

    @PluginMethod
    fun vaultSetup(call: PluginCall) {
        val pin = call.getString("pin") ?: run {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"pin\""))
            return
        }
        io.execute {
            try {
                vault.setup(pin)
                call.resolve(vaultStateObject())
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            } catch (error: Exception) {
                call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, error.message))
            }
        }
    }

    @PluginMethod
    fun vaultUnlock(call: PluginCall) {
        val pin = call.getString("pin") ?: run {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"pin\""))
            return
        }
        io.execute {
            try {
                if (vault.unlock(pin)) call.resolve(vaultStateObject())
                else call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Wrong PIN"))
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            } catch (error: Exception) {
                call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, error.message))
            }
        }
    }

    @PluginMethod
    fun vaultUnlockBiometric(call: PluginCall) {
        val host = activity ?: run {
            call.resolve(JSObject().put("unlocked", false))
            return
        }
        val started = BiometricGate.authenticate(
            host,
            call.getString("title") ?: "Unlock vault",
            call.getString("cancel") ?: "Cancel",
        ) { ok ->
            if (ok) {
                io.execute {
                    val unlocked = runCatching { vault.unlockBiometric() }.getOrDefault(false)
                    call.resolve(JSObject().put("unlocked", unlocked))
                }
            } else {
                call.resolve(JSObject().put("unlocked", false))
            }
        }
        if (!started) call.resolve(JSObject().put("unlocked", false))
    }

    @PluginMethod
    fun vaultLock(call: PluginCall) {
        vault.lock()
        call.resolve(vaultStateObject())
    }

    @PluginMethod
    fun vaultChangePin(call: PluginCall) {
        val current = call.getString("currentPin") ?: ""
        val next = call.getString("newPin") ?: ""
        io.execute {
            try {
                vault.changePin(current, next)
                call.resolve(vaultStateObject())
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            } catch (error: Exception) {
                call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, error.message))
            }
        }
    }

    @PluginMethod
    fun vaultReset(call: PluginCall) {
        io.execute {
            vault.reset()
            call.resolve(vaultStateObject())
        }
    }

    @PluginMethod
    fun vaultList(call: PluginCall) {
        io.execute {
            try {
                val items = JSArray()
                for (item in vault.list(call.getString("query") ?: "")) items.put(item.toJsObject())
                call.resolve(JSObject().put("items", items).put("state", vaultStateObject()))
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            } catch (error: Exception) {
                call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, error.message))
            }
        }
    }

    @PluginMethod
    fun vaultAdd(call: PluginCall) {
        val downloadId = call.getString("downloadId")
        val rawUri = call.getString("uri")
        io.execute {
            try {
                val item = when {
                    !downloadId.isNullOrBlank() -> {
                        val record = db.findDownload(downloadId)
                            ?: throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Unknown library item")
                        vault.add(
                            Uri.parse(record.savedUri),
                            record.savedFileName,
                            record.mimeType,
                            record.mediaType,
                            record.id,
                        )
                    }
                    !rawUri.isNullOrBlank() -> {
                        val uri = uriGuard.require(rawUri, "\"uri\"")
                        val meta = importMetadata(uri)
                        val type = parseMediaTypeFromName(meta.first, meta.second)
                            ?: throw PluginFailure(ErrorCode.UNSUPPORTED_FORMAT, "Not media")
                        vault.add(uri, meta.first, meta.second, type.value, null)
                    }
                    else -> throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing media")
                }
                call.resolve(JSObject().put("item", item.toJsObject()).put("state", vaultStateObject()))
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            } catch (error: Exception) {
                call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, error.message))
            }
        }
    }

    @PluginMethod
    fun vaultPreview(call: PluginCall) {
        val id = call.getString("id") ?: run {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"id\""))
            return
        }
        io.execute {
            try {
                val file = vault.previewFile(id)
                call.resolve(JSObject().put("uri", Uri.fromFile(file).toString()))
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            } catch (error: Exception) {
                call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, error.message))
            }
        }
    }

    @PluginMethod
    fun vaultRemove(call: PluginCall) {
        val id = call.getString("id") ?: run {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"id\""))
            return
        }
        io.execute {
            try {
                vault.remove(id)
                call.resolve(vaultStateObject())
            } catch (failure: PluginFailure) {
                call.rejectWith(failure)
            } catch (error: Exception) {
                call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, error.message))
            }
        }
    }

    /** Decrypts back into the gallery through the verified writer, then drops the vault copy. */
    @PluginMethod
    fun vaultRestore(call: PluginCall) {
        val id = call.getString("id") ?: run {
            call.rejectWith(PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"id\""))
            return
        }
        runWithLegacyStoragePermission(call) {
            io.execute {
                var temp: File? = null
                try {
                    val item = vault.find(id)
                    temp = vault.decryptedTemp(id)
                    val outcome = downloads.save(
                        DownloadEngine.Request(
                            id = UUID.randomUUID().toString(),
                            sourceUri = Uri.fromFile(temp).toString(),
                            fileName = item.fileName,
                            mimeType = item.mimeType,
                            mediaType = parseMediaType(item.mediaType) ?: MediaType.IMAGE,
                            sourceApplication = "vault",
                            fileSizeHint = temp.length(),
                        ),
                    )
                    vault.remove(id)
                    call.resolve(JSObject().put("record", outcome.record.toJsObject()))
                } catch (failure: PluginFailure) {
                    call.rejectWith(failure)
                } catch (error: Exception) {
                    call.rejectWith(PluginFailure(ErrorCode.WRITE_FAILED, error.message))
                } finally {
                    temp?.delete()
                }
            }
        }
    }

    /* ── Advertising: compiled in, switched off ────────────────────────── */

    // The controller is created lazily and may legitimately be absent (no activity attached).
    // Every entry point below handles that case and answers with the disabled contract the web
    // layer already understands, instead of throwing or force-unwrapping.
    // See docs/SECURITY-AUDIT.md SEC-12 for why no ad code runs at startup.

    @PluginMethod
    fun adsState(call: PluginCall) {
        val state = adsController()?.state() ?: disabledAdsState()
        val result = JSObject()
        state.forEach { (key, value) -> result.put(key, value) }
        call.resolve(result)
    }

    @PluginMethod
    fun requestAdConsent(call: PluginCall) {
        val controller = adsController()
        if (controller == null) {
            call.resolve(disabledConsentOutcome())
            return
        }
        controller.requestConsent { required, obtained, supported ->
            call.resolve(
                JSObject().put("required", required).put("obtained", obtained).put("supported", supported),
            )
        }
    }

    @PluginMethod
    fun initializeAds(call: PluginCall) {
        val controller = adsController()
        if (controller == null) {
            call.resolve(JSObject().put("initialized", false))
            return
        }
        controller.initialize { initialized -> call.resolve(JSObject().put("initialized", initialized)) }
    }

    @PluginMethod
    fun showAdBanner(call: PluginCall) {
        val placement = call.getString("placement")
        val unitId = call.getString("unitId")
        val controller = adsController()
        if (controller == null || placement.isNullOrBlank() || unitId.isNullOrBlank()) {
            call.resolve(JSObject().put("shown", false).put("reason", "disabled"))
            return
        }
        val shown = controller.showBanner(placement, unitId)
        call.resolve(JSObject().put("shown", shown).put("reason", if (shown) "shown" else "unavailable"))
    }

    @PluginMethod
    fun hideAdBanner(call: PluginCall) {
        adsController()?.hideBanner()
        call.resolve(JSObject().put("hidden", true))
    }

    private fun adsController(): AdsController? {
        val host = activity ?: return null
        if (adsControllerInstance == null) adsControllerInstance = AdsController(host)
        return adsControllerInstance
    }

    private fun disabledAdsState(): Map<String, Any> = mapOf(
        "enabled" to false,
        "configured" to false,
        "initialised" to false,
        "consentRequired" to false,
        "consentObtained" to false,
    )

    private fun disabledConsentOutcome(): JSObject =
        JSObject().put("required", false).put("obtained", false).put("supported", false)

    private fun notificationStateObject(): JSObject = JSObject()
        .put("supported", AppNotifications.supported())
        .put("permissionRequired", AppNotifications.permissionRequired())
        .put("granted", AppNotifications.granted(context))

    private val trashStore: TrashStore
        get() = TrashStore(context, db)

    private fun mediaUris(call: PluginCall): List<Pair<String, String>> {
        val single = call.getString("uri")
        if (!single.isNullOrBlank()) {
            return listOf(single to (call.getString("mimeType") ?: "*/*"))
        }
        val array = call.getArray("items") ?: call.getArray("uris") ?: return emptyList()
        val result = ArrayList<Pair<String, String>>()
        for (index in 0 until array.length()) {
            when (val entry = array.opt(index)) {
                is String -> result.add(entry to "*/*")
                is JSObject -> {
                    val uri = entry.optString("uri", "")
                    if (uri.isNotBlank()) result.add(uri to entry.optString("mimeType", "*/*"))
                }
                else -> Unit
            }
        }
        return result
    }

    /** name | mime | mediaType-name | size, read from the provider without opening the file. */
    private fun importMetadata(uri: Uri): Quadruple {
        var name = uri.lastPathSegment ?: "imported"
        var size = 0L
        var mime = context.contentResolver.getType(uri)
        try {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)
                ?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        if (!cursor.isNull(0)) name = cursor.getString(0)
                        if (!cursor.isNull(1)) size = cursor.getLong(1)
                    }
                }
        } catch (error: Exception) {
            // Keep the fallbacks; the file is still usable if it opens.
        }
        mime = MediaClassifier.mimeTypeOf(name, mime)
        return Quadruple(name, mime, mime, size)
    }

    private fun importedMedia(record: ImportRecord): StatusMedia {
        val uri = Uri.parse(record.uri)
        return StatusMedia(
            id = record.id,
            fileName = record.displayName,
            mimeType = record.mimeType,
            mediaType = (parseMediaTypeFromName(record.displayName, record.mimeType) ?: MediaType.IMAGE).value,
            sourceUri = record.uri,
            fileSize = record.fileSize,
            lastModified = record.addedAt,
            sourceApplication = "import",
            previewUri = record.uri,
            thumbnailUri = null,
            origin = "import",
        )
    }

    private fun parseMediaTypeFromName(name: String, mime: String?): MediaType? =
        MediaClassifier.mediaTypeOf(name, mime) ?: when {
            mime?.startsWith("video/") == true -> MediaType.VIDEO
            mime?.startsWith("image/") == true -> MediaType.IMAGE
            else -> null
        }

    private fun publishProgress(id: String, percent: Int) {
        if (percent >= 100) activeProgress[id] = 100 else activeProgress[id] = percent
        notifyListeners(
            "downloadProgress",
            JSObject().put("id", id).put("percent", percent),
        )
        if (percent >= 100) activeProgress.remove(id)
    }

    private fun PluginCall.requireString(key: String): String =
        getString(key) ?: throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Missing \"$key\"")

    private data class Quadruple(val first: String, val second: String, val third: String, val fourth: Long)

    private data class FolderAccess(
        val uri: String?,
        val folderType: String,
        val granted: Boolean,
        val persisted: Boolean,
        val readable: Boolean,
        val selectedAt: Long?,
        val needsRegrant: Boolean,
    ) {
        fun toJsObject(): JSObject = JSObject()
            .put("uri", uri)
            .put("folderType", folderType)
            .put("granted", granted)
            .put("persisted", persisted)
            .put("readable", readable)
            .put("selectedAt", selectedAt)
            .put("needsRegrant", needsRegrant)
    }

    private fun StatusMedia.toJsObject(): JSObject = JSObject()
        .put("id", id)
        .put("fileName", fileName)
        .put("mimeType", mimeType)
        .put("mediaType", mediaType)
        .put("sourceUri", sourceUri)
        .put("previewUri", previewUri)
        .put("thumbnailUri", thumbnailUri)
        .put("fileSize", fileSize)
        .put("lastModified", lastModified)
        .put("sourceApplication", sourceApplication)
        .put("origin", origin)

    private fun DownloadRecord.toJsObject(): JSObject = JSObject()
        .put("id", id)
        .put("originalFileName", originalFileName)
        .put("savedFileName", savedFileName)
        .put("savedUri", savedUri)
        .put("mimeType", mimeType)
        .put("mediaType", mediaType)
        .put("fileSize", fileSize)
        .put("downloadedAt", downloadedAt)
        .put("sourceApplication", sourceApplication)
        .put("contentHash", contentHash)
        .put("creationCategory", creationCategory)
        .put("tool", tool)

    private fun DownloadEngine.Outcome.toJsObject(): JSObject = JSObject()
        .put("record", record.toJsObject())
        .put("duplicate", duplicate)
        .put("bytesCopied", bytesCopied)

    private fun FavoriteRecord.toJsObject(): JSObject = JSObject()
        .put("id", id)
        .put("mediaId", mediaId)
        .put("createdAt", createdAt)

    companion object {
        const val LEGACY_STORAGE_ALIAS = "storageLegacy"
        const val NOTIFICATIONS_ALIAS = "notifications"
        private const val DEFAULT_TRASH_DAYS = 7
        // Upper bounds on work a single call may queue (Phase 7). @Volatile belonged to the
        // removed ads controller and would be meaningless - and illegal - on a const.
        private const val MAX_BATCH_DOWNLOADS = 50
        private const val MAX_SHARE_ITEMS = 20
        private const val CREATION_VIDEO = "edited-video"
        private const val CREATION_PHOTO = "edited-photo"
    }
}
