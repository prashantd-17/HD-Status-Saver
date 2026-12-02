package app.hdstatussaver.plugins.statussaver

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Log
import java.io.File
import java.nio.ByteBuffer
import java.util.UUID

/**
 * Device-side video editing.
 *
 * Everything here runs on the phone's own codecs — there is no ffmpeg, no network call and no
 * licence to track beyond the platform. Three operations are real, the rest is reported as
 * unsupported rather than faked:
 *
 *  • **trim / mute** — lossless `MediaExtractor` → `MediaMuxer` copy of the selected range.
 *    Video is never re-encoded unless the user asks for a smaller file, so a trim or a mute
 *    keeps the original quality and the original audio unless muting was requested.
 *  • **compress** — `MediaCodec` decodes to a surface, a hardware encoder re-encodes at the
 *    preset's resolution and bitrate, and the untouched audio track is muxed back in
 *    afterwards. A preset that the device cannot honour raises an error instead of silently
 *    pretending, and audio is only dropped when the user muted it.
 *  • **frame capture** — `MediaMetadataRetriever` grabs the nearest frame as a JPEG.
 *
 * Input URIs are only read; the user's file is never modified or deleted.
 */
class VideoStudio(private val context: Context) {

    data class Info(
        val width: Int,
        val height: Int,
        val durationMs: Long,
        val mimeType: String,
        val hasAudio: Boolean,
        val rotation: Int,
        val sizeBytes: Long,
    )

    data class Render(
        val file: File,
        val width: Int,
        val height: Int,
        val durationMs: Long,
        val reencoded: Boolean,
    )

    private data class Target(val width: Int, val height: Int, val bitrate: Int, val frameRate: Int)

