package ws.luma.devices

import android.accessibilityservice.AccessibilityServiceInfo
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.view.accessibility.AccessibilityManager
import org.json.JSONObject

internal const val LAUNCHER = "ws.luma.launcher"
internal const val HOME_SERVICE = "$LAUNCHER.HomeKeyService"
internal val managed = listOf(Product.TV, Product.LAUNCHER)

internal data class Installed(val version: String, val code: Long)
internal data class TvState(
    val id: String, val name: String, val sdk: Int, val abis: Set<String>,
    val packages: Map<Product, Installed>, val home: Boolean?, val service: Boolean?,
    val restricted: Boolean?, val foreground: String?, val watch: Boolean?,
    val host: String? = null, val freeBytes: Long? = null
) {
    fun json() = JSONObject().apply {
        put("id", id); put("name", name); put("sdk", sdk)
        put("host", host); put("foreground", foreground)
        put("home", home ?: JSONObject.NULL); put("service", service ?: JSONObject.NULL)
        put("restricted", restricted ?: JSONObject.NULL); put("watch", watch ?: JSONObject.NULL)
        for (app in managed) {
            put(app.key, packages[app]?.version ?: JSONObject.NULL)
            put(app.key + "Code", packages[app]?.code ?: 0L)
        }
    }

    fun idle() {
        ensure(watch == false, "BUSY", "Перейдите на главный экран телевизора и повторите проверку. Просмотр не прервётся.")
    }

    companion object {
        @Suppress("DEPRECATION")
        fun local(context: Context): TvState {
            val pm = context.packageManager
            val installed = managed.mapNotNull { app ->
                try {
                    val info = pm.getPackageInfo(app.pkg, 0)
                    app to Installed(info.versionName ?: "?", if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong())
                } catch (_: PackageManager.NameNotFoundException) { null }
            }.toMap()
            val active = context.getSystemService(AccessibilityManager::class.java)
                ?.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
                ?.any { ComponentName.unflattenFromString(it.id) == ComponentName(LAUNCHER, HOME_SERVICE) }
            val handler = pm.resolveActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DEFAULT_ONLY)
                ?.activityInfo?.packageName
            // Some OEMs resolve HOME to their own launcher regardless of the role holder.
            val selected = when {
                Product.LAUNCHER !in installed -> false
                handler == LAUNCHER -> true
                else -> null
            }
            return TvState("self", Build.MODEL, Build.VERSION.SDK_INT, Build.SUPPORTED_ABIS.toSet(), installed,
                selected, active, null, context.packageName, false, freeBytes = context.cacheDir.usableSpace)
        }
    }
}

internal fun foregroundPackage(output: String): String? =
    Regex("""\bu\d+\s+([a-zA-Z0-9._]+)/""").find(output)?.groupValues?.get(1)

internal fun homeRole(output: String, resolved: String): Boolean? {
    val owner = output.substringAfter("user_id=0\n", "").substringBefore("user_id=")
    val home = owner.substringAfter("name=android.app.role.HOME\n", "").substringBefore('}')
    if (home.isNotBlank()) return Regex("""\bholders=ws\.luma\.launcher(?:\s|$)""").containsMatchIn(home)
    if (resolved.contains("$LAUNCHER/")) return true
    return null
}

internal fun activeService(text: String): Boolean? {
    if (text.isEmpty() || "Exception" in text || "denied" in text) return null
    return text.split(':').any { it == "$LAUNCHER/$HOME_SERVICE" || it == "$LAUNCHER/.HomeKeyService" }
}

internal fun isBusy(pkg: String?): Boolean? = if (pkg == null) null else pkg !in setOf(
    LAUNCHER, "com.google.android.apps.tv.launcherx", "com.google.android.tvlauncher", "com.android.tv.launcher",
    "com.android.launcher3", "com.android.tv.settings", "com.android.settings", "com.google.android.apps.tv.dreamx",
    "com.android.dreams.basic", "com.google.android.permissioncontroller", "com.android.permissioncontroller",
    "com.google.android.apps.tv.launcherx.setup", "com.google.android.tv.settings", "com.android.tv.settings.vendor"
)

internal class RemoteTv(val id: String, val host: String, val transport: TvTransport) {
    // All shell input comes from fixed actions or enum constants, never network or UI values.
    fun current() = foregroundPackage(transport.shell(FOCUS))

    fun inspect(): TvState {
        val fields = linkedMapOf(
            "user" to "am get-current-user",
            "model" to "getprop ro.product.model",
            "sdk" to "getprop ro.build.version.sdk",
            "abis" to "getprop ro.product.cpu.abilist",
            "tvFeature" to "pm list features | grep -E '^feature:android\\.(software\\.leanback|hardware\\.type\\.television)'",
            "home" to "cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME",
            "role" to "dumpsys role",
            "enabled" to "settings get secure accessibility_enabled",
            "service" to "settings get secure enabled_accessibility_services",
            "restricted" to "cmd appops get ws.luma.launcher ACCESS_RESTRICTED_SETTINGS",
            "space" to "df -k /data | tail -1",
            "focus" to FOCUS
        )
        for (app in managed) fields[app.key] =
            "dumpsys package ${app.pkg} | grep -E '^ *version(Name|Code)=' | head -2"
        val output = transport.shell(fields.entries.joinToString("\n") { (k, command) -> "echo __LUMA_${k}__\n$command" } + "\necho __LUMA_end__")
            .replace("\r", "")
        fun field(k: String) = output.substringAfter("__LUMA_${k}__", "").substringBefore("\n__LUMA_").trim()
        ensure(field("user") == "0", "USER", "Откройте основной профиль владельца ТВ.")
        ensure(field("tvFeature").startsWith("feature:android."), "NOT_TV","Выбранное устройство не определилось как Android TV.")
        val sdk = field("sdk").toIntOrNull() ?: throw DeviceError("OFFLINE","Не удалось прочитать версию Android.")
        val packages = managed.mapNotNull { app ->
            val raw = field(app.key)
            if (raw.isBlank() || raw.contains("Unable to find package")) return@mapNotNull null
            val code = Regex("""versionCode=(\d+)""").find(raw)?.groupValues?.get(1)?.toLongOrNull()
            val version = Regex("""versionName=([^\s]+)""").find(raw)?.groupValues?.get(1)
            if (code == null || version == null) throw DeviceError("UNKNOWN","Не удалось проверить версии. Подключитесь снова.")
            app to Installed(version.take(40), code)
        }.toMap()
        val restricted = when {
            Regex("ACCESS_RESTRICTED_SETTINGS: (deny|ignore|errored)").containsMatchIn(field("restricted")) -> true
            field("restricted").contains("ACCESS_RESTRICTED_SETTINGS: allow") || sdk < 33 -> false
            else -> null
        }
        val front = foregroundPackage(field("focus"))
        val space = field("space").split(Regex("""\s+""")).getOrNull(3)?.toLongOrNull()?.times(1024)
        return TvState(id, field("model").take(70).ifEmpty { "Android TV" }, sdk, field("abis").split(',').toSet(),
            packages, homeRole(field("role"), field("home")),
            if (restricted == true) false else when (field("enabled")) { "0", "null" -> false; "1" -> activeService(field("service")); else -> null }, restricted, front,
            isBusy(front), host, space)
    }

    companion object {
        private const val FOCUS = "dumpsys window | grep 'mCurrentFocus=' | head -1"
    }
}
