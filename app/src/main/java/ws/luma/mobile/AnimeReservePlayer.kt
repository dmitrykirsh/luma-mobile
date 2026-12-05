package ws.luma.mobile

import android.annotation.SuppressLint
import android.graphics.Color
import android.net.Uri
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/** Public AnimeOn reserve embeds run without access to Luma's Native bridge. */
internal class AnimeReservePlayer(
    private val root: FrameLayout,
    private val loader: WebViewAssetLoader,
    private val setPlayerMode: (Boolean) -> Unit,
    private val event: (Int, JSONObject) -> Unit
) {
    private val origin = "https://liftw.ws"
    private val wrapper = "/anime-reserve.html"
    private val assets = setOf(wrapper, "/anime-reserve.js")
    private var browser: WebView? = null
    private var token = 0

    private fun isKodik(url: Uri) = url.scheme == "https" && url.host == "kodikplayer.com" && url.userInfo == null &&
        (url.port == -1 || url.port == 443)

    @SuppressLint("SetJavaScriptEnabled")
    fun open(rawUrl: String, title: String, offset: Int, request: Int) {
        val url = Uri.parse(rawUrl)
        if (request <= 0 || !isKodik(url) || url.path?.matches(Regex("/(?:seria|video|serial)/[0-9]+/[A-Za-z0-9_-]+/[0-9]+p")) != true) {
            event(request, JSONObject().put("state", "closed"))
            return
        }
        close()
        val view = WebView(root.context)
        browser = view
        token = request
        view.setBackgroundColor(Color.BLACK)
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mediaPlaybackRequiresUserGesture = true
            setSupportMultipleWindows(false)
        }
        view.webChromeClient = WebChromeClient()
        view.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val uri = request.url
                return if (uri.scheme == "https" && uri.host == "liftw.ws" && uri.path in assets) loader.shouldInterceptRequest(uri) else null
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                if (request.isForMainFrame && uri.toString() == "luma-reserve://close") {
                    close()
                    return true
                }
                if (request.isForMainFrame) return uri.scheme != "https" || uri.host != "liftw.ws" || uri.path != wrapper
                return !isKodik(uri)
            }

            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, errorResponse: WebResourceResponse) {
                if (browser === view && request.url == url) view.evaluateJavascript("window.reserveFailed?.()", null)
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: android.webkit.WebResourceError) {
                if (browser === view && request.url == url) view.evaluateJavascript("window.reserveFailed?.()", null)
            }
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(view, "LumaAnimeReserve", setOf(origin)) { _, message, source, isMainFrame, _ ->
                if (!isMainFrame || source.toString() != origin || browser !== view || token != request) return@addWebMessageListener
                val data = runCatching { JSONObject(message.data.orEmpty()) }.getOrNull() ?: return@addWebMessageListener
                when (data.optString("state")) {
                    "close" -> close()
                    "progress" -> {
                        val time = data.optDouble("time")
                        val duration = data.optDouble("duration")
                        if (time >= 0 && duration in 1.0..86400.0 && time <= duration + 2) event(request, data)
                    }
                }
            }
        }
        setPlayerMode(true)
        root.addView(view, FrameLayout.LayoutParams(-1, -1))
        view.loadUrl(Uri.parse(origin + wrapper).buildUpon()
            .encodedFragment(Uri.Builder().appendQueryParameter("src", url.toString())
                .appendQueryParameter("title", title.take(160)).appendQueryParameter("offset", offset.coerceIn(0, 86400).toString())
                .build().encodedQuery.orEmpty()).build().toString())
    }

    fun pause() { browser?.evaluateJavascript("window.reservePause?.()", null) }

    fun close(notify: Boolean = true): Boolean {
        val view = browser ?: return false
        val request = token
        browser = null
        token = 0
        view.stopLoading()
        root.removeView(view)
        view.destroy()
        setPlayerMode(false)
        if (notify) event(request, JSONObject().put("state", "closed"))
        return true
    }
}
