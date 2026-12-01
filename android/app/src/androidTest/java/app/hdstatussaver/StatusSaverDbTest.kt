package app.hdstatussaver

import android.content.Context
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.hdstatussaver.plugins.statussaver.db.DownloadRecord
import app.hdstatussaver.plugins.statussaver.db.ImportRecord
import app.hdstatussaver.plugins.statussaver.db.StatusSaverDb
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/**
 * SQLite persistence, exercised on a device or emulator:
 * `./gradlew :app:connectedDebugAndroidTest`
 */
@RunWith(AndroidJUnit4::class)
class StatusSaverDbTest {

    private lateinit var context: Context
    private lateinit var db: StatusSaverDb

    @Before
    fun setUp() {
        context = InstrumentationRegistry.getInstrumentation().targetContext
        context.deleteDatabase(StatusSaverDb.DATABASE_NAME)
        db = StatusSaverDb(context)
    }

    @After
    fun tearDown() {
        db.close()
        context.deleteDatabase(StatusSaverDb.DATABASE_NAME)
    }

    private fun record(id: String = "d1") = DownloadRecord(
        id = id,
        originalFileName = "IMG-1.jpg",
        savedFileName = "IMG-1.jpg",
        savedUri = "content://media/external/images/media/42",
        mimeType = "image/jpeg",
        mediaType = "image",
        fileSize = 1234,
        downloadedAt = 1_700_000_000_000,
        sourceApplication = "whatsapp",
    )

    @Test
    fun downloadsRoundTrip() {
        assertTrue(db.saveDownload(record()))
        val all = db.listDownloads()
        assertEquals(1, all.size)
        assertEquals("IMG-1.jpg", db.findDownload("d1")?.savedFileName)
        assertNotNull(db.findDownloadByOriginal("IMG-1.jpg", 1234))
        assertNull(db.findDownloadByOriginal("IMG-1.jpg", 999))
        assertTrue(db.deleteDownload("d1"))
        assertTrue(db.listDownloads().isEmpty())
    }

    @Test
    fun favouritesToggle() {
        assertFalse(db.isFavorite("media-1"))
        assertTrue(db.addFavorite("media-1", "f1", 5))
        assertTrue(db.isFavorite("media-1"))
        assertFalse(db.addFavorite("media-1", "f2", 6))
        assertEquals(1, db.listFavorites().size)
        assertTrue(db.removeFavorite("media-1"))
        assertFalse(db.isFavorite("media-1"))
    }

    @Test
    fun storageSettingIsSingleRow() {
        assertNull(db.storageSetting())
        assertTrue(db.saveStorageSetting("content://tree/a", "whatsapp"))
        assertEquals("whatsapp", db.storageSetting()?.folderType)
        assertTrue(db.saveStorageSetting("content://tree/b", "business"))
        assertEquals("content://tree/b", db.storageSetting()?.folderUri)
        assertTrue(db.clearStorageSetting())
        assertNull(db.storageSetting())
    }

    @Test
    fun importsRoundTrip() {
        val import = ImportRecord("i1", "content://doc/1", "clip.mp4", "video/mp4", 99, 10)
        assertTrue(db.saveImport(import))
        assertEquals(1, db.listImports().size)
        assertTrue(db.removeImport("i1"))
        assertTrue(db.listImports().isEmpty())
    }
}
