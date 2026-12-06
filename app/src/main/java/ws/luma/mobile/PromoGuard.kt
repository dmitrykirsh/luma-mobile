package ws.luma.mobile

import android.net.Uri
import android.content.Context
import android.util.Log
import androidx.media3.common.C
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener
import java.io.ByteArrayOutputStream
import java.io.InterruptedIOException
import java.io.IOException
import java.security.MessageDigest

/**
 * Проверяет DASH-сегменты Lift и ищет чистую копию на CDN из манифеста.
 * Картинка распознаётся по цветовому и двоичному отпечаткам, звук — по спектральному
 * отпечатку вставки. Если чистый сегмент недоступен, плеер ждёт и пробует снова.
 * Резервный AnimeOn и остальные источники этот механизм не затрагивает.
 */
class PromoSegmentUnavailable : IOException("Clean segment unavailable")
class PromoVerificationUnavailable : IOException("Cannot verify audio segment")

// Keep the original encoded query intact: the other parameters sign the stream.
internal fun stripPromoParameter(query: String): String = query.split('&')
    .filterNot { it.substringBefore('=').equals("fckz2", ignoreCase = true) }
    .joinToString("&")

@androidx.annotation.OptIn(markerClass = [androidx.media3.common.util.UnstableApi::class])
class PromoGuardFactory(private val upstream: DataSource.Factory, context: Context) : DataSource.Factory {
    private val detector = PromoAudioDetector(context.applicationContext)
    private val videoDetector = PromoVideoDetector(context.applicationContext)
    override fun createDataSource(): DataSource = PromoGuard(upstream.createDataSource(), detector, videoDetector)
}

@androidx.annotation.OptIn(markerClass = [androidx.media3.common.util.UnstableApi::class])
class PromoGuard(private val up: DataSource, private val detector: PromoAudioDetector, private val videoDetector: PromoVideoDetector) : DataSource {
    companion object {
        /** Размеры и хэш середины известных кусков-карточек (в обоих качествах 486p и 720p они одинаковы). */
        private val KNOWN = setOf("9f683dc326", "4b3230d455", "ab7f01c03b", "4004cc8213", "44d6f1046f")
        // Fingerprints of the embedded Lift promo audio, calculated without the changing WebM header.
        private val KNOWN_AUDIO = setOf(
            "3d4a6fc35c6e92d006dc91692d57774447650ed2a5a16477fdd43933182b3a18",
            "b616d8a56abb7c4005732777f25e85be8d6d25874204fce64c8688c27f338b02",
            "6cd847c6455599645db20d96bae79610623551effc1be694a4f5799cbaedaa08",
            "cd29321612df76e637584ff52f86aef4483f61488d8ecb7d58cb3835c07a081a",
            "5f4c02c36145521b1a133d62a581f3634f59823fa4074b82cd00f18e417e1568",
            "57bd70f9bc470bfb8517b669da2985cd89cb2bb72ee3c627d6cf43df764bb786",
            "eb44df5df402faefcccf8824f54cc3acbabc4b4ff264fc1d6906959093be63f6",
            "dc4642c7d0c8ea25e82c5f8f8f63d9d4f22e0b1f5c566136eac2dd2e34d22d0a",
            "ac18844606b16c6fa67c86b8cfc41c872214a561f94d46ab102ba7e79f2c7235"
        )
        private val mediaInit = java.util.concurrent.ConcurrentHashMap<String, ByteArray>()
        @Volatile private var alternateBases: List<Uri> = emptyList()
        private val seen = HashMap<String, String>()          // «размер+хэш середины» -> адрес куска, который это впервые принёс
        @Volatile var onWait: (() -> Unit)? = null
        fun reset() { synchronized(seen) { seen.clear() }; alternateBases = emptyList(); mediaInit.clear() }
        private fun rememberManifest(data: ByteArray) {
            if (data.size > 1_000_000) return
            val text = data.toString(Charsets.UTF_8)
            val entries = Regex("<BaseURL(?:\\s[^>]*)?>([^<]+)</BaseURL>", RegexOption.IGNORE_CASE)
                .findAll(text).mapNotNull { match ->
                    val uri = Uri.parse(match.groupValues[1].trim().replace("&amp;", "&"))
                    uri.takeIf { it.scheme == "https" && !it.host.isNullOrBlank() && it.userInfo == null }
                }.distinctBy { it.host to it.path }.take(8).toList()
            if (entries.size > 1) alternateBases = entries
        }
        private fun alternates(uri: Uri): List<Uri> {
            val path = uri.path ?: return emptyList()
            val bases = alternateBases
            val current = bases.firstOrNull { it.host == uri.host && path.startsWith(it.path ?: "\u0000") } ?: return emptyList()
            val suffix = path.removePrefix(current.path ?: return emptyList())
            return bases.filter { it.host != uri.host || it.path != current.path }.map { other ->
                uri.buildUpon().scheme(other.scheme).authority(other.authority)
                    .path((other.path ?: "/") + suffix).build()
            }
        }
        private const val RETRIES = 3
        private const val WAIT_MS = 4000L

        private fun midHash(d: ByteArray): String {
            val md = MessageDigest.getInstance("MD5")
            if (d.size > 80) md.update(d, 32, d.size - 64) else md.update(d)
            return md.digest().joinToString("") { "%02x".format(it) }.take(10)
        }
        fun isPromo(url: String, d: ByteArray): Boolean {
            if (d.size > 150_000 || d.size < 1000) return false
            if (d.size > 80) {
                val sha = MessageDigest.getInstance("SHA-256")
                sha.update(d, 32, d.size - 64)
                val fingerprint = sha.digest().joinToString("") { "%02x".format(it) }
                if (fingerprint in KNOWN_AUDIO) return true
            }
            val h = midHash(d)
            if (h in KNOWN) return true
            // Silent audio packets can legitimately repeat. The audio detector
            // verifies them separately; repeated bytes alone are not evidence.
            val segmentPath = Uri.parse(url).path ?: url
            if (Regex("/[^/]+-\\d+/\\d+\\.webm$").containsMatchIn(segmentPath)) return false
            // повтор: то же содержимое (по размеру и хэшу) уже приходило под другим адресом, настоящие куски серии так не повторяются
            val key = d.size.toString() + ":" + h
            synchronized(seen) {
                val prev = seen[key]
                if (prev == null) { seen[key] = segmentPath; return false }
                return prev != segmentPath
            }
        }
    }

