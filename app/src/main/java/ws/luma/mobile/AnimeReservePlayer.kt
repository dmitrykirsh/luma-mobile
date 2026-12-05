package ws.luma.mobile

import android.annotation.SuppressLint
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.text.TextUtils
import android.view.View
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/** Resolves public Kodik streams in an isolated WebView without Luma's Native bridge. */
internal class AnimeReservePlayer(
    private val root: FrameLayout,
    private val onResult: (Int, JSONObject) -> Unit
) {
    private val handler = Handler(Looper.getMainLooper())
    private val wrapper = Uri.parse("https://animeon.cc/__luma_reserve_probe")
    private val episodePath = Regex("/(?:seria|video|serial)/[0-9]+/[A-Za-z0-9_-]+/[0-9]+p")
    private val manifestPath = Regex(
        """/(?:useruploads|animetvseries)/.+/(240|360|480|720|1080|1440|2160)\.mp4:hls:manifest(?:-v[0-9]+-a[0-9]+)?\.m3u8""",
        RegexOption.IGNORE_CASE
    )
    private val script by lazy {
        root.context.assets.open("anime-reserve-probe.js").bufferedReader().use { it.readText() }
    }
    private val legacyClient by lazy {
        OkHttpClient.Builder().followRedirects(false).callTimeout(6, TimeUnit.SECONDS).build()
    }
    private var active: Probe? = null

    private class Probe(val id: Int, val page: WebView) {
        val found = AtomicBoolean(false)
        lateinit var timeout: Runnable
    }

    private fun Uri.publicHttps() = scheme == "https" && userInfo == null && (port == -1 || port == 443)

    @SuppressLint("SetJavaScriptEnabled")
    fun resolve(rawUrl: String, id: Int) {
        if (id <= 0) return
        cancel()
        val url = Uri.parse(rawUrl).buildUpon().fragment(null).build()
        if (!url.publicHttps() || url.host != "kodikplayer.com" || !episodePath.matches(url.encodedPath.orEmpty())) {
            onResult(id, error("BAD_URL"))
            return
        }
        val bootstrap = runCatching { script }.getOrElse {
            onResult(id, error("UNAVAILABLE"))
            return
        }
        val page = runCatching { WebView(root.context) }.getOrElse {
            onResult(id, error("UNAVAILABLE"))
            return
        }
        val probe = Probe(id, page)
        active = probe
        probe.timeout = Runnable { finish(probe, error("TIMEOUT")) }
        page.alpha = 0f
        page.isFocusable = false
        page.isFocusableInTouchMode = false
        page.isClickable = false
        page.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        page.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowContentAccess = false
            allowFileAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = false
            setSupportMultipleWindows(false)
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(page, false)
        val documentStart = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT) &&
            runCatching {
                WebViewCompat.addDocumentStartJavaScript(page, bootstrap, setOf("https://kodikplayer.com"))
            }.isSuccess
        page.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val uri = request.url
                if (uri == wrapper && request.isForMainFrame) return wrapperPage(url)
                if (isAdvertisement(uri)) return blocked()
                if (!request.isForMainFrame && request.method == "GET" && uri.publicHttps()) {
                    val host = uri.host.orEmpty()
                    if (host == "solodcdn.com" || host.endsWith(".solodcdn.com")) {
                        val quality = manifestPath.matchEntire(uri.encodedPath.orEmpty())?.groupValues?.get(1)?.toInt()
                        if (quality != null) {
                            if (probe.found.compareAndSet(false, true)) {
                                val result = JSONObject().put("url", uri.toString()).put("quality", quality)
                                handler.post { finish(probe, result) }
                            }
                            return blocked()
                        }
                    }
                    if (!documentStart && uri == url) return legacyPage(request, bootstrap)
                }
                return null
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                if (request.isForMainFrame) request.url != wrapper else request.url != url

            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
                if (request.url == url || request.isForMainFrame) finish(probe, error("NETWORK"))
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, failure: WebResourceError) {
                if (request.url == url || request.isForMainFrame) finish(probe, error("NETWORK"))
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                finish(probe, error("UNAVAILABLE"))
                return true
            }
        }
        root.addView(page, 0, FrameLayout.LayoutParams(607, 360))
        handler.postDelayed(probe.timeout, 12_000)
        page.loadUrl(wrapper.toString())
    }

    fun cancel(id: Int? = null, notify: Boolean = false) {
        val probe = active ?: return
        if (id != null && id != probe.id) return
        if (notify) finish(probe, error("CANCELLED")) else release(probe)
    }

    private fun finish(probe: Probe, result: JSONObject) {
        if (active !== probe) return
        release(probe)
        onResult(probe.id, result)
    }

    private fun release(probe: Probe) {
        active = null
        handler.removeCallbacks(probe.timeout)
        probe.page.stopLoading()
        root.removeView(probe.page)
        probe.page.destroy()
    }

    private fun wrapperPage(episode: Uri): WebResourceResponse {
        val url = TextUtils.htmlEncode(episode.toString())
        val html = """
            <!doctype html><meta charset="utf-8">
            <meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src https://kodikplayer.com; base-uri 'none'; form-action 'none'">
            <iframe width="607" height="360" referrerpolicy="origin" allow="autoplay"
                    sandbox="allow-scripts allow-same-origin allow-presentation" src="$url"></iframe>
        """.trimIndent()
        return WebResourceResponse("text/html", "UTF-8", html.byteInputStream())
    }

    /** Older WebViews lack the origin-restricted document-start API. Inject into the selected document only. */
    private fun legacyPage(request: WebResourceRequest, bootstrap: String): WebResourceResponse? = runCatching {
        val url = request.url.toString()
        val call = Request.Builder().url(url)
        for ((name, value) in request.requestHeaders) {
            if (!name.equals("Accept-Encoding", true) && !name.equals("Host", true)) call.header(name, value)
        }
        call.header("Referer", "https://animeon.cc/")
        legacyClient.newCall(call.build()).execute().use { response ->
            val body = response.body
            if (!response.isSuccessful || body !is okhttp3.ResponseBody || body.contentType()?.subtype != "html") return@use null
            val document = body.string()
            val endOfHead = Regex("<head(?:\\s[^>]*)?>", RegexOption.IGNORE_CASE).find(document)?.range?.last
            val index = endOfHead?.plus(1) ?: 0
            val html = document.substring(0, index) + "<script>$bootstrap</script>" + document.substring(index)
            WebResourceResponse("text/html", "UTF-8", 200, "OK", mapOf("Cache-Control" to "no-store"), html.byteInputStream())
        }
    }.getOrNull()

    // Same player-specific request rules as Luma TV. They apply only inside this disposable probe.
    private fun isAdvertisement(uri: Uri): Boolean {
        val host = uri.host ?: return false
        val path = uri.encodedPath.orEmpty()
        return when (host) {
            "s.namy.ws", "vuegenesisvue.com", "code.moviead55.ru", "mc.yandex.ru",
            "ad.mail.ru", "s2.sapfir.tv", "aj0453.top" -> true
            "kimberlite.io" -> path.startsWith("/rtb/bid/vast/")
            "ipvertnet.com" -> path.startsWith("/vast3/")
            "yandex.ru" -> path.startsWith("/ads/adfox/")
            "adx.stack.bidster.net" -> path.startsWith("/vast/")
            "a.suprion.ru" -> path.startsWith("/vast/") || path.startsWith("/static/vpaid/")
            "bid.ctv.house" -> path.startsWith("/ads/")
            "ad.moe.video" -> path.startsWith("/vast")
            "vast.ufouxbwn.com" -> path == "/vast.php"
            "franecki.net" -> path.startsWith("/assets/vendor/") && path.endsWith(".xml")
            "vidalak.com" -> path.startsWith("/api/vpaid")
            "ssp.surfy.space" -> path.startsWith("/wrap/vpaid")
            "cdn.jsdelivr.net" -> path.startsWith("/npm/yandex-metrica-watch/")
            "kodikplayer.com" -> path == "/adsbygoogle.js"
            else -> when {
                host.endsWith(".vuegenesisvue.com") || host.endsWith(".aj0453.top") -> true
                host.endsWith(".traffer.net") -> path.startsWith("/code/video-steam")
                host.endsWith(".kodikplayer.com") -> path == "/adsbygoogle.js"
                host.endsWith(".yandex.ru") -> path.startsWith("/watch/")
                else -> false
            }
        }
    }

    private fun blocked() =
        WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", mapOf("Access-Control-Allow-Origin" to "*"), "".byteInputStream())

    private fun error(code: String) = JSONObject().put("error", code)
}
