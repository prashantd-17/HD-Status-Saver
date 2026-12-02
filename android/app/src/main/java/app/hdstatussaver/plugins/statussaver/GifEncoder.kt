package app.hdstatussaver.plugins.statussaver

import android.graphics.Bitmap
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.OutputStream
import kotlin.math.max

/**
 * Animated GIF89a writer (no third-party dependency).
 *
 * Frames are reduced to a single <= 256-colour global palette built by median-cut over a
 * sampled histogram of every frame, then each frame is LZW-compressed. The output is a
 * real animated GIF — [loop] 0 means forever — never a renamed video or a still image.
 * Callers bound the frame count and dimensions; this class bounds its own sampling so a
 * large frame cannot exhaust memory while the palette is built.
 */
object GifEncoder {

    private const val MAX_SAMPLE_COLORS = 60_000
    private const val TRANSPARENT_THRESHOLD = 128

    fun encode(frames: List<Bitmap>, delayCentiseconds: Int, loop: Int, target: File) {
        require(frames.isNotEmpty()) { "No frames" }
        val width = frames.first().width
        val height = frames.first().height
        require(width > 0 && height > 0) { "Empty frame" }

        val palette = buildPalette(frames)
        val paletteSize = paletteSizeFor(palette.size)
        val padded = IntArray(paletteSize) { index -> if (index < palette.size) palette[index] else 0 }
        val lookup = HashMap<Int, Int>(palette.size * 2)
        palette.forEachIndexed { index, color -> lookup[color] = index }

        BufferedOutputStream(FileOutputStream(target)).use { out ->
            writeHeader(out, width, height, paletteSize)
            writePalette(out, padded)
            writeLoopExtension(out, loop)
            val delay = delayCentiseconds.coerceIn(2, 65535)
            for (frame in frames) {
                val indices = indexFrame(frame, lookup, palette)
                writeGraphicControl(out, delay)
                writeImageDescriptor(out, width, height)
                LzwWriter(out, minCodeSizeFor(paletteSize)).compress(indices)
            }
            out.write(0x3B)
        }
    }

    /* ── palette ────────────────────────────────────────────────────────── */

    private fun buildPalette(frames: List<Bitmap>): IntArray {
        val histogram = HashMap<Int, Int>()
        var sampled = 0
        for (frame in frames) {
            val step = max(1, (frame.width * frame.height) / 4096)
            val pixels = IntArray(frame.width * frame.height)
            frame.getPixels(pixels, 0, frame.width, 0, 0, frame.width, frame.height)
            var i = 0
            while (i < pixels.size && sampled < MAX_SAMPLE_COLORS * 4) {
                val px = pixels[i]
                if ((px ushr 24) >= TRANSPARENT_THRESHOLD) {
                    val rgb = px and 0x00FFFFFF
                    histogram[rgb] = (histogram[rgb] ?: 0) + 1
                    sampled++
                }
                i += step
            }
        }
        if (histogram.isEmpty()) return intArrayOf(0x000000)
        if (histogram.size <= 256) {
            return histogram.entries
                .sortedByDescending { it.value }
                .map { it.key }
                .toIntArray()
        }
        return medianCut(histogram)
    }

    private class Box(val colors: MutableList<Int>, val counts: Map<Int, Int>) {
        fun range(): Int {
            var rMin = 255; var rMax = 0; var gMin = 255; var gMax = 0; var bMin = 255; var bMax = 0
            for (c in colors) {
                val r = (c shr 16) and 0xFF; val g = (c shr 8) and 0xFF; val b = c and 0xFF
                if (r < rMin) rMin = r; if (r > rMax) rMax = r
                if (g < gMin) gMin = g; if (g > gMax) gMax = g
                if (b < bMin) bMin = b; if (b > bMax) bMax = b
            }
            return max(rMax - rMin, max(gMax - gMin, bMax - bMin))
        }
        fun widestChannel(): Int {
            var rMin = 255; var rMax = 0; var gMin = 255; var gMax = 0; var bMin = 255; var bMax = 0
            for (c in colors) {
                val r = (c shr 16) and 0xFF; val g = (c shr 8) and 0xFF; val b = c and 0xFF
                if (r < rMin) rMin = r; if (r > rMax) rMax = r
                if (g < gMin) gMin = g; if (g > gMax) gMax = g
                if (b < bMin) bMin = b; if (b > bMax) bMax = b
            }
            val rr = rMax - rMin; val gg = gMax - gMin; val bb = bMax - bMin
            return if (rr >= gg && rr >= bb) 16 else if (gg >= bb) 8 else 0
        }
        fun average(): Int {
            var r = 0L; var g = 0L; var b = 0L; var total = 0L
            for (c in colors) {
                val w = (counts[c] ?: 1).toLong()
                r += ((c shr 16) and 0xFF) * w; g += ((c shr 8) and 0xFF) * w; b += (c and 0xFF) * w
                total += w
            }
            if (total == 0L) return 0
            return ((r / total).toInt() shl 16) or ((g / total).toInt() shl 8) or (b / total).toInt()
        }
    }

    private fun medianCut(histogram: Map<Int, Int>): IntArray {
        val boxes = mutableListOf(Box(histogram.keys.toMutableList(), histogram))
        while (boxes.size < 256) {
            val candidate = boxes
                .filter { it.colors.size > 1 }
                .maxByOrNull { it.range() }
                ?: break
            boxes.remove(candidate)
            val channel = candidate.widestChannel()
            val sorted = candidate.colors.sortedBy { (it shr channel) and 0xFF }
            val mid = sorted.size / 2
            boxes.add(Box(sorted.subList(0, mid).toMutableList(), histogram))
            boxes.add(Box(sorted.subList(mid, sorted.size).toMutableList(), histogram))
        }
        return boxes.map { it.average() }.toIntArray()
    }