    private var buf: ByteArray? = null
    private var pos = 0
    private var uri: Uri? = null
    private var mine = false

    override fun addTransferListener(l: TransferListener) { up.addTransferListener(l) }

    private fun fetch(spec: DataSpec): ByteArray {
        val out = ByteArrayOutputStream()
        try {
            up.open(spec)
            val tmp = ByteArray(64 * 1024)
            while (true) { val n = up.read(tmp, 0, tmp.size); if (n == C.RESULT_END_OF_INPUT) break; out.write(tmp, 0, n) }
        } finally { try { up.close() } catch (_: Exception) {} }
        return out.toByteArray()
    }

    private fun isAd(uri: Uri, data: ByteArray): Boolean {
        if (isPromo(uri.toString(), data)) return true
        val path = uri.path ?: return false
        val isAudio = Regex("/[^/]+-\\d+/\\d+\\.webm$").containsMatchIn(path)
        val init = mediaInit[path.substringBeforeLast('/')] ?: throw PromoVerificationUnavailable()
        val start = android.os.SystemClock.elapsedRealtime()
        val matched = (if (isAudio) detector.matches(init, data) else videoDetector.matches(init, data)) ?: throw PromoVerificationUnavailable()
        if (matched) Log.i("PromoGuard", "${if (isAudio) "аудио" else "кадр"} рекламы распознано: ${uri.lastPathSegment}, ${android.os.SystemClock.elapsedRealtime()-start} мс")
        return matched
    }

    override fun open(originalSpec: DataSpec): Long {
        val query = originalSpec.uri.encodedQuery
        val cleanQuery = query?.let(::stripPromoParameter)
        val spec = if (query != cleanQuery) originalSpec.withUri(
            originalSpec.uri.buildUpon().encodedQuery(cleanQuery?.takeIf { it.isNotEmpty() }).build()
        ) else originalSpec
        val path = spec.uri.path ?: ""
        if (spec.position == 0L && spec.length == C.LENGTH_UNSET.toLong() && path.endsWith("/init.webm", true)) {
            val data = fetch(spec)
            mediaInit[path.substringBeforeLast('/')] = data
            mine = true; buf = data; pos = 0; uri = spec.uri
            return data.size.toLong()
        }
        if (spec.position == 0L && spec.length == C.LENGTH_UNSET.toLong() && path.endsWith(".mpd", true)) {
            val data = fetch(spec)
            rememberManifest(data)
            mine = true; buf = data; pos = 0; uri = spec.uri
            return data.size.toLong()
        }
        if (spec.position != 0L || spec.length != C.LENGTH_UNSET.toLong() || !Regex("/\\d+\\.webm$").containsMatchIn(path)) { mine = false; return up.open(spec) }
        mine = true
        var attempt = 0
        while (true) {
            val data = fetch(spec)
            val promo = isAd(spec.uri, data)
            if (!promo || attempt >= RETRIES) {
                if (promo) {
                    Log.i("PromoGuard", "чистый сегмент недоступен: ${spec.uri.path}")
                    throw PromoSegmentUnavailable()
                }
                buf = data; pos = 0; uri = spec.uri
                return data.size.toLong()
            }
            for (alternate in alternates(spec.uri)) {
                try {
                    val candidate = fetch(spec.withUri(alternate))
                    if (!isAd(alternate, candidate)) {
                        Log.i("PromoGuard", "чистый сегмент получен с запасного CDN: ${spec.uri.path}")
                        buf = candidate; pos = 0; uri = spec.uri
                        return candidate.size.toLong()
                    }
                } catch (e: InterruptedIOException) { throw e } catch (_: Exception) {}
            }
            attempt++
            Log.i("PromoGuard", "вместо куска пришла карточка (${data.size} Б), попытка $attempt: ${spec.uri.path}")
            if (attempt == 1) onWait?.invoke()
            try { Thread.sleep(WAIT_MS) } catch (e: InterruptedException) { Thread.currentThread().interrupt(); throw InterruptedIOException() }
        }
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
        if (!mine) return up.read(buffer, offset, length)
        val b = buf ?: return C.RESULT_END_OF_INPUT
        val left = b.size - pos
        if (left <= 0) return C.RESULT_END_OF_INPUT
        val n = minOf(length, left)
        System.arraycopy(b, pos, buffer, offset, n); pos += n
        return n
    }

    override fun getUri(): Uri? = if (mine) uri else up.uri
    override fun close() { if (mine) { buf = null; uri = null } else up.close() }
}
