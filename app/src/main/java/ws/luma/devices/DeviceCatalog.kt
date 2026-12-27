package ws.luma.devices

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import java.util.zip.ZipFile

internal class DeviceError(val code: String, message: String) : IOException(message)
internal fun ensure(ok: Boolean, code: String, message: String) { if (!ok) throw DeviceError(code, message) }

internal enum class Product(val key: String, val repo: String, val prefix: String, val pkg: String, val signer: String) {
    TV("tv", "tv", "TV", "ws.luma.tv", "45107c10a9a730cc91883e5d06a31b33d15e4b3bc39134d511f10d1fc4c6f9e1"),
    LAUNCHER("launcher", "launcher", "Launcher", "ws.luma.launcher", "bcc5e2a016d8babaf089ae74ef5149baed795f3fb0468852da19e8d0d384b507"),
    PHONE("phone", "mobile", "Android", "ws.luma.mobile", "45107c10a9a730cc91883e5d06a31b33d15e4b3bc39134d511f10d1fc4c6f9e1"),
    PC("pc", "desktop", "", "", "");
    val project get() = "dmitrykirsh/luma-$repo"
    val link get() = "https://github.com/$project/releases/latest"
}

internal data class Release(val app: Product, val version: String, val size: Long, val url: String, val hash: String)
internal data class CheckedApk(val file: File, val code: Long, val release: Release)

internal fun newerVersion(next: String, current: String): Boolean {
    val a = next.split('.').map { it.toIntOrNull() ?: return false }
    val b = current.split('.').map { it.toIntOrNull() ?: return false }
    for (i in 0 until maxOf(a.size, b.size)) {
        val x = a.getOrNull(i) ?: 0
        val y = b.getOrNull(i) ?: 0
        if (x != y) return x > y
    }
    return false
}

internal class DeviceCatalog(private val context: Context) {
    private val http = OkHttpClient.Builder()
        .followRedirects(false).followSslRedirects(false)
        .connectTimeout(8, TimeUnit.SECONDS).readTimeout(20, TimeUnit.SECONDS)
        .callTimeout(90, TimeUnit.SECONDS).build()
    private val cache = java.util.concurrent.ConcurrentHashMap<Product, Pair<Long, Release>>()
    private val folder get() = File(context.cacheDir, "updates/devices")
    fun close() { http.dispatcher.cancelAll() }

    // Only the release API can select an APK. Web content never supplies download URLs.
    fun latest(app: Product): Release {
        val now = SystemClock.elapsedRealtime()
        cache[app]?.let { if (now - it.first < 300000) return it.second }
        val url = "https://api.github.com/repos/${app.project}/releases/latest"
        val j = fetch(url).use {
            val src = it.body!!.source()
            ensure(!src.request(1024L * 1024), "METADATA", "Слишком большой ответ GitHub.")
            JSONObject(src.readUtf8())
        }
        val release = parse(app, j)
        cache[app] = now to release
        return release
    }
    private fun fetch(url: String): Response {
        var address = url.toHttpUrl()
        repeat(5) {
            ensure(address.isHttps && address.port == 443 && address.username.isEmpty() && address.password.isEmpty() &&
                address.host in setOf("api.github.com","github.com","release-assets.githubusercontent.com","objects.githubusercontent.com","github-releases.githubusercontent.com"),
                "ORIGIN", "Недоверенный адрес загрузки.")
            val response = http.newCall(Request.Builder().url(address).header("User-Agent","Luma-Devices").build()).execute()
            if (response.code == 200 && response.body != null) return response
            response.use { r ->
                if (!r.isRedirect) throw DeviceError("HTTP", "GitHub вернул ошибку ${r.code}. Повторите позже.")
                address = r.header("Location")?.let { address.resolve(it) } ?: throw DeviceError("ORIGIN", "Неверная ссылка GitHub.")
            }
        }
        throw DeviceError("ORIGIN", "Слишком много перенаправлений GitHub.")
    }

