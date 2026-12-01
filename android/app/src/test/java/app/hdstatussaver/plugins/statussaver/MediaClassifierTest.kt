package app.hdstatussaver.plugins.statussaver

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Detection rules for what counts as a status. Pure Kotlin, JVM-runnable. */
class MediaClassifierTest {

    @Test
    fun `recognises the supported image formats`() {
        listOf("a.jpg", "b.JPEG", "c.png", "d.WEBP").forEach { name ->
            assertEquals(name, MediaType.IMAGE, MediaClassifier.mediaTypeOf(name))
        }
    }

    @Test
    fun `recognises the supported video formats`() {
        listOf("a.mp4", "b.M4V", "c.3gp", "d.webm").forEach { name ->
            assertEquals(name, MediaType.VIDEO, MediaClassifier.mediaTypeOf(name))
        }
    }

    @Test
    fun `ignores unrelated files`() {
        assertNull(MediaClassifier.mediaTypeOf("notes.txt"))
        assertNull(MediaClassifier.mediaTypeOf("archive.zip"))
        assertNull(MediaClassifier.mediaTypeOf("sticker.gif"))
        assertNull(MediaClassifier.mediaTypeOf("photo.heic"))
        assertNull(MediaClassifier.mediaTypeOf("no-extension"))
        assertFalse(MediaClassifier.isSupported("voice.opus"))
    }

    @Test
    fun `falls back to the mime type when the name is opaque`() {
        assertEquals(MediaType.IMAGE, MediaClassifier.mediaTypeOf("blob", "image/webp"))
        assertEquals(MediaType.VIDEO, MediaClassifier.mediaTypeOf("blob", "video/mp4"))
        assertNull(MediaClassifier.mediaTypeOf("blob", "application/pdf"))
    }

    @Test
    fun `mime type prefers a precise provider value`() {
        assertEquals("image/webp", MediaClassifier.mimeTypeOf("photo.bin", "image/webp"))
        assertEquals("video/mp4", MediaClassifier.mimeTypeOf("clip.mp4", null))
        assertEquals("image/jpeg", MediaClassifier.mimeTypeOf("photo.jpeg", "application/octet-stream"))
        assertEquals("application/octet-stream", MediaClassifier.mimeTypeOf("weird.bin", null))
    }

    @Test
    fun `extension parsing is case insensitive and safe`() {
        assertEquals("jpg", MediaClassifier.extensionOf("Photo.JPG"))
        assertEquals("", MediaClassifier.extensionOf("photo"))
        assertEquals("", MediaClassifier.extensionOf("photo."))
        assertEquals("", MediaClassifier.extensionOf(".jpg"))
    }
}