    fun info(uri: Uri): Info {
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(context, uri)
            val durationMs = retriever.longMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
            val width = retriever.intMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)
            val height = retriever.intMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)
            if (width <= 0 || height <= 0 || durationMs <= 0) {
                throw PluginFailure(ErrorCode.UNSUPPORTED_FORMAT, "No decodable video track")
            }
            val hasAudio = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes"
            val rotation = retriever.intMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)
            val mimeType = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_MIMETYPE)
                ?: "video/mp4"
            return Info(
                width = if (rotation == 90 || rotation == 270) height else width,
                height = if (rotation == 90 || rotation == 270) width else height,
                durationMs = durationMs,
                mimeType = mimeType,
                hasAudio = hasAudio,
                rotation = rotation,
                sizeBytes = sourceSize(uri),
            )
        } catch (failure: PluginFailure) {
            throw failure
        } catch (error: Exception) {
            throw PluginFailure(ErrorCode.UNSUPPORTED_FORMAT, error.message)
        } finally {
            runCatching { retriever.release() }
        }
    }

    fun captureFrame(uri: Uri, atMs: Long): Bitmap {
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(context, uri)
            val frame = retriever.getFrameAtTime(
                atMs.coerceAtLeast(0) * 1000,
                MediaMetadataRetriever.OPTION_CLOSEST_SYNC,
            ) ?: throw PluginFailure(ErrorCode.READ_FAILED, "No frame at ${atMs}ms")
            return frame
        } catch (failure: PluginFailure) {
            throw failure
        } catch (error: Exception) {
            throw PluginFailure(ErrorCode.READ_FAILED, error.message)
        } finally {
            runCatching { retriever.release() }
        }
    }

    /**
     * Renders one edit into a new temporary file. [preset] is one of
     * original | high | balanced | small; `original` only trims/mutes and never re-encodes.
     */
    fun render(uri: Uri, startMs: Long, endMs: Long, mute: Boolean, preset: String): Render {
        val media = info(uri)
        val durationUs = media.durationMs * 1000
        val startUs = (startMs.coerceAtLeast(0)) * 1000
        val endUs = if (endMs > 0) (endMs * 1000).coerceAtMost(durationUs) else durationUs
        if (endUs - startUs < MIN_DURATION_US) {
            throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Selection is shorter than 500 ms")
        }

        if (preset == PRESET_ORIGINAL) {
            val target = tempFile("trim")
            val copied = remux(uri, target, startUs, endUs, mute)
            return Render(
                file = target,
                width = copied.first,
                height = copied.second,
                durationMs = (endUs - startUs) / 1000,
                reencoded = false,
            )
        }

        val target = targetFor(media, preset)
        val videoOnly = tempFile("video")
        transcode(uri, videoOnly, startUs, endUs, target)

        val output = tempFile("render")
        if (mute || !media.hasAudio) {
            if (!videoOnly.renameTo(output)) {
                videoOnly.copyTo(output, overwrite = true)
                videoOnly.delete()
            }
        } else {
            attachAudio(videoOnly, uri, output, startUs, endUs)
            videoOnly.delete()
        }
        return Render(
            file = output,
            width = target.width,
            height = target.height,
            durationMs = (endUs - startUs) / 1000,
            reencoded = true,
        )
    }

    /* ── lossless path ──────────────────────────────────────────────────── */

    /** Copies the selected range of every track without re-encoding. Returns width/height. */
    private fun remux(source: Uri, dest: File, startUs: Long, endUs: Long, mute: Boolean): Pair<Int, Int> {
        val extractor = MediaExtractor()
        var muxer: MediaMuxer? = null
        try {
            extractor.setDataSource(context, source, null)
            val videoTrack = trackIndex(extractor, "video/")
                ?: throw PluginFailure(ErrorCode.UNSUPPORTED_FORMAT, "No video track")
            // -1 means "no audio track at all". Muting must not select or mux one, and a
            // source without audio continues as video-only instead of failing.
            val audioTrackIndex: Int = if (mute) -1 else (trackIndex(extractor, "audio/") ?: -1)

            val videoFormat = extractor.getTrackFormat(videoTrack)
            val width = videoFormat.intOr(MediaFormat.KEY_WIDTH, 0)
            val height = videoFormat.intOr(MediaFormat.KEY_HEIGHT, 0)

            muxer = MediaMuxer(dest.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            val trackMap = HashMap<Int, Int>()
            extractor.selectTrack(videoTrack)
            trackMap[videoTrack] = muxer.addTrack(videoFormat)
            if (audioTrackIndex >= 0) {
                val audioFormat = extractor.getTrackFormat(audioTrackIndex)
                extractor.selectTrack(audioTrackIndex)
                trackMap[audioTrackIndex] = muxer.addTrack(audioFormat)
            }
            muxer.start()

            extractor.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
            val buffer = ByteBuffer.allocate(SAMPLE_BUFFER_BYTES)
            val info = MediaCodec.BufferInfo()
            while (true) {
                buffer.clear()
                val size = extractor.readSampleData(buffer, 0)
                if (size < 0) break
                val sampleUs = extractor.sampleTime
                if (sampleUs >= endUs) break
                val muxTrack = trackMap[extractor.sampleTrackIndex]
                if (muxTrack != null) {
                    info.set(0, size, (sampleUs - startUs).coerceAtLeast(0), extractor.sampleFlags)
                    muxer.writeSampleData(muxTrack, buffer, info)
                }
                extractor.advance()
            }
            muxer.stop()
            return width to height
        } catch (failure: PluginFailure) {
            throw failure
        } catch (error: Exception) {
            throw PluginFailure(ErrorCode.WRITE_FAILED, "Remux failed: ${error.message}")
        } finally {
            runCatching { muxer?.release() }
            runCatching { extractor.release() }
        }
    }

    /** Muxes the already-encoded video file with the untouched audio of the source range. */
    private fun attachAudio(video: File, audioSource: Uri, dest: File, startUs: Long, endUs: Long) {
        val videoExtractor = MediaExtractor()
        val audioExtractor = MediaExtractor()
        var muxer: MediaMuxer? = null
        try {
            videoExtractor.setDataSource(video.absolutePath)
            videoExtractor.selectTrack(0)
            audioExtractor.setDataSource(context, audioSource, null)
            val audioTrack = trackIndex(audioExtractor, "audio/")
                ?: throw PluginFailure(ErrorCode.UNSUPPORTED_FORMAT, "No audio track")
            val audioFormat = audioExtractor.getTrackFormat(audioTrack)

            muxer = MediaMuxer(dest.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            val videoMuxTrack = muxer.addTrack(videoExtractor.getTrackFormat(0))
            val audioMuxTrack = muxer.addTrack(audioFormat)
            muxer.start()

            val buffer = ByteBuffer.allocate(SAMPLE_BUFFER_BYTES)
            val info = MediaCodec.BufferInfo()

            while (true) {
                buffer.clear()
                val size = videoExtractor.readSampleData(buffer, 0)
                if (size < 0) break
                info.set(0, size, videoExtractor.sampleTime.coerceAtLeast(0), videoExtractor.sampleFlags)
                muxer.writeSampleData(videoMuxTrack, buffer, info)
                videoExtractor.advance()
            }

            audioExtractor.selectTrack(audioTrack)
            audioExtractor.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
            while (true) {
                buffer.clear()
                val size = audioExtractor.readSampleData(buffer, 0)
                if (size < 0) break
                val sampleUs = audioExtractor.sampleTime
                if (sampleUs >= endUs) break
                info.set(0, size, (sampleUs - startUs).coerceAtLeast(0), audioExtractor.sampleFlags)
                muxer.writeSampleData(audioMuxTrack, buffer, info)
                audioExtractor.advance()
            }
            muxer.stop()
        } catch (failure: PluginFailure) {
            throw failure
        } catch (error: Exception) {
            throw PluginFailure(ErrorCode.WRITE_FAILED, "Audio mux failed: ${error.message}")
        } finally {
            runCatching { muxer?.release() }
            runCatching { videoExtractor.release() }
            runCatching { audioExtractor.release() }
        }
    }

    /* ── transcode path ─────────────────────────────────────────────────── */

    private fun transcode(source: Uri, dest: File, startUs: Long, endUs: Long, target: Target) {
        val extractor = MediaExtractor()
        var decoder: MediaCodec? = null
        var encoder: MediaCodec? = null
        var muxer: MediaMuxer? = null
        try {
            extractor.setDataSource(context, source, null)
            val videoTrack = trackIndex(extractor, "video/")
                ?: throw PluginFailure(ErrorCode.UNSUPPORTED_FORMAT, "No video track")
            val sourceFormat = extractor.getTrackFormat(videoTrack)
            val mime = sourceFormat.getString(MediaFormat.KEY_MIME)
                ?: throw PluginFailure(ErrorCode.UNSUPPORTED_FORMAT, "No video MIME type")

            val encoderFormat = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, target.width, target.height).apply {
                setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
                setInteger(MediaFormat.KEY_BIT_RATE, target.bitrate)
                setInteger(MediaFormat.KEY_FRAME_RATE, target.frameRate)
                setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
            }
            val newEncoder = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
            newEncoder.configure(encoderFormat, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            val surface = newEncoder.createInputSurface()
            newEncoder.start()
            encoder = newEncoder

            val newDecoder = MediaCodec.createDecoderByType(mime)
            newDecoder.configure(sourceFormat, surface, null, 0)
            newDecoder.start()
            decoder = newDecoder

            extractor.selectTrack(videoTrack)
            extractor.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)

            val newMuxer = MediaMuxer(dest.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            muxer = newMuxer
            val info = MediaCodec.BufferInfo()
            var muxTrack = -1
            var muxerStarted = false
            var inputDone = false
            var outputDone = false
            var encoderSignalled = false

            while (!outputDone) {
                if (!inputDone) {
                    val inIndex = newDecoder.dequeueInputBuffer(TIMEOUT_US)
                    if (inIndex >= 0) {
                        val inBuffer = newDecoder.getInputBuffer(inIndex) ?: ByteBuffer.allocate(0)
                        inBuffer.clear()
                        val size = extractor.readSampleData(inBuffer, 0)
                        val sampleUs = extractor.sampleTime
                        if (size < 0 || sampleUs > endUs) {
                            newDecoder.queueInputBuffer(inIndex, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            inputDone = true
                        } else {
                            newDecoder.queueInputBuffer(
                                inIndex,
                                0,
                                size,
                                (sampleUs - startUs).coerceAtLeast(0),
                                extractor.sampleFlags,
                            )
                            extractor.advance()
                        }
                    }
                    while (true) {
                        val outIndex = newDecoder.dequeueOutputBuffer(info, 0)
                        if (outIndex == MediaCodec.INFO_TRY_AGAIN_LATER) break
                        if (outIndex < 0) continue
                        val render = info.size > 0
                        newDecoder.releaseOutputBuffer(outIndex, render)
                        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) inputDone = true
                    }
                }

                while (true) {
                    val outIndex = newEncoder.dequeueOutputBuffer(info, TIMEOUT_US)
                    if (outIndex == MediaCodec.INFO_TRY_AGAIN_LATER) break
                    if (outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        muxTrack = newMuxer.addTrack(newEncoder.outputFormat)
                        newMuxer.start()
                        muxerStarted = true
                        continue
                    }
                    if (outIndex < 0) continue
                    val encoded = newEncoder.getOutputBuffer(outIndex)
                    if (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0) info.size = 0
                    if (encoded != null && info.size > 0 && muxerStarted) {
                        encoded.position(info.offset)
                        encoded.limit(info.offset + info.size)
                        newMuxer.writeSampleData(muxTrack, encoded, info)
                    }
                    newEncoder.releaseOutputBuffer(outIndex, false)
                    if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) {
                        outputDone = true
                        break
                    }
                }

                if (inputDone && !encoderSignalled && !outputDone) {
                    newEncoder.signalEndOfInputStream()
                    encoderSignalled = true
                }
                if (inputDone && !muxerStarted) break
            }

            if (muxerStarted) newMuxer.stop()
        } catch (failure: PluginFailure) {
            throw failure
        } catch (error: Exception) {
            Log.w(TAG, "Transcode failed: ${error.message}")
            throw PluginFailure(ErrorCode.UNSUPPORTED_FORMAT, "Encoder refused this video: ${error.message}")
        } finally {
            runCatching { decoder?.stop() }
            runCatching { decoder?.release() }
            runCatching { encoder?.stop() }
            runCatching { encoder?.release() }
            runCatching { muxer?.release() }
            runCatching { extractor.release() }
        }
    }

    /* ── helpers ────────────────────────────────────────────────────────── */

    private fun targetFor(media: Info, preset: String): Target {
        val scale = when (preset) {
            PRESET_HIGH -> 1.0
            PRESET_SMALL -> 0.5
            else -> 0.75
        }
        val bitrateFactor = when (preset) {
            PRESET_HIGH -> 1.0
            PRESET_SMALL -> 0.25
            else -> 0.5
        }
        val width = evenAtLeastTwo((media.width * scale).toInt())
        val height = evenAtLeastTwo((media.height * scale).toInt())
        val reference = media.width * media.height * 4
        val bitrate = ((reference * bitrateFactor).toInt()).coerceIn(MIN_BITRATE, MAX_BITRATE)
        return Target(width, height, bitrate, FRAME_RATE)
    }

    private fun evenAtLeastTwo(value: Int): Int = if (value % 2 == 0) value.coerceAtLeast(2) else (value - 1).coerceAtLeast(2)

    private fun trackIndex(extractor: MediaExtractor, prefix: String): Int? {
        for (index in 0 until extractor.trackCount) {
            val mime = extractor.getTrackFormat(index).getString(MediaFormat.KEY_MIME) ?: continue
            if (mime.startsWith(prefix)) return index
        }
        return null
    }

    private fun MediaFormat.intOr(key: String, fallback: Int): Int =
        if (containsKey(key)) getInteger(key) else fallback

    private fun MediaMetadataRetriever.intMetadata(key: Int): Int =
        extractMetadata(key)?.toIntOrNull() ?: 0

    private fun MediaMetadataRetriever.longMetadata(key: Int): Long =
        extractMetadata(key)?.toLongOrNull() ?: 0L

    private fun sourceSize(uri: Uri): Long = try {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst() && !cursor.isNull(0)) cursor.getLong(0) else 0L
        } ?: 0L
    } catch (error: Exception) {
        0L
    }

    private fun tempFile(prefix: String): File {
        val directory = File(context.cacheDir, TEMP_FOLDER)
        if (!directory.exists() && !directory.mkdirs()) {
            throw PluginFailure(ErrorCode.STORAGE_UNAVAILABLE, "No cache directory")
        }
        return File(directory, "$prefix-${UUID.randomUUID()}.mp4")
    }

    companion object {
        private const val TAG = "HdsVideoStudio"
        const val PRESET_ORIGINAL = "original"
        const val PRESET_HIGH = "high"
        const val PRESET_BALANCED = "balanced"
        const val PRESET_SMALL = "small"

        private const val TEMP_FOLDER = "studio-video"
        private const val SAMPLE_BUFFER_BYTES = 2 * 1024 * 1024
        private const val TIMEOUT_US = 10_000L
        private const val MIN_DURATION_US = 500_000L
        private const val FRAME_RATE = 30
        private const val MIN_BITRATE = 800_000
        private const val MAX_BITRATE = 16_000_000
    }
}
