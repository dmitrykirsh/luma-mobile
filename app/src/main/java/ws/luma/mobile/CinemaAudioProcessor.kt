package ws.luma.mobile

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sqrt

/** Optional linked-channel dynamic range compression and bounded output gain. */
@UnstableApi
class CinemaAudioProcessor : BaseAudioProcessor() {
    @Volatile var night = false
    @Volatile var boost = 1f
    private var envelope = 0f
    private var attack = 0f
    private var release = 0f
    private var energy = 0f
    private var autoGain = 1f
    private var rmsCoeff = 0f
    private var gainDownCoeff = 0f
    private var gainUpCoeff = 0f
    override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
        if (inputAudioFormat.encoding != C.ENCODING_PCM_16BIT) throw AudioProcessor.UnhandledAudioFormatException(inputAudioFormat)
        attack = exp(-1.0 / (inputAudioFormat.sampleRate * 0.006)).toFloat()
        release = exp(-1.0 / (inputAudioFormat.sampleRate * 0.35)).toFloat()
        rmsCoeff = exp(-1.0 / (inputAudioFormat.sampleRate * 0.8)).toFloat()
        gainDownCoeff = exp(-1.0 / (inputAudioFormat.sampleRate * 0.35)).toFloat()
        gainUpCoeff = exp(-1.0 / (inputAudioFormat.sampleRate * 5.0)).toFloat()
        return inputAudioFormat
    }
    override fun queueInput(inputBuffer: ByteBuffer) {
        val channels = inputAudioFormat.channelCount
        val frames = inputBuffer.remaining() / (channels * 2)
        val output = replaceOutputBuffer(frames * channels * 2)
        val samples = ShortArray(channels)
        for (frame in 0 until frames) {
            var peak = 0f
            var square = 0f
            for (ch in 0 until channels) { val sample = inputBuffer.short; samples[ch] = sample; val amp = sample.toInt() / 32768f; peak = max(peak, abs(amp)); square += amp * amp }
            val coeff = if (peak > envelope) attack else release
            envelope = coeff * envelope + (1f - coeff) * peak
            energy = rmsCoeff * energy + (1f - rmsCoeff) * (square / channels)
            if (night) {
                val rms = sqrt(energy)
                // Ignore near-silence so pauses and background hiss do not drive gain up.
                if (rms > 0.008f) {
                    val target = (0.12f / rms).coerceIn(0.5f, 2.0f)
                    val gainCoeff = if (target < autoGain) gainDownCoeff else gainUpCoeff
                    autoGain = gainCoeff * autoGain + (1f - gainCoeff) * target
                }
            } else autoGain = 1f
            val threshold = 0.16f
            val compression = if (night && envelope > threshold) (threshold / envelope).toDouble().pow(0.67).toFloat() else 1f
            val multiplier = boost.coerceIn(1f, 2f) * (if (night) 1.35f * compression * autoGain else 1f)
            for (sample in samples) output.putShort((sample * multiplier).toInt().coerceIn(-32768,32767).toShort())
        }
        output.flip()
    }
    override fun onFlush() { envelope = 0f; energy = 0f; autoGain = 1f }
}
