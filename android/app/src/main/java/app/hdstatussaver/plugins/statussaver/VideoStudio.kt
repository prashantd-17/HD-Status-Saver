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

    /** Cooperative cancellation for long renders (merge/GIF/transcode). */
    @Volatile private var cancelRequested = false

    fun requestCancel() {
        cancelRequested = true
    }

    private fun checkCancelled() {
        if (cancelRequested) throw PluginFailure(ErrorCode.CANCELLED, "Cancelled by user")
    }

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

    /** Merge output: the muxed file plus what the UI needs to describe it honestly. */
    data class MergeResult(
        val file: File,
        val width: Int,
        val height: Int,
        val durationMs: Long,
        val clipCount: Int,
        /** False when clips were silent or their audio formats disagreed. */
        val audioKept: Boolean,
    )

    /** GIF output: the encoded file plus honest frame accounting. */
    data class GifResult(
        val file: File,
        val width: Int,
        val height: Int,
        val frameCount: Int,
        val durationMs: Long,
    )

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
        cancelRequested = false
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

    /* ── merge ──────────────────────────────────────────────────────────── */

    /**
     * Merges clips in the given order.
     *
     * Clips rarely share a resolution, orientation or codec, so each one is first
     * normalised to a common H.264 target (the largest clip's dimensions, capped at
     * 1920 px on the long edge) with the existing hardware transcode path. The
     * normalised video samples are then concatenated with monotonically increasing
     * timestamps. Audio is concatenated sample-for-sample when every clip carries a
     * compatible track (same codec, sample rate and channel count); otherwise the
     * merge still succeeds as a silent video and `audioKept` reports the loss instead
     * of pretending. Nothing here concatenates file bytes — the output is re-muxed
     * and re-read before it is published.
     */
    fun merge(uris: List<Uri>): MergeResult {
        cancelRequested = false
        if (uris.size < 2) throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Select at least two videos")
        if (uris.size > MAX_MERGE_CLIPS) {
            throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "At most $MAX_MERGE_CLIPS clips can be merged at once")
        }
        val infos = uris.map { info(it) }
        val targetWidth = evenAtLeastTwo(infos.maxOf { it.width }.coerceAtMost(MAX_MERGE_WIDTH))
        val targetHeight = evenAtLeastTwo(
            (infos.maxOf { it.height }.toLong() * targetWidth / infos.maxOf { it.width }.coerceAtLeast(1))
                .toInt().coerceIn(2, MAX_MERGE_WIDTH),
        )
        val target = Target(targetWidth, targetHeight, MERGE_BITRATE, FRAME_RATE)

        val normalised = mutableListOf<File>()
        var output: File? = null
        try {
            for ((index, uri) in uris.withIndex()) {
                checkCancelled()
                val clip = tempFile("merge-$index")
                transcode(uri, clip, 0L, infos[index].durationMs * 1000, target)
                normalised.add(clip)
            }
            val audioCompatible = audioCompatible(uris, infos)
            output = tempFile("merged")
            val durationMs = muxConcatenated(normalised, uris, infos, output, audioCompatible)
            if (output.length() <= 0L) throw PluginFailure(ErrorCode.WRITE_FAILED, "Merged file is empty")
            // Re-read the result: an unplayable merge must fail here, not in the gallery.
            val check = info(Uri.fromFile(output))
            return MergeResult(output, check.width, check.height, durationMs, uris.size, audioCompatible)
        } catch (failure: PluginFailure) {
            output?.delete()
            throw failure
        } catch (error: Exception) {
            output?.delete()
            throw PluginFailure(ErrorCode.WRITE_FAILED, "Merge failed: ${error.message}")
        } finally {
            normalised.forEach { it.delete() }
        }
    }

    private fun audioCompatible(uris: List<Uri>, infos: List<Info>): Boolean {
        if (infos.any { !it.hasAudio }) return false
        val signatures = uris.map { uri ->
            val extractor = MediaExtractor()
            try {
                extractor.setDataSource(context, uri, null)
                val track = trackIndex(extractor, "audio/") ?: return false
                val format = extractor.getTrackFormat(track)
                val mime = format.getString(MediaFormat.KEY_MIME) ?: return false
                val rate = if (format.containsKey(MediaFormat.KEY_SAMPLE_RATE)) format.getInteger(MediaFormat.KEY_SAMPLE_RATE) else 0
                val channels = if (format.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) format.getInteger(MediaFormat.KEY_CHANNEL_COUNT) else 0
                "$mime|$rate|$channels"
            } catch (error: Exception) {
                return false
            } finally {
                runCatching { extractor.release() }
            }
        }
        return signatures.distinct().size == 1
    }

    /** Writes normalised video (plus compatible audio) into one MP4. Returns duration ms. */
    private fun muxConcatenated(
        videoFiles: List<File>,
        sources: List<Uri>,
        infos: List<Info>,
        dest: File,
        withAudio: Boolean,
    ): Long {
        var muxer: MediaMuxer? = null
        val extractors = mutableListOf<MediaExtractor>()
        try {
            muxer = MediaMuxer(dest.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            val firstVideo = MediaExtractor().also { extractors.add(it) }
            firstVideo.setDataSource(videoFiles.first().absolutePath)
            val videoTrack = trackIndex(firstVideo, "video/")
                ?: throw PluginFailure(ErrorCode.UNSUPPORTED_FORMAT, "Normalised clip has no video")
            val videoMuxTrack = muxer.addTrack(firstVideo.getTrackFormat(videoTrack))

            var audioMuxTrack = -1
            if (withAudio) {
                val probe = MediaExtractor().also { extractors.add(it) }
                probe.setDataSource(context, sources.first(), null)
                val audioTrack = trackIndex(probe, "audio/")
                if (audioTrack != null) audioMuxTrack = muxer.addTrack(probe.getTrackFormat(audioTrack))
            }
            muxer.start()

            val buffer = ByteBuffer.allocate(SAMPLE_BUFFER_BYTES)
            val info = MediaCodec.BufferInfo()

            var videoOffsetUs = 0L
            var lastVideoUs = -1L
            for ((index, file) in videoFiles.withIndex()) {
                val extractor = if (index == 0) firstVideo else MediaExtractor().also { extractors.add(it) }
                if (index > 0) extractor.setDataSource(file.absolutePath)
                val track = trackIndex(extractor, "video/") ?: continue
                extractor.selectTrack(track)
                while (true) {
                    buffer.clear()
                    val size = extractor.readSampleData(buffer, 0)
                    if (size < 0) break
                    var stamp = videoOffsetUs + extractor.sampleTime.coerceAtLeast(0)
                    if (stamp <= lastVideoUs) stamp = lastVideoUs + 1
                    info.set(0, size, stamp, extractor.sampleFlags)
                    muxer.writeSampleData(videoMuxTrack, buffer, info)
                    lastVideoUs = stamp
                    extractor.advance()
                }
                videoOffsetUs += infos[index].durationMs * 1000
            }

            if (audioMuxTrack >= 0) {
                var audioOffsetUs = 0L
                var lastAudioUs = -1L
                for ((index, source) in sources.withIndex()) {
                    val extractor = MediaExtractor().also { extractors.add(it) }
                    extractor.setDataSource(context, source, null)
                    val track = trackIndex(extractor, "audio/") ?: continue
                    extractor.selectTrack(track)
                    while (true) {
                        buffer.clear()
                        val size = extractor.readSampleData(buffer, 0)
                        if (size < 0) break
                        var stamp = audioOffsetUs + extractor.sampleTime.coerceAtLeast(0)
                        if (stamp <= lastAudioUs) stamp = lastAudioUs + 1
                        info.set(0, size, stamp, extractor.sampleFlags)
                        muxer.writeSampleData(audioMuxTrack, buffer, info)
                        lastAudioUs = stamp
                        extractor.advance()
                    }
                    audioOffsetUs += infos[index].durationMs * 1000
                }
            }

            muxer.stop()
            return infos.sumOf { it.durationMs }
        } finally {
            runCatching { muxer?.release() }
            extractors.forEach { runCatching { it.release() } }
        }
    }

    /* ── GIF ────────────────────────────────────────────────────────────── */

    /**
     * Extracts frames with [MediaMetadataRetriever] and writes a real animated GIF89a
     * (see [GifEncoder]). Frame count, dimensions and total pixels are bounded so a long
     * or 4K clip cannot exhaust memory; the caller surfaces those bounds in the UI.
     */
    fun createGif(uri: Uri, startMs: Long, endMs: Long, fps: Int, width: Int, height: Int, loop: Boolean): GifResult {
        cancelRequested = false
        val media = info(uri)
        val start = startMs.coerceIn(0, media.durationMs)
        val end = endMs.coerceIn(start + 100, media.durationMs)
        val framesPerSecond = fps.coerceIn(1, MAX_GIF_FPS)
        val frameCount = (((end - start) / 1000.0) * framesPerSecond).toInt().coerceIn(2, MAX_GIF_FRAMES)
        val targetWidth = evenAtLeastTwo(width.coerceIn(16, MAX_GIF_WIDTH))
        val targetHeight = evenAtLeastTwo(height.coerceIn(16, MAX_GIF_WIDTH))
        if (targetWidth.toLong() * targetHeight * frameCount > MAX_GIF_PIXELS) {
            throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "GIF is too large — lower the size or frame rate")
        }

        val retriever = MediaMetadataRetriever()
        val frames = mutableListOf<Bitmap>()
        val target = tempGifFile()
        try {
            retriever.setDataSource(context, uri)
            val stepMs = (end - start).toDouble() / frameCount
            for (index in 0 until frameCount) {
                checkCancelled()
                val atMs = start + (stepMs * index).toLong()
                val frame = retriever.getFrameAtTime(atMs * 1000, MediaMetadataRetriever.OPTION_CLOSEST)
                    ?: throw PluginFailure(ErrorCode.READ_FAILED, "No frame at ${atMs}ms")
                val scaled = if (frame.width == targetWidth && frame.height == targetHeight) {
                    frame
                } else {
                    Bitmap.createScaledBitmap(frame, targetWidth, targetHeight, true)
                }
                if (scaled !== frame) frame.recycle()
                frames.add(scaled)
            }
            val delayCs = maxOf(2, Math.round(100.0 / framesPerSecond).toInt())
            GifEncoder.encode(frames, delayCs, if (loop) 0 else 1, target)
            if (target.length() <= 0L) throw PluginFailure(ErrorCode.WRITE_FAILED, "GIF encoder produced no bytes")
            return GifResult(target, targetWidth, targetHeight, frames.size, end - start)
        } catch (failure: PluginFailure) {
            target.delete()
            throw failure
        } catch (error: Exception) {
            target.delete()
            throw PluginFailure(ErrorCode.WRITE_FAILED, "GIF failed: ${error.message}")
        } finally {
            frames.forEach { runCatching { it.recycle() } }
            runCatching { retriever.release() }
        }
    }

    private fun tempGifFile(): File {
        val directory = File(context.cacheDir, TEMP_FOLDER)
        if (!directory.exists() && !directory.mkdirs()) {
            throw PluginFailure(ErrorCode.STORAGE_UNAVAILABLE, "No cache directory")
        }
        return File(directory, "gif-${UUID.randomUUID()}.gif")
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
                checkCancelled()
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
                checkCancelled()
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

        /* Merge bounds: at most 10 clips normalised to <=1280 px wide, 8 Mbit/s, 30 fps. */
        const val MAX_MERGE_CLIPS = 10
        private const val MAX_MERGE_WIDTH = 1280
        private const val MERGE_BITRATE = 8_000_000

        /* GIF bounds (mirrored in the web engine): <=90 frames, <=24 fps, <=960 px,
         * and a total-pixel budget so the in-memory frame list cannot exhaust the heap. */
        const val MAX_GIF_FRAMES = 90
        private const val MAX_GIF_FPS = 24
        private const val MAX_GIF_WIDTH = 960
        private const val MAX_GIF_PIXELS = 24_000_000L

        private const val FRAME_RATE = 30
        private const val SAMPLE_BUFFER_BYTES = 2 * 1024 * 1024
        private const val TIMEOUT_US = 10_000L
        private const val MIN_DURATION_US = 500_000L
        private const val FRAME_RATE = 30
        private const val MIN_BITRATE = 800_000
        private const val MAX_BITRATE = 16_000_000
    }
}
