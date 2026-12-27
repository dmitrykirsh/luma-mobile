package ws.luma.mobile

import android.app.Activity
import android.os.Build
import androidx.core.content.ContextCompat
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewFeature
import java.io.File
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/** Only a profile index crosses the WebView bridge. No URLs, shell input or arbitrary flags. */
internal object YoutubeProfiles {
    private val profiles = listOf(
        listOf("-d1", "-s1+s", "-s3+s", "-s6+s", "-s9+s", "-s12+s", "-s15+s", "-s20+s", "-s30+s", "-a1"),
        listOf("-d1", "-s1+s", "-d2+s", "-s3+s", "-d6+s", "-s12+s", "-d14+s", "-s20+s", "-d24+s", "-s30+s", "-a1"),
        listOf("-d1", "-s1+s", "-d3+s", "-s6+s", "-d9+s", "-s12+s", "-d15+s", "-s20+s", "-d25+s", "-s30+s", "-d35+s", "-a1")
    )

    fun arguments(index: Int): List<String>? = profiles.getOrNull(index)
}

/**
 * WebView's override is process-wide. The main thread serializes changes, including
 * across Activity recreation. A single worker owns all child processes and tunnels.
 */
internal class YoutubePlayback(private val activity: Activity, private val net: NetProxy) {
    private val owner = Any()
    val active: Boolean get() = current?.owner === owner

    fun prepare(profile: Int, report: (Boolean) -> Unit) = activity.runOnUiThread {
        if (activity.isDestroyed || activity.isFinishing) return@runOnUiThread
        val args = YoutubeProfiles.arguments(profile)
        if (args == null) {
            report(false)
            return@runOnUiThread
        }
        val session = Session(owner, ContextCompat.getMainExecutor(activity.applicationContext)) {
            if (!activity.isDestroyed && !activity.isFinishing) report(it)
        }
        current?.let { retire(it) }
        current = session
        updateOverride()
        if (current !== session) return@runOnUiThread
        worker.execute {
            try {
                if (current !== session) return@execute
                val config = start(session, args) ?: return@execute
                session.main.execute {
                    if (current === session) {
                        session.config = config
                        updateOverride()
                    }
                }
            } catch (_: Exception) {
                session.main.execute { fail(session) }
            }
        }
    }

    fun stop() = activity.runOnUiThread {
        val session = current ?: return@runOnUiThread
        if (session.owner !== owner) return@runOnUiThread
        retire(session)
        updateOverride()
    }

    private fun start(session: Session, args: List<String>): ProxyConfig? {
        val builder = if (WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE_REVERSE_BYPASS)) {
            ProxyConfig.Builder().setReverseBypassEnabled(true)
        } else error("YouTube proxy override unavailable")
        val loopback = InetAddress.getByName("127.0.0.1")
        val port = ServerSocket(0, 1, loopback).use { it.localPort }
        val helper = File(activity.applicationInfo.nativeLibraryDir, "liblumayoutubeproxy.so")
        val command = listOf(helper.absolutePath, "-i", "127.0.0.1", "-p", port.toString(), "--no-udp") + args
        if (current !== session) return null
        val child = ProcessBuilder(command).redirectErrorStream(true).start()
        session.child = child
        // Drain output without persisting playback data in the app cache.
        thread(name = "YouTube output", isDaemon = true) {
            runCatching {
                child.inputStream.use { input ->
                    val buffer = ByteArray(4096)
                    while (input.read(buffer) != -1) { /* discard */ }
                }
            }
        }
        var available = false
        for (attempt in 0 until 20) {
            if (current !== session) return null
            check(child.running())
            try {
                Socket().use { it.connect(InetSocketAddress(loopback, port), 200) }
                available = true
                break
            } catch (_: java.io.IOException) { Thread.sleep(100) }
        }
        check(available && child.running())
        if (current !== session) return null
        var connection = net.youtubeConnection(port)
        session.connection = connection
        // Never reuse the previous WebView proxy endpoint, even if Android
        // immediately recycles the listener port. No cookies or cache are cleared.
        if (connection.localPort == lastPort) {
            val duplicate = connection
            connection = net.youtubeConnection(port)
            session.connection = connection
            duplicate.close()
        }
        lastPort = connection.localPort
        builder.addProxyRule("http://127.0.0.1:$lastPort")
        YoutubeConnection.domains.forEach { builder.addBypassRule(it); builder.addBypassRule("*.$it") }
        return builder.build()
    }

    private class Session(val owner: Any, val main: Executor, val report: (Boolean) -> Unit) {
        val token = Any()
        var config: ProxyConfig? = null
        // Worker only.
        var child: Process? = null
        var connection: YoutubeConnection? = null
    }

    private companion object {
        val worker = Executors.newSingleThreadExecutor { Thread(it, "YouTube session") }
        private var lastPort = 0
        @Volatile private var current: Session? = null
        private var applied: Any? = null
        private var executor: Executor? = null
        private var changing = false

        private fun Process.running(): Boolean =
            try { exitValue(); false } catch (_: IllegalThreadStateException) { true }

        private fun retire(session: Session) {
            current = null
            worker.execute {
                runCatching { session.connection?.close() }
                session.connection = null
                session.child?.let { child ->
                    runCatching {
                        child.destroy()
                        if (Build.VERSION.SDK_INT >= 26 && !child.waitFor(250, TimeUnit.MILLISECONDS)) {
                            child.destroyForcibly()
                        }
                    }
                }
                session.child = null
            }
        }

        private fun fail(session: Session) {
            if (session !== current) return
            retire(session)
            session.report(false)
        }

        // A queued clear must finish before the next set. A late set for an
        // abandoned request must be cleared without notifying the new player.
        private fun updateOverride() {
            if (changing) return
            val wanted = current
            if (applied === wanted?.token) return
            try {
                val controller = if (WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE)) {
                    ProxyController.getInstance()
                } else {
                    if (wanted != null) fail(wanted)
                    return
                }
                if (applied != null) {
                    changing = true
                    controller.clearProxyOverride(checkNotNull(executor)) {
                        applied = null
                        executor = null
                        changing = false
                        updateOverride()
                    }
                } else if (wanted != null) {
                    val config = wanted.config ?: return
                    changing = true
                    controller.setProxyOverride(config, wanted.main) {
                        applied = wanted.token
                        executor = wanted.main
                        changing = false
                        if (current === wanted) wanted.report(true)
                        else updateOverride()
                    }
                }
            } catch (_: Exception) {
                changing = false
                if (wanted != null) fail(wanted)
            }
        }
    }
}
