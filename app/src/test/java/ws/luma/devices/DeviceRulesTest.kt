package ws.luma.devices

import org.junit.Assert.*
import org.junit.Test

class DeviceRulesTest {
    @Test fun onlyLanTargets() {
        for (ip in listOf("127.0.0.1","0.0.0.0","10.01.0.1","8.8.8.8","172.32.0.1","10.0.0.256","10.1.1.1:5555","localhost","10.0.0.1\n")) assertFalse(ip, isPrivateLan(ip))
        for (ip in listOf("192.168.10.2","172.16.0.1","172.31.0.2","10.3.2.1")) assertTrue(ip, isPrivateLan(ip))
    }
    @Test fun noSilentDowngrade() {
        assertTrue(newerVersion("1.2.12","1.2.9"))
        assertFalse(newerVersion("0.6.6","0.6.7"))
        assertFalse(newerVersion("0.6.7","0.6.7"))
        assertFalse(newerVersion("0.6.8","0.6.7-beta"))
    }
    @Test fun ownerRoleWinsOverGoogleActivity() {
        val role = "user_id=0\n   roles=[\nname=android.app.role.HOME\nfallback_enabled=true\nholders=ws.luma.launcher\n}\nuser_id=10\n"
        val google = "com.google.android.apps.tv.launcherx/.home.HomeActivity"
        assertEquals(true, homeRole(role, google))
        assertEquals(false, homeRole(role.replace("ws.luma.launcher", "ws.luma.launcher.demo"), google))
        assertNull(homeRole("", google))
        assertEquals(true, homeRole("", "ws.luma.launcher/.MainActivity"))
    }
    @Test fun serviceMatchesExactComponent() {
        assertEquals(true, activeService("other/.A:ws.luma.launcher/ws.luma.launcher.HomeKeyService"))
        assertEquals(true, activeService("ws.luma.launcher/.HomeKeyService"))
        assertEquals(false, activeService("ws.luma.launcher.debug/.HomeKeyService"))
        assertNull(activeService(""))
    }
    @Test fun protectForeground() {
        val raw = "mCurrentFocus=Window{ee12c0 u0 com.google.android.apps.tv.dreamx/android.service.dreams.DreamActivity}"
        assertEquals(false, isBusy(foregroundPackage(raw)))
        assertEquals(true, isBusy("ws.luma.tv"))
        assertEquals(true, isBusy("com.google.android.youtube.tv"))
        assertNull(isBusy(foregroundPackage("mCurrentFocus=null")))
        assertEquals(false,isBusy("ws.luma.launcher"))
    }
}