    private fun parse(app: Product, j: JSONObject): Release {
        val tag = j.getString("tag_name")
        ensure(j.opt("draft") == false && j.opt("prerelease") == false &&
            j.optString("html_url") == "https://github.com/${app.project}/releases/tag/$tag" && Regex("""v\d{1,6}\.\d{1,6}\.\d{1,6}""").matches(tag),
            "METADATA", "Не найден стабильный выпуск.")
        val version = tag.drop(1)
        if (app == Product.PC) return Release(app, version, 0, app.link, "")
        val assets = j.getJSONArray("assets")
        val item = (0 until assets.length()).map { assets.getJSONObject(it) }
            .singleOrNull { it.optString("name").endsWith(".apk", true) }
            ?: throw DeviceError("METADATA","В выпуске должен быть один APK.")
        val name = "Luma-${app.prefix}-$version.apk"
        val url = "https://github.com/${app.project}/releases/download/$tag/$name"
        val digest = item.optString("digest")
        val size = item.optLong("size")
        ensure(item.optString("state") == "uploaded" && item.optString("name") == name && item.optString("browser_download_url") == url &&
            size in 1..134217728L && Regex("sha256:[a-f0-9]{64}").matches(digest),
            "METADATA", "У APK нет подтверждённой ссылки, размера или SHA-256.")
        return Release(app, version, size, url, digest.removePrefix("sha256:"))
    }

    private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it.toInt() and 255) }

    @Suppress("DEPRECATION")
    private fun verified(file: File, product: Product): android.content.pm.PackageInfo {
        val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
        val info = context.packageManager.getPackageArchiveInfo(file.absolutePath, flags)
            ?: throw DeviceError("SIGNATURE_MISMATCH","Android отклонил APK.")
        val signers = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners else info.signatures
        val signer = signers?.singleOrNull()?.toByteArray()
        ensure(info.packageName == product.pkg && signer != null && hex(MessageDigest.getInstance("SHA-256").digest(signer)) == product.signer,
            "SIGNATURE_MISMATCH","Подпись APK не совпала. Действие остановлено.")
        return info
    }

    @Suppress("DEPRECATION")
    fun checkInstalled(remote: RemoteTv, app: Product, installed: Installed) {
        val file = File.createTempFile("luma-check-", ".apk", context.cacheDir)
        try {
            remote.transport.readPackage(app.pkg, file)
            val info = verified(file, app)
            val code = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()
            ensure(code == installed.code && info.versionName == installed.version, "CHANGED", "Приложение на ТВ изменилось. Обновите сведения.")
        } finally { file.delete() }
    }

    @Suppress("DEPRECATION")
    fun download(release: Release, sdk: Int, abis: Set<String>, currentCode: Long, progress: (Int) -> Unit = {}): CheckedApk {
        folder.mkdirs()
        folder.listFiles()?.filter { it.lastModified() < System.currentTimeMillis() - 86400000L }?.forEach { it.delete() }
        ensure(folder.usableSpace > release.size * 2, "NO_SPACE", "Недостаточно места для загрузки.")
        val file = File.createTempFile("verified-", ".apk", folder)
        try {
            val digest = MessageDigest.getInstance("SHA-256")
            var count = 0L
            var percent = -1
            fetch(release.url).use { r ->
                r.body!!.byteStream().use { input ->
                    file.outputStream().buffered().use { out ->
                        val block = ByteArray(65536)
                        while (true) {
                            val n = input.read(block)
                            if (n < 0) break
                            count += n
                            ensure(count <= release.size, "DIGEST", "Размер файла больше заявленного.")
                            digest.update(block, 0, n)
                            out.write(block, 0, n)
                            val next = (count * 100 / release.size).toInt()
                            if (next != percent) { progress(next); percent = next }
                        }
                    }
                }
            }
            ensure(count == release.size && hex(digest.digest()) == release.hash, "DIGEST", "Файл повреждён. Установка отменена.")
            val info = verified(file, release.app)
            ensure(info.packageName == release.app.pkg && info.versionName == release.version, "METADATA", "Версия или пакет не совпадают с релизом.")
            val code = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()
            ensure(code > currentCode, "DOWNGRADE", "Установлена такая же или более новая сборка.")
            val libs = ZipFile(file).use { zip ->
                zip.entries().asSequence().map { it.name }.filter { it.startsWith("lib/") && it.endsWith(".so") }
                    .map { it.substringAfter('/').substringBefore('/') }.toSet()
            }
            ensure((info.applicationInfo?.minSdkVersion ?: Int.MAX_VALUE) <= sdk &&
                (libs.isEmpty() || libs.intersect(abis).isNotEmpty()), "UNSUPPORTED", "APK несовместим с устройством.")
            return CheckedApk(file, code, release)
        } catch (e: Exception) {
            file.delete()
            throw e
        }
    }
}
