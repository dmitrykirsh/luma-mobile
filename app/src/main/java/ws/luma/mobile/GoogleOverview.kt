package ws.luma.mobile

import android.annotation.SuppressLint
import android.app.Activity
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.View
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import org.json.JSONObject
import org.json.JSONArray

internal class GoogleOverview(
    private val activity: Activity,
    private val container: FrameLayout,
    private val onResult: (Int, JSONObject) -> Unit
) {
    private val handler = Handler(Looper.getMainLooper())
    private val reader by lazy {
        activity.assets.open("google-overview-page.js").bufferedReader().use { it.readText() }
    }
    private var current: Request? = null

    private class Request(val id: Int, val page: WebView) {
        var heading = false
        var text = false
        var previous = ""
        var fallback = JSONArray()
        lateinit var timeout: Runnable
        lateinit var poll: Runnable
    }

    private fun isSearch(uri: Uri): Boolean =
        uri.scheme == "https" && uri.host == "www.google.com" && uri.path == "/search"

    @SuppressLint("SetJavaScriptEnabled")
    fun search(id: Int, input: String) {
        cancel()
        val query = input.trim()
        if (query.length !in 2..500) {
            onResult(id, error("BAD_QUERY"))
            return
        }
        val script = try { reader } catch (_: Exception) {
            onResult(id, error("NETWORK"))
            return
        }
        val page = try { WebView(activity) } catch (_: RuntimeException) {
            onResult(id, error("NETWORK"))
            return
        }
        val request = Request(id, page)
        current = request
        request.timeout = Runnable {
            if (!request.heading && request.fallback.length() > 0) {
                finish(request, JSONObject().put("provider", "Google Search").put("source", "results").put("candidates", request.fallback))
                return@Runnable
            }
            val reason = when {
                request.text -> "NO_FILMS"
                request.heading -> "GOOGLE_UNREADABLE"
                else -> "NO_OVERVIEW"
            }
            finish(request, error(reason))
        }
        request.poll = Runnable {
            if (current !== request) return@Runnable
            if (!isSearch(Uri.parse(page.url ?: ""))) {
                handler.postDelayed(request.poll, 400L)
                return@Runnable
            }
            page.evaluateJavascript(script) { encoded ->
                if (current !== request) return@evaluateJavascript
                val result = try { JSONObject(encoded ?: "") } catch (_: Exception) { null }
                if (result?.optBoolean("blocked") == true) {
                    finish(request, error("GOOGLE_UNAVAILABLE"))
                    return@evaluateJavascript
                }
                request.heading = request.heading || result?.optBoolean("present") == true
                request.text = request.text || result?.optBoolean("text") == true
                val candidates = result?.optJSONArray("candidates")
                if (result?.optBoolean("present") == false && candidates != null) request.fallback = candidates
                val films = result?.optJSONArray("films")
                val usable = if (films != null && films.length() in 1..12) "films" to films else if (result?.optBoolean("present") == true && candidates != null && candidates.length() in 1..8) "candidates" to candidates else null
                if (usable != null) {
                    val signature = usable.first + usable.second.toString()
                    if (request.previous == signature) {
                        finish(request, JSONObject().put("provider", "Google Search").put(usable.first, usable.second))
                        return@evaluateJavascript
                    }
                    request.previous = signature
                } else {
                    request.previous = ""
                }
                handler.postDelayed(request.poll, 400L)
            }
        }

        val chromium = Regex("Chrome/[0-9.]+").find(page.settings.userAgentString)?.value
        page.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            useWideViewPort = true
            if (chromium != null) {
                userAgentString = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) $chromium Safari/537.36"
            }
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(page, false)
        page.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        page.alpha = 0f
        page.isFocusable = false
        page.isFocusableInTouchMode = false
        page.isClickable = false
        page.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) = request.deny()
        }
        page.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, navigation: WebResourceRequest): Boolean {
                if (!navigation.isForMainFrame || isSearch(navigation.url)) return false
                finish(request, error("GOOGLE_UNAVAILABLE"))
                return true
            }

            override fun onReceivedHttpError(view: WebView, navigation: WebResourceRequest, response: WebResourceResponse) {
                if (!navigation.isForMainFrame) return
                val reason = when (response.statusCode) {
                    403, 429, 503 -> "GOOGLE_UNAVAILABLE"
                    else -> "NETWORK"
                }
                finish(request, error(reason))
            }

            override fun onReceivedError(view: WebView, navigation: WebResourceRequest, error: WebResourceError) {
                if (navigation.isForMainFrame) finish(request, this@GoogleOverview.error("NETWORK"))
            }

            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                finish(request, error("NETWORK"))
                return true
            }
        }
        // The page gets an actual viewport but stays behind the application's WebView.
        container.addView(page, 0, FrameLayout.LayoutParams(1280, 900))
        val url = Uri.parse("https://www.google.com/search").buildUpon()
            .appendQueryParameter("q", query)
            .appendQueryParameter("hl", "ru")
            .appendQueryParameter("gl", "ru")
            .build()
        handler.postDelayed(request.timeout, 18_000L)
        handler.postDelayed(request.poll, 500L)
        page.loadUrl(url.toString())
    }

    fun cancel(id: Int? = null) {
        val request = current ?: return
        if (id != null && id != request.id) return
        current = null
        handler.removeCallbacks(request.poll)
        handler.removeCallbacks(request.timeout)
        request.page.stopLoading()
        container.removeView(request.page)
        request.page.destroy()
    }

    private fun finish(request: Request, result: JSONObject) {
        if (current !== request) return
        cancel(request.id)
        onResult(request.id, result)
    }

    private fun error(code: String) = JSONObject().put("error", code)
}
