package ws.luma.devices

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.SystemClock
import org.json.JSONArray
import org.json.JSONObject
import java.net.Inet4Address
import java.net.NetworkInterface
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/** Bounded by the duration of a manual discovery. No subnet scanning or automatic connections. */
@Suppress("DEPRECATION")
internal fun discover(context: Context, scan: () -> List<JSONObject>): JSONArray {
    val nsd = context.getSystemService(NsdManager::class.java)
    val mine = runCatching { NetworkInterface.getNetworkInterfaces().toList().flatMap { it.inetAddresses.toList() }.map { it.hostAddress }.toSet() }.getOrDefault(emptySet())
    val alive = AtomicBoolean(true)
    val pending = LinkedBlockingQueue<Pair<NsdServiceInfo, String>>(32)
    val result = linkedMapOf<String, JSONObject>()
    fun candidate(host: String, kind: String, name: String, src: String): JSONObject? {
        if (host in mine || !isPrivateLan(host) || result.size >= 48) return null
        return result.getOrPut(host) { JSONObject().put("name", name.take(70)).put("host", host).put("kind", kind).put("source",src) }
    }
    val registrations = mutableListOf<NsdManager.DiscoveryListener>()
    try {
        for (type in listOf("_adb-tls-pairing._tcp", "_adb-tls-connect._tcp", "_adb._tcp")) {
            val listener = object : NsdManager.DiscoveryListener {
                override fun onDiscoveryStarted(t: String) {}
                override fun onDiscoveryStopped(t: String) {}
                override fun onServiceLost(info: NsdServiceInfo) {}
                override fun onStartDiscoveryFailed(t: String, e: Int) {}
                override fun onStopDiscoveryFailed(t: String, e: Int) {}
                override fun onServiceFound(info: NsdServiceInfo) {
                    if (alive.get()) pending.offer(info to type)
                }
            }
            runCatching { nsd.discoverServices(type, NsdManager.PROTOCOL_DNS_SD, listener); registrations.add(listener) }
        }
        for (j in scan()) {
            val kind = j.optString("kind").takeIf { it in setOf("tv", "mobile", "desktop") }
                ?: when (j.optString("app")) {
                    "luma-desktop" -> "desktop"
                    "luma-mobile" -> "mobile"
                    else -> "android"
                }
            candidate(j.optString("ip"), kind, j.optString("name","Luma"), "luma")
        }
        // Older Android NSD implementations accept a single resolve at a time.
        val end = SystemClock.elapsedRealtime() + 1800
        while (pending.isNotEmpty() && SystemClock.elapsedRealtime() < end) {
            val (service,type) = pending.poll() ?: break
            val reply = LinkedBlockingQueue<NsdServiceInfo>(1)
            val listener = object : NsdManager.ResolveListener {
                override fun onResolveFailed(info: NsdServiceInfo, e: Int) { reply.offer(NsdServiceInfo()) }
                override fun onServiceResolved(info: NsdServiceInfo) { reply.offer(info) }
            }
            if (runCatching { nsd.resolveService(service, listener) }.isFailure) continue
            val info = reply.poll(700, TimeUnit.MILLISECONDS) ?: continue
            val addr = info.host as? Inet4Address ?: continue
            if (info.port !in 1..65535) continue
            val found = candidate(addr.hostAddress ?: continue, "adb", "Android · ${addr.hostAddress}", "mdns") ?: continue
            if (type.contains("pairing")) found.put("pairPort", info.port)
            else if (!found.has("port") || type.contains("tls")) found.put("port", info.port)
        }
    } finally {
        alive.set(false)
        registrations.forEach { runCatching { nsd.stopServiceDiscovery(it) } }
    }
    return JSONArray(result.values)
}

internal fun isPrivateLan(host: String): Boolean {
    val ip = host.split('.').map { it.toIntOrNull()?.takeIf { n -> n in 0..255 && it == n.toString() } ?: return false }
    return ip.size == 4 && (ip[0] == 10 || ip[0] == 192 && ip[1] == 168 || ip[0] == 172 && ip[1] in 16..31)
}
