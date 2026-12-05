package ws.luma.mobile

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import java.net.InetAddress
import java.net.UnknownHostException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class ReserveCdnDnsTest {
    private val primaryAddress = InetAddress.getByAddress(byteArrayOf(192.toByte(), 0, 2, 1))
    private val backupAddress = InetAddress.getByAddress(byteArrayOf(192.toByte(), 0, 2, 2))

    @Test(timeout = 3000)
    fun usesBackupWhenAndroidDnsIsStuck() {
        val blocked = CountDownLatch(1)
        try {
            val dns = ReserveCdnDns(
                system = { blocked.await(5, TimeUnit.SECONDS); listOf(primaryAddress) },
                backup = { listOf(backupAddress) }
            )
            assertEquals(listOf(backupAddress), dns.lookup("cloud2.solodcdn.com"))
        } finally {
            blocked.countDown()
        }
    }

    @Test
    fun doesNotIssueBackupRequestsForHealthyOrUnrelatedLookups() {
        val backupCalled = AtomicBoolean()
        val dns = ReserveCdnDns(
            system = { listOf(primaryAddress) },
            backup = { backupCalled.set(true); listOf(backupAddress) }
        )
        assertEquals(listOf(primaryAddress), dns.lookup("noise.cloud2.solodcdn.com"))
        assertEquals(listOf(primaryAddress), dns.lookup("example.test"))
        assertFalse(backupCalled.get())
    }

    @Test(timeout = 3000)
    fun acceptsSystemAnswerAfterBackupFailure() {
        val release = CountDownLatch(1)
        val dns = ReserveCdnDns(
            system = { release.await(5, TimeUnit.SECONDS); listOf(primaryAddress) },
            backup = { release.countDown(); throw UnknownHostException("test") }
        )
        assertEquals(listOf(primaryAddress), dns.lookup("cloud2.solodcdn.com"))
    }
}
