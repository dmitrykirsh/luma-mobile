package ws.luma.mobile

import org.junit.Assert.*
import org.junit.Test
import java.util.Random

class PromoAudioFingerprintTest {
    @Test fun findsShiftedNoisyReferenceAndRejectsUnrelatedAudio() {
        val rng = Random(713)
        val reference = IntArray(300) { rng.nextInt(1 shl 18) }
        val candidate = IntArray(32) { rng.nextInt(1 shl 18) }
        for (i in 0 until 12) candidate[4 + i] = reference[91 + i] xor (1 shl (i % 18))
        val active = BooleanArray(candidate.size) { true }
        assertTrue(PromoAudioDetector.matchesFrames(reference, candidate, active))
        assertFalse(PromoAudioDetector.matchesFrames(reference, candidate, BooleanArray(candidate.size)))
        repeat(30) {
            val unrelated = IntArray(40) { rng.nextInt(1 shl 18) }
            assertFalse(PromoAudioDetector.matchesFrames(reference, unrelated, BooleanArray(unrelated.size) { true }))
        }
    }
    @Test fun rejectsShortAndInvalidInput() {
        assertFalse(PromoAudioDetector.matchesFrames(IntArray(3), IntArray(8), BooleanArray(8)))
        assertFalse(PromoAudioDetector.matchesFrames(IntArray(8), IntArray(8), BooleanArray(7)))
    }
}
