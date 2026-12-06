package ws.luma.mobile

import org.junit.Assert.*
import org.junit.Test

class PromoVideoFingerprintTest {
    @Test fun acceptsSmallEncodingChangesAndRejectsDifferentFrame() {
        val reference = ByteArray(16 * 9 * 3) { (50 + it % 120).toByte() }
        val close = IntArray(16 * 9) { i ->
            val r = (reference[i * 3].toInt() and 255) + 5
            val g = (reference[i * 3 + 1].toInt() and 255) + 5
            val b = (reference[i * 3 + 2].toInt() and 255) + 5
            (r shl 16) or (g shl 8) or b
        }
        assertTrue(PromoVideoDetector.matchesPixels(reference, close))
        assertFalse(PromoVideoDetector.matchesPixels(reference, IntArray(16 * 9) { 0xffffff }))
        assertFalse(PromoVideoDetector.matchesPixels(ByteArray(3), close))
    }
}
