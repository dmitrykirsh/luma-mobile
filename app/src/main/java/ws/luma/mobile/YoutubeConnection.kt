package ws.luma.mobile

import okhttp3.Dns
import java.io.Closeable
import java.io.InputStream
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Semaphore
import kotlin.concurrent.thread

/**
 * WebView sends a hostname to SOCKS, even when Android has already resolved it.
 * Resolve once in the app, then use the existing player's loopback transport with
 * an IPv4 address. HTTPS (including SNI and certificate checks) stays in WebView.
 */
internal class YoutubeConnection(port: Int, private val resolver: Dns) : Closeable {
    companion object {
        val domains = listOf("youtube.com", "youtube-nocookie.com", "googlevideo.com", "ytimg.com", "ggpht.com")
        private val request = Regex("""CONNECT ([a-z0-9.-]{1,253}):443 HTTP/1\.[01]""")
        internal fun host(line: String): String? {
            val name = request.matchEntire(line)?.groupValues?.get(1) ?: return null
            if (name.startsWith('.') || ".." in name) return null
            return name.takeIf { domains.any { name == it || name.endsWith(".$it") } }
        }
        internal fun usable(ip: InetAddress): Boolean {
            if (ip !is Inet4Address || ip.isLoopbackAddress || ip.isSiteLocalAddress || ip.isLinkLocalAddress) return false
            val first = ip.address[0].toInt() and 255
            return first in 1..223 && !(first == 100 && (ip.address[1].toInt() and 0xc0) == 64)
        }
    }

    private val loopback = InetAddress.getByName("127.0.0.1")
    private val upstream = Proxy(Proxy.Type.SOCKS, InetSocketAddress(loopback, port))
    private val listener = ServerSocket(0, 16, loopback)
    private val slots = Semaphore(16)
    private val active = ConcurrentHashMap.newKeySet<Socket>()
    private val addresses = ConcurrentHashMap<String, InetAddress>()
    val localPort get() = listener.localPort

    init {
        thread(name = "YouTube listen", isDaemon = true) {
            while (!listener.isClosed) {
                val client = runCatching { listener.accept() }.getOrNull() ?: break
                if (!slots.tryAcquire()) { client.close(); continue }
                active.add(client)
                thread(name = "YouTube response", isDaemon = true) {
                    try {
                        if (!listener.isClosed) client.use { serve(it) }
                    } catch (_: java.io.IOException) {
                        // Closing the player or navigating away cancels in-flight requests.
                    } finally {
                        runCatching { client.close() }
                        active.remove(client)
                        slots.release()
                    }
                }
            }
        }
    }

    private fun resolve(name: String): InetAddress? {
        addresses[name]?.let { return it }
        val ip = runCatching { resolver.lookup(name) }.getOrNull()?.firstOrNull(::usable)
            ?: runCatching { Dns.SYSTEM.lookup(name) }.getOrNull()?.firstOrNull(::usable)
            ?: return null
        addresses[name] = ip
        return ip
    }

    private fun destination(input: InputStream): String? {
        val header = StringBuilder()
        while (header.length < 8192) {
            val b = input.read()
            if (b < 0) return null
            header.append(b.toChar())
            if (b == 10 && header.endsWith("\r\n\r\n")) return host(header.toString().substringBefore("\r\n"))
        }
        return null
    }

    private fun serve(client: Socket) {
        client.soTimeout = 5000
        val input = client.getInputStream().buffered()
        val name = destination(input) ?: return
        val ip = resolve(name) ?: return
        Socket(upstream).use { server ->
            active.add(server)
            try {
                if (listener.isClosed) return
                server.soTimeout = 6500
                server.connect(InetSocketAddress(ip, 443), 6000)
                client.soTimeout = 90000
                server.soTimeout = 90000
                val output = client.getOutputStream()
                output.write("HTTP/1.1 200 Connection Established\r\n\r\n".toByteArray())
                thread(name = "YouTube request", isDaemon = true) {
                    try { input.copyTo(server.getOutputStream(), 16384) }
                    catch (_: java.io.IOException) {}
                    finally { runCatching { server.close() } }
                }
                server.getInputStream().copyTo(output, 32768)
            } finally { active.remove(server) }
        }
    }

    override fun close() {
        runCatching { listener.close() }
        active.forEach { runCatching { it.close() } }
    }
}
