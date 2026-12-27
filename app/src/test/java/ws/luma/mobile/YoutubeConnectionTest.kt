package ws.luma.mobile

import org.junit.Assert.*
import org.junit.Test
import java.net.InetAddress

class YoutubeConnectionTest {
    @Test fun onlyPlayerHostsAndHttps() {
        for (domain in YoutubeConnection.domains) {
            assertEquals(domain, YoutubeConnection.host("CONNECT $domain:443 HTTP/1.1"))
            assertEquals("a.b.$domain", YoutubeConnection.host("CONNECT a.b.$domain:443 HTTP/1.0"))
            assertNull(YoutubeConnection.host("CONNECT other$domain:443 HTTP/1.1"))
            assertNull(YoutubeConnection.host("CONNECT $domain.example.org:443 HTTP/1.1"))
            assertNull(YoutubeConnection.host("CONNECT $domain:80 HTTP/1.1"))
        }
        assertNull(YoutubeConnection.host("GET / HTTP/1.1"))
        assertNull(YoutubeConnection.host("CONNECT 127.0.0.1:443 HTTP/1.1"))
    }

    @Test fun rejectLocalDnsAnswers() {
        for (ip in listOf("127.0.0.1","0.0.0.0","10.0.0.1","172.16.0.1","192.168.1.1","169.254.1.1","100.65.0.2","224.2.3.4","::1")) {
            assertFalse(ip, YoutubeConnection.usable(InetAddress.getByName(ip)))
        }
        assertTrue(YoutubeConnection.usable(InetAddress.getByName("142.251.14.190")))
    }
}
