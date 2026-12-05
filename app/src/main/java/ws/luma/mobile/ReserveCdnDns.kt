package ws.luma.mobile

import okhttp3.Dns
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.dnsoverhttps.DnsOverHttps
import java.net.InetAddress
import java.net.UnknownHostException
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

/** A blocking Android DNS lookup can outlast OkHttp's call timeout. Keep this fallback limited to the reserve CDN. */
internal class ReserveCdnDns(
    private val system: (String) -> List<InetAddress> = Dns.SYSTEM::lookup,
    private val backup: (String) -> List<InetAddress> = { secureResolver.lookup(it) }
) : Dns {
    override fun lookup(hostname: String): List<InetAddress> {
        if (hostname != "solodcdn.com" && !hostname.endsWith(".solodcdn.com")) return system(hostname)

        val answers = LinkedBlockingQueue<List<InetAddress>>()
        val deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(1700)
        val primary = systemWorkers.submit { answers.offer(lookupOrEmpty(system, hostname)) }
        try {
            val preferred = answers.poll(300, TimeUnit.MILLISECONDS)
            if (!preferred.isNullOrEmpty()) return preferred

            val alternate = backupWorkers.submit { answers.offer(lookupOrEmpty(backup, hostname)) }
            try {
                repeat(if (preferred == null) 2 else 1) {
                    val remaining = deadline - System.nanoTime()
                    if (remaining <= 0) return@repeat
                    val addresses = answers.poll(remaining, TimeUnit.NANOSECONDS)
                    if (!addresses.isNullOrEmpty()) return addresses
                }
                throw UnknownHostException("No DNS answer for $hostname")
            } finally {
                alternate.cancel(true)
            }
        } catch (e: InterruptedException) {
            Thread.currentThread().interrupt()
            throw UnknownHostException("DNS lookup interrupted").apply { initCause(e) }
        } finally {
            primary.cancel(true)
        }
    }

    private fun lookupOrEmpty(resolver: (String) -> List<InetAddress>, hostname: String): List<InetAddress> =
        runCatching { resolver(hostname) }.getOrDefault(emptyList())

    private companion object {
        // A stuck system resolver must not occupy the threads that issue the HTTPS fallback.
        val systemWorkers = Executors.newFixedThreadPool(2) { Thread(it, "luma-reserve-dns").apply { isDaemon = true } }
        val backupWorkers = Executors.newFixedThreadPool(2) { Thread(it, "luma-reserve-doh").apply { isDaemon = true } }
        val secureResolver by lazy {
            DnsOverHttps.Builder()
                .client(OkHttpClient.Builder().callTimeout(1300, TimeUnit.MILLISECONDS).build())
                .url("https://cloudflare-dns.com/dns-query".toHttpUrl())
                .bootstrapDnsHosts(InetAddress.getByName("104.16.248.249"), InetAddress.getByName("104.16.249.249"))
                .build()
        }
    }
}
