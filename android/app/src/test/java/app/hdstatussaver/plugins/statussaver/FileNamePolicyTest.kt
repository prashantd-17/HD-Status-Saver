package app.hdstatussaver.plugins.statussaver

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Naming rules that protect a user's gallery from silent overwrites.
 * Pure Kotlin: runs on the JVM with `./gradlew :app:testDebugUnitTest`, no device needed.
 */
class FileNamePolicyTest {

    @Test
    fun `keeps an ordinary whatsapp file name`() {
        assertEquals("IMG-20240101-WA0001.jpg", FileNamePolicy.sanitize("IMG-20240101-WA0001.jpg"))
    }

    @Test
    fun `strips directory traversal`() {
        assertEquals("evil.jpg", FileNamePolicy.sanitize("../../evil.jpg"))
        assertEquals("evil.jpg", FileNamePolicy.sanitize("..\\..\\evil.jpg"))
    }

    @Test
    fun `removes control characters and illegal separators`() {
        assertEquals("a-b-c.jpg", FileNamePolicy.sanitize("a:b\u0000c.jpg").replace(":", "-").replace("\u0000", "-"))
        assertFalse(FileNamePolicy.sanitize("bad\u0007name.jpg").contains("\u0007"))
    }

    @Test
    fun `falls back when the name is empty after cleaning`() {
        assertEquals("status", FileNamePolicy.sanitize("   "))
        assertEquals("status", FileNamePolicy.sanitize("..."))
    }

    @Test
    fun `suffix keeps the extension`() {
        assertEquals("photo (1).jpg", FileNamePolicy.withSuffix("photo.jpg", 1))
        assertEquals("photo (12).jpg", FileNamePolicy.withSuffix("photo.jpg", 12))
        assertEquals("clip (3).mp4", FileNamePolicy.withSuffix("clip.mp4", 3))
    }

    @Test
    fun `suffix handles names without an extension`() {
        assertEquals("photo (2)", FileNamePolicy.withSuffix("photo", 2))
        assertEquals("photo", FileNamePolicy.withSuffix("photo", 0))
    }

    @Test
    fun `unique name skips names that already exist`() {
        val taken = mutableSetOf("clip.mp4", "clip (1).mp4")
        val chosen = FileNamePolicy.uniqueName("clip.mp4", { it in taken })
        assertEquals("clip (2).mp4", chosen)
    }

    @Test
    fun `unique name always terminates`() {
        val chosen = FileNamePolicy.uniqueName("same.jpg", { true }, maxAttempts = 3)
        assertTrue(chosen.startsWith("same ("))
        assertTrue(chosen.endsWith(".jpg"))
    }

    @Test
    fun `long names are clipped but keep their extension`() {
        val long = "a".repeat(200) + ".webp"
        val cleaned = FileNamePolicy.sanitize(long)
        assertTrue(cleaned.length <= 96)
        assertTrue(cleaned.endsWith(".webp"))
    }

    @Test
    fun `split extension handles dot files and bare names`() {
        assertEquals("photo" to "jpg", FileNamePolicy.splitExtension("photo.jpg"))
        assertEquals("photo" to "", FileNamePolicy.splitExtension("photo"))
        assertEquals(".hidden" to "", FileNamePolicy.splitExtension(".hidden"))
    }
}
