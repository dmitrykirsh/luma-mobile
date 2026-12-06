package ws.luma.mobile

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import java.io.File
import kotlin.math.abs

/** A small colour fingerprint, not a copy of the original picture. */
class PromoVideoDetector(private val context: Context) {
    private val reference: ByteArray by lazy {
        try { context.assets.open("promo-video-fingerprint.bin").use { it.readBytes() } }
        catch (_: Exception) { ByteArray(0) }
    }
    fun matches(init: ByteArray, data: ByteArray): Boolean? {
        if (reference.size != 16 * 9 * 3 || init.isEmpty() || data.isEmpty()) return null
        val file = try { File.createTempFile("luma-video-probe-", ".webm", context.cacheDir) } catch (_: Exception) { return null }
        var reader: MediaMetadataRetriever? = null
        var source: Bitmap? = null; var scaled: Bitmap? = null
        return try {
            file.outputStream().use { it.write(init); it.write(data) }
            val retriever = MediaMetadataRetriever().also { reader = it; it.setDataSource(file.absolutePath) }
            source = retriever.getFrameAtTime(-1, MediaMetadataRetriever.OPTION_CLOSEST_SYNC) ?: return null
            scaled = Bitmap.createScaledBitmap(source, 16, 9, true)
            val pixels = IntArray(16 * 9); scaled.getPixels(pixels, 0, 16, 0, 0, 16, 9)
            matchesPixels(reference, pixels)
        } catch (_: Exception) { null }
        finally {
            if (scaled !== source) scaled?.recycle()
            source?.recycle()
            try { reader?.release() } catch (_: Exception) {}
            file.delete()
        }
    }
    companion object {
        internal fun matchesPixels(reference: ByteArray, pixels: IntArray): Boolean {
            if (reference.size != 16 * 9 * 3 || pixels.size != 16 * 9) return false
            var difference = 0L
            for (i in pixels.indices) {
                val pixel = pixels[i]
                difference += abs((pixel shr 16 and 255) - (reference[i * 3].toInt() and 255))
                difference += abs((pixel shr 8 and 255) - (reference[i * 3 + 1].toInt() and 255))
                difference += abs((pixel and 255) - (reference[i * 3 + 2].toInt() and 255))
            }
            return difference.toDouble() / reference.size < 25.0
        }
    }
}
