package ws.luma.mobile

import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.os.SystemClock
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.sin

/** Matches a compact spectral fingerprint of the known in-stream Lift promo.
 * The reference contains only quantised band comparisons, not playable audio. */
class PromoAudioDetector(private val context: Context) {
    private val reference: IntArray by lazy {
        try {
            val bytes = context.assets.open("promo-audio-fingerprints.bin").use { it.readBytes() }
            val b = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
            IntArray(bytes.size / 4) { b.int }
        } catch (_: Exception) { IntArray(0) }
    }
    private val window = DoubleArray(512) { .5 - .5 * cos(2 * PI * it / 511) }
    private val edges = DoubleArray(20) { 70.0 * (3900.0 / 70.0).pow(it / 19.0) }
    private val reverse = IntArray(512) { Integer.reverse(it) ushr 23 }
    private val cosines = DoubleArray(256) { cos(-2 * PI * it / 512) }
    private val sines = DoubleArray(256) { sin(-2 * PI * it / 512) }

    fun matches(init: ByteArray, data: ByteArray): Boolean? {
        if (reference.isEmpty() || init.isEmpty() || data.isEmpty()) return null
        val file = try { File.createTempFile("luma-audio-probe-", ".webm", context.cacheDir) } catch (_: Exception) { return null }
        var extractor: MediaExtractor? = null
        var decoder: MediaCodec? = null
        return try {
            file.outputStream().use { it.write(init); it.write(data) }
            val ex = MediaExtractor().also { extractor = it; it.setDataSource(file.absolutePath) }
            val track = (0 until ex.trackCount).firstOrNull { ex.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true } ?: return null
            ex.selectTrack(track)
            val format = ex.getTrackFormat(track)
            val mime = format.getString(MediaFormat.KEY_MIME) ?: return null
            var channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT).coerceIn(1, 8)
            var rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
            if (rate < 8000 || rate % 8000 != 0) return null
            var step = rate / 8000
            val codec = MediaCodec.createDecoderByType(mime).also { decoder = it; it.configure(format, null, null, 0); it.start() }
            val info = MediaCodec.BufferInfo()
            val pcm = FloatArray(8 * 8000)
            var pcmLength = 0; var downCount = 0; var downSum = 0f
            var sentEnd = false; var ended = false; var checkedEarly = false
            val deadline = SystemClock.elapsedRealtime() + 2500
            while (!ended && SystemClock.elapsedRealtime() < deadline && pcmLength < pcm.size) {
                var progressed = false
                if (!sentEnd) {
                    val inputIndex = codec.dequeueInputBuffer(0)
                    if (inputIndex >= 0) {
                        progressed = true
                        val input = codec.getInputBuffer(inputIndex) ?: return null
                        input.clear()
                        val size = ex.readSampleData(input, 0)
                        if (size < 0) { codec.queueInputBuffer(inputIndex, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); sentEnd = true }
                        else { codec.queueInputBuffer(inputIndex, 0, size, ex.sampleTime.coerceAtLeast(0), 0); ex.advance() }
                    }
                }
                val outputIndex = codec.dequeueOutputBuffer(info, 0)
                if (outputIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    progressed = true
                    val f = codec.outputFormat
                    channels = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT).coerceIn(1, 8)
                    rate = f.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                    if (rate < 8000 || rate % 8000 != 0) return null
                    step = rate / 8000
                    if (f.containsKey(MediaFormat.KEY_PCM_ENCODING) && f.getInteger(MediaFormat.KEY_PCM_ENCODING) != android.media.AudioFormat.ENCODING_PCM_16BIT) return null
                } else if (outputIndex >= 0) {
                    progressed = true
                    val out = codec.getOutputBuffer(outputIndex)
                    if (out != null && info.size > 0) {
                        out.position(info.offset); out.limit(info.offset + info.size); out.order(ByteOrder.LITTLE_ENDIAN)
                        while (out.remaining() >= channels * 2 && pcmLength < pcm.size) {
                            var sum = 0f
                            repeat(channels) { sum += out.short / 32768f }
                            downSum += sum / channels; downCount++
                            if (downCount == step) { pcm[pcmLength++] = downSum / step; downCount = 0; downSum = 0f }
                        }
                    }
                    ended = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
                    codec.releaseOutputBuffer(outputIndex, false)
                    if (!checkedEarly && pcmLength >= 16000) {
                        checkedEarly = true
                        if (matchSamples(pcm, pcmLength)) return true
                    }
                }
                if (!progressed) Thread.sleep(1)
            }
            if (!ended || pcmLength < 512 + 7 * 256) null else matchSamples(pcm, pcmLength)
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            throw java.io.InterruptedIOException("Audio verification interrupted")
        } catch (_: Exception) { null }
        finally {
            try { decoder?.stop() } catch (_: Exception) {}
            try { decoder?.release() } catch (_: Exception) {}
            try { extractor?.release() } catch (_: Exception) {}
            file.delete()
        }
    }

    private fun matchSamples(pcm: FloatArray, length: Int): Boolean {
        val count = 1 + (length - 512) / 256
        val fingerprints = IntArray(count); val active = BooleanArray(count)
        val real = DoubleArray(512); val imag = DoubleArray(512); val bands = DoubleArray(19)
        for (frame in 0 until count) {
            val start = frame * 256; var energy = 0.0
            for (i in 0 until 512) { val sample = pcm[start + i].toDouble(); energy += sample * sample; real[reverse[i]] = sample * window[i]; imag[reverse[i]] = 0.0 }
            active[frame] = energy / 512 > 1e-7
            var size = 2
            while (size <= 512) {
                val half = size / 2; val stride = 512 / size
                for (base in 0 until 512 step size) for (j in 0 until half) {
                    val k = j * stride; val a = base + j; val b = a + half
                    val tr = cosines[k] * real[b] - sines[k] * imag[b]; val ti = cosines[k] * imag[b] + sines[k] * real[b]
                    real[b] = real[a] - tr; imag[b] = imag[a] - ti; real[a] += tr; imag[a] += ti
                }
                size *= 2
            }
            java.util.Arrays.fill(bands, 0.0)
            for (i in 0..256) {
                val frequency = i * 8000.0 / 512
                for (band in 0 until 19) if (frequency >= edges[band] && frequency < edges[band + 1]) { bands[band] += real[i] * real[i] + imag[i] * imag[i]; break }
            }
            var bits = 0
            for (band in 0 until 18) if (bands[band + 1] >= bands[band]) bits = bits or (1 shl band)
            fingerprints[frame] = bits
        }
        return matchesFrames(reference, fingerprints, active)
    }

    companion object {
        internal fun matchesFrames(reference: IntArray, fingerprints: IntArray, active: BooleanArray): Boolean {
            val count = fingerprints.size
            if (reference.size < 8 || count < 8 || active.size != count) return false
            for (offset in 0..(count - 8) step 4) {
                var activeCount = 0
                for (i in 0 until 8) if (active[offset + i] && Integer.bitCount(fingerprints[offset + i]) in 2..16) activeCount++
                if (activeCount < 6) continue
                for (ref in 0..(reference.size - 8)) {
                    var distance = 0
                    for (i in 0 until 8) { distance += Integer.bitCount(fingerprints[offset + i] xor reference[ref + i]); if (distance > 16) break }
                    if (distance <= 16) return true
                }
            }
            return false
        }
    }
}