    private fun indexFrame(frame: Bitmap, lookup: Map<Int, Int>, palette: IntArray): ByteArray {
        val pixels = IntArray(frame.width * frame.height)
        frame.getPixels(pixels, 0, frame.width, 0, 0, frame.width, frame.height)
        val indices = ByteArray(pixels.size)
        for (i in pixels.indices) {
            val px = pixels[i]
            val rgb = px and 0x00FFFFFF
            indices[i] = (lookup[rgb] ?: nearest(palette, rgb)).toByte()
        }
        return indices
    }

    private fun nearest(palette: IntArray, rgb: Int): Int {
        val r = (rgb shr 16) and 0xFF; val g = (rgb shr 8) and 0xFF; val b = rgb and 0xFF
        var best = 0; var bestDistance = Int.MAX_VALUE
        for (i in palette.indices) {
            val c = palette[i]
            val dr = r - ((c shr 16) and 0xFF); val dg = g - ((c shr 8) and 0xFF); val db = b - (c and 0xFF)
            val d = dr * dr + dg * dg + db * db
            if (d < bestDistance) { bestDistance = d; best = i; if (d == 0) break }
        }
        return best
    }

    /* ── container ──────────────────────────────────────────────────────── */

    private fun paletteSizeFor(count: Int): Int {
        var size = 2
        while (size < count && size < 256) size *= 2
        return size
    }

    private fun minCodeSizeFor(paletteSize: Int): Int = when {
        paletteSize <= 2 -> 2
        paletteSize <= 4 -> 2
        paletteSize <= 16 -> 4
        paletteSize <= 64 -> 6
        else -> 8
    }

    private fun writeHeader(out: OutputStream, width: Int, height: Int, paletteSize: Int) {
        out.write("GIF89a".toByteArray(Charsets.US_ASCII))
        writeShort(out, width); writeShort(out, height)
        val sizeBits = when (paletteSize) { 2 -> 0; 4 -> 1; 8 -> 2; 16 -> 3; 32 -> 4; 64 -> 5; 128 -> 6; else -> 7 }
        out.write(0xF0 or sizeBits) // global colour table, 8-bit colour resolution
        out.write(0) // background colour index
        out.write(0) // pixel aspect ratio
    }

    private fun writePalette(out: OutputStream, palette: IntArray) {
        for (color in palette) {
            out.write((color shr 16) and 0xFF); out.write((color shr 8) and 0xFF); out.write(color and 0xFF)
        }
    }

    private fun writeLoopExtension(out: OutputStream, loop: Int) {
        out.write(0x21); out.write(0xFF); out.write(11)
        out.write("NETSCAPE2.0".toByteArray(Charsets.US_ASCII))
        out.write(3); out.write(1)
        writeShort(out, loop.coerceIn(0, 65535))
        out.write(0)
    }

    private fun writeGraphicControl(out: OutputStream, delayCs: Int) {
        out.write(0x21); out.write(0xF9); out.write(4)
        out.write(0) // no transparency, disposal unspecified
        writeShort(out, delayCs)
        out.write(0); out.write(0)
    }

    private fun writeImageDescriptor(out: OutputStream, width: Int, height: Int) {
        out.write(0x2C)
        writeShort(out, 0); writeShort(out, 0)
        writeShort(out, width); writeShort(out, height)
        out.write(0) // no local colour table
    }

    private fun writeShort(out: OutputStream, value: Int) {
        out.write(value and 0xFF); out.write((value shr 8) and 0xFF)
    }

    /* ── LZW ────────────────────────────────────────────────────────────── */

    private class LzwWriter(private val out: OutputStream, private val minCodeSize: Int) {
        private val buffer = java.io.ByteArrayOutputStream()
        private var accumulator = 0
        private var bits = 0

        fun compress(indices: ByteArray) {
            out.write(minCodeSize)
            val clearCode = 1 shl minCodeSize
            val eoiCode = clearCode + 1
            var codeSize = minCodeSize + 1
            var nextCode = eoiCode + 1
            val dictionary = HashMap<Int, Int>()

            fun flushBlock() {
                if (buffer.size() == 0) return
                out.write(buffer.size()); out.write(buffer.toByteArray()); buffer.reset()
            }

            fun emit(code: Int) {
                accumulator = accumulator or (code shl bits)
                bits += codeSize
                while (bits >= 8) {
                    buffer.write(accumulator and 0xFF)
                    accumulator = accumulator ushr 8
                    bits -= 8
                    if (buffer.size() == 255) { flushBlock() }
                }
            }
            emit(clearCode)
            if (indices.isEmpty()) { emit(eoiCode); if (bits > 0) { buffer.write(accumulator and 0xFF) }; flushBlock(); out.write(0); return }
            var prefix = indices[0].toInt() and 0xFF
            for (i in 1 until indices.size) {
                val pixel = indices[i].toInt() and 0xFF
                val key = (prefix shl 8) or pixel
                val existing = dictionary[key]
                if (existing != null) {
                    prefix = existing
                } else {
                    emit(prefix)
                    dictionary[key] = nextCode++
                    if (nextCode - 1 == (1 shl codeSize) && codeSize < 12) codeSize++
                    if (nextCode >= 4096) {
                        emit(clearCode)
                        dictionary.clear(); nextCode = eoiCode + 1; codeSize = minCodeSize + 1
                    }
                    prefix = pixel
                }
            }
            emit(prefix); emit(eoiCode)
            if (bits > 0) buffer.write(accumulator and 0xFF)
            flushBlock()
            out.write(0) // block terminator
        }
    }
}
