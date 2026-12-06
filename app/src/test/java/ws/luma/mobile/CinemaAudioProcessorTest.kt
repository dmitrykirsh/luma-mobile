package ws.luma.mobile

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import org.junit.Assert.*
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder

class CinemaAudioProcessorTest {
    private fun process(value: Short, night: Boolean, boost: Float): Short {
        val p = CinemaAudioProcessor()
        p.configure(AudioProcessor.AudioFormat(48000, 2, C.ENCODING_PCM_16BIT))
        p.flush(); p.night = night; p.boost = boost
        val input = ByteBuffer.allocateDirect(48000 * 4).order(ByteOrder.nativeOrder())
        repeat(48000 * 2) { input.putShort(value) }; input.flip()
        p.queueInput(input)
        val out = p.output.order(ByteOrder.nativeOrder())
        out.position(out.limit() - 2)
        return out.short
    }
    @Test fun untouchedAndBoosted() {
        assertEquals(4000, process(4000, false, 1f).toInt())
        assertEquals(6000, process(4000, false, 1.5f).toInt())
    }
    @Test fun boostsQuietSignalWithoutInventingSound() {
        assertTrue(process(2000, true, 1f).toInt() > 2000)
        assertEquals(0, process(0, true, 2f).toInt())
    }
    @Test fun compressesLoudSignal() {
        assertTrue(process(28000, true, 1f).toInt() < 20000)
    }
}
