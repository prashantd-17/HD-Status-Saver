package app.hdstatussaver.plugins.statussaver

import android.content.Context
import android.net.Uri
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.devanagari.DevanagariTextRecognizerOptions
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.util.concurrent.TimeUnit

/**
 * On-device OCR.
 *
 * Uses the **bundled** ML Kit models (Latin + Devanagari), which ship inside the APK: no
 * download on first use, no Play Services round-trip, and the image is read from the user's
 * own content URI and never uploaded.
 *
 * Coverage is deliberately narrow and must stay honest: Latin covers English, Devanagari
 * covers Hindi and Marathi. Bengali, Telugu, Tamil, Gujarati, Kannada, Malayalam, Punjabi and
 * Urdu have no model here — the web layer lists them as unsupported rather than returning
 * likely-wrong text.
 */
class OcrEngine(private val context: Context) {

    data class Outcome(val text: String, val script: String, val languages: List<String>)

    fun recognize(uri: Uri): Outcome {
        val image = try {
            InputImage.fromFilePath(context, uri)
        } catch (error: Exception) {
            throw PluginFailure(ErrorCode.READ_FAILED, error.message)
        }

        val latin = runCatching { read(TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS), image) }
            .getOrDefault("")
        val devanagari = runCatching {
            read(TextRecognition.getClient(DevanagariTextRecognizerOptions.Builder().build()), image)
        }.getOrDefault("")

        val latinWeight = latin.count { it.isLetterOrDigit() }
        val devanagariWeight = devanagari.count { it.isLetterOrDigit() }
        val hasDevanagari = containsDevanagari(devanagari)

        val text: String
        val script: String
        when {
            latinWeight == 0 && devanagariWeight == 0 -> {
                text = ""
                script = "unknown"
            }
            devanagariWeight > latinWeight * 1.2 && hasDevanagari -> {
                text = devanagari
                script = "devanagari"
            }
            latinWeight > devanagariWeight * 1.2 -> {
                text = latin
                script = "latin"
            }
            else -> {
                text = if (devanagariWeight > latinWeight) devanagari else latin
                script = if (hasDevanagari) "mixed" else "latin"
            }
        }

        return Outcome(
            text = text.trim(),
            script = script,
            languages = if (script == "devanagari") listOf("hi", "mr") else listOf("en"),
        )
    }

    private fun read(client: com.google.mlkit.vision.text.TextRecognizer, image: InputImage): String {
        try {
            val result = Tasks.await(client.process(image), TIMEOUT_SECONDS, TimeUnit.SECONDS)
            return result.text
        } finally {
            runCatching { client.close() }
        }
    }

    private fun containsDevanagari(text: String): Boolean =
        text.any { it.code in DEVANAGARI_START..DEVANAGARI_END }

    companion object {
        private const val TIMEOUT_SECONDS = 20L
        private const val DEVANAGARI_START = 0x0900
        private const val DEVANAGARI_END = 0x097F

        /** Languages the bundled models can actually read. */
        val SUPPORTED_LANGUAGES = listOf("en", "hi", "mr")
    }
}
