package ws.luma.devices

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.webkit.WebView
import androidx.core.content.FileProvider
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject
import java.io.Closeable
import java.io.IOException
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

private data class Plan(val token: String, val state: TvState, val releases: List<Release>, val created: Long)
private fun token() = UUID.randomUUID().toString()
private fun result() = JSONObject().put("ok", true)
private fun failed(code: String, message: String) = JSONObject().put("ok", false).put("code", code).put("error", message)

internal class DeviceController(
    private val activity: Activity, private val web: WebView, private val tv: Boolean,
    private val scan: () -> List<JSONObject>
) : Closeable {
    private val io = Executors.newSingleThreadExecutor()
    private val search = Executors.newFixedThreadPool(2)
    private val feeds = Executors.newFixedThreadPool(4)
    private val catalog = DeviceCatalog(activity.applicationContext)
    private val busy = AtomicBoolean()
    private val searching = AtomicBoolean()
    private val fetching = AtomicBoolean()
    @Volatile private var closed = false
    @Volatile private var remote: RemoteTv? = null
    @Volatile private var opening: TvTransport? = null
    private var plan: Plan? = null
    private var dialog: AlertDialog? = null
    private fun localDocument() = !closed && !activity.isFinishing && !activity.isDestroyed &&
        web.url?.substringBefore('#') == "https://liftw.ws/index.html"

    init {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "LumaDevices", setOf("https://liftw.ws")) { _, message, origin, main, reply ->
                if (!main || origin.host != "liftw.ws" || !localDocument()) return@addWebMessageListener
                val req = runCatching { JSONObject(message.data?.takeIf { it.length <= 2048 } ?: "") }.getOrNull()
                    ?: return@addWebMessageListener
                val requestId = req.opt("id") ?: return@addWebMessageListener
                if (requestId !is Number && requestId !is String) return@addWebMessageListener
                val op = req.optString("op")
                val args = req.optJSONObject("args") ?: JSONObject()
                fun respond(value: JSONObject) {
                    activity.runOnUiThread {
                        if (localDocument()) runCatching {
                            reply.postMessage(JSONObject().put("id", requestId).put("result", value).toString())
                        }
                    }
                }
                val state = when (op) { "discover" -> searching; "releases" -> fetching; else -> busy }
                if (!state.compareAndSet(false, true)) {
                    respond(failed("BUSY", "Дождитесь завершения предыдущего действия."))
                    return@addWebMessageListener
                }
                (if (state === busy) io else search).execute {
                    val value = try {
                        handle(op, args)
                    } catch (e: DeviceError) {
                        failed(e.code, e.message ?: "Не удалось выполнить действие.")
                    } catch (e: IOException) {
                        val msg = e.message.orEmpty()
                        failed("OFFLINE", if (e.javaClass.name.startsWith("ws.luma.devices.") && msg.isNotBlank()) msg
                            else "Связь прервалась. Проверьте сеть и обновите сведения о версиях.")
                    } catch (_: Exception) {
                        failed("INVALID", "Не удалось обработать запрос. Проверьте параметры и повторите.")
                    } finally { state.set(false) }
                    respond(value)
                }
            }
        }
    }

    private fun handle(op: String, a: JSONObject): JSONObject {
        val fields = when (op) {
            "discover", "releases" -> emptySet()
            "open" -> setOf("app")
            "pair" -> setOf("host","port","code")
            "connect" -> setOf("host","port")
            "inspect", "forget" -> setOf("id")
            "plan" -> setOf("id","tv","launcher")
            "execute" -> setOf("planId")
            "action" -> setOf("id","action")
            else -> throw DeviceError("INVALID", "Неизвестная операция.")
        }
        ensure(a.keys().asSequence().all { it in fields }, "INVALID", "Лишние параметры.")
        val id = a.optString("id")
        when (op) {
            "discover" -> return result().put("devices", discover(activity, scan)).put("adbAvailable", true)
            "releases" -> {
                val versions = JSONObject()
                val pending = Product.values().associateWith { p -> feeds.submit<Release> { catalog.latest(p) } }
                val end = SystemClock.elapsedRealtime() + 18000
                for ((p, f) in pending) {
                    if (closed) break
                    runCatching { f.get(maxOf(1L, end - SystemClock.elapsedRealtime()), TimeUnit.MILLISECONDS) }
                        .onSuccess { versions.put(p.key, it.version) }.onFailure { f.cancel(true) }
                }
                return result().put("versions", versions).apply {
                    if (versions.length() < 4) put("hint", "Часть версий недоступна. Проверьте сеть или откройте GitHub.")
                }
            }
            "open" -> {
                val app = Product.values().first { it.key == a.getString("app") }
                launch(Intent(Intent.ACTION_VIEW, Uri.parse(app.link)))
                return result()
            }
            "pair", "connect" -> {
                val host = a.getString("host")
                val port = a.getInt("port")
                ensure(isPrivateLan(host) && port in 1..65535, "ADDRESS", "Укажите адрес ТВ в домашней сети и порт от 1 до 65535.")
                val channel = TvTransport(activity.applicationContext)
                opening = channel
                try {
                    if (op == "pair") {
                        ensure(a.getString("code").matches(Regex("[0-9]{6}")), "PAIR_EXPIRED","Введите шесть цифр с телевизора.")
                        channel.pair(host, port, a.getString("code"))
                        return result()
                    }
                    channel.connect(host, port)
                    val target = RemoteTv(token(), host, channel)
                    val snapshot = target.inspect()
                    ensure(!closed, "CANCELLED", "Настройка закрыта.")
                    remote?.transport?.close()
                    plan = null
                    remote = target
                    return result().put("device", snapshot.json())
                } finally {
                    opening = null
                    if (remote?.transport !== channel || closed) channel.close()
                }
            }
            "inspect" -> return result().put("device", inspect(id).json())
            "forget" -> {
                if (remote?.id == id) {
                    remote?.transport?.close()
                    remote = null
                    plan = null
                }
                return result()
            }
            "plan" -> {
                plan = null
                val state = inspect(id)
                state.idle()
                val products = managed.filter { a.opt(it.key) == true }
                ensure(products.isNotEmpty(), "EMPTY", "Выберите приложения.")
                ensure(id != "self" || products.size == 1, "ONE_APK", "На самом ТВ установите приложения по очереди.")
                val releases = products.map { app ->
                    val release = catalog.latest(app)
                    val installed = state.packages[app]
                    ensure(installed == null || newerVersion(release.version, installed.version),
                        "DOWNGRADE", "${app.prefix} уже установлен в этой или более новой версии.")
                    release
                }
                ensure(state.freeBytes == null || state.freeBytes > releases.sumOf { it.size } * 3, "NO_SPACE", "Недостаточно места на ТВ.")
                val selected = Plan(token(), state, releases, SystemClock.elapsedRealtime())
                plan = selected
                return result().put("planId", selected.token).put("name", state.name).put("items", JSONArray(releases.map {
                    JSONObject().put("app", it.app.key).put("version",it.version).put("size",it.size)
                }))
            }
            "execute" -> return execute(a.getString("planId"))
            else -> return action(id, a.getString("action"))
        }
    }

    private fun target(id: String) = remote?.takeIf { it.id == id }
        ?: throw DeviceError("OFFLINE", "Подключите телевизор заново.")
    private fun inspect(id: String): TvState = if (tv && id == "self") TvState.local(activity) else target(id).inspect()

    private fun checkTarget(expected: TvState): TvState {
        val now = inspect(expected.id)
        now.idle()
        ensure(!closed && now.name == expected.name && now.sdk == expected.sdk && now.abis == expected.abis && now.packages == expected.packages,
            "CHANGED", "Состояние телевизора изменилось. Обновите сведения перед продолжением.")
        return now
    }

    private fun execute(id: String): JSONObject {
        val chosen = plan?.takeIf { it.token == id } ?: throw DeviceError("EXPIRED", "Составьте план заново.")
        plan = null
        ensure(SystemClock.elapsedRealtime() - chosen.created < 120000, "EXPIRED", "Время подтверждения истекло. Сверьте версии заново.")
        var expected = chosen.state
        val list = chosen.releases.joinToString("\n") { "Luma ${it.app.prefix} ${it.version}" }
        confirm(expected, "Установить на ТВ?", "$list\n\nУстановка может перезапустить приложения. Данные не очищаются.")
        checkTarget(expected)
        val local = expected.id == "self"
        if (local && Build.VERSION.SDK_INT >= 26 && !activity.packageManager.canRequestPackageInstalls()) {
            launch(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}")))
            return result().put("message", "Разрешите установку из Luma и повторите действие.")
        }
        val checked = arrayListOf<CheckedApk>()
        var keep = false
        try {
            // Validate the entire set before writing the first package.
            for (rel in chosen.releases) {
                checked += catalog.download(rel, expected.sdk, expected.abis, expected.packages[rel.app]?.code ?: 0L)
            }
            if (!local) for (apk in checked) {
                val product = apk.release.app
                expected.packages[product]?.let { catalog.checkInstalled(target(expected.id), product, it) }
            }
            for (apk in checked) {
                checkTarget(expected)
                if (local) {
                    val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.files", apk.file)
                    launch(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
                    keep = true
                    return result().put("message", "Подтвердите установку на телевизоре. Вернувшись, обновите сведения.")
                }
                val session = target(expected.id)
                val app = apk.release.app
                try {
                    session.transport.install(apk.file)
                    val after = session.inspect()
                    val updated = expected.packages + (app to Installed(apk.release.version, apk.code))
                    ensure(after.packages == updated, "RESULT_UNKNOWN", "Версии не совпали с планом. Обновите сведения о ТВ.")
                    expected = after
                } catch (e: IOException) {
                    val reason = e.message?.takeIf { e.javaClass.name.startsWith("ws.luma.devices.") }.orEmpty()
                    throw DeviceError("RESULT_UNKNOWN", "$reason Обновите сведения на ТВ перед повторной установкой.".trim())
                }
            }
            return result().put("device", expected.json()).put("message", "Установленные версии проверены.")
        } finally {
            if (!keep) checked.forEach { it.file.delete() }
        }
    }

    private fun action(id: String, key: String): JSONObject {
        val state = inspect(id)
        state.idle()
        ensure(Product.LAUNCHER in state.packages, "MISSING", "Сначала установите Luma Launcher.")
        val local = id == "self"
        val (intent, msg) = when (key) {
            "home" -> Intent(Settings.ACTION_HOME_SETTINGS) to "Выберите Luma Launcher главным экраном на ТВ."
            "details" -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$LAUNCHER")) to
                "Проверьте доступ к ограниченным настройкам в карточке Luma Launcher на ТВ."
            "service" -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS) to
                "Выберите Luma Launcher на ТВ. Служба получит события кнопок пульта и смены окон. Подтвердите доступ на телевизоре."
            "test" -> Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME) to
                "Телевизор перейдёт на главный экран. Проверьте также кнопку «Домой» на пульте."
            else -> throw DeviceError("INVALID", "Неизвестный шаг.")
        }
        if (local) {
            launch(intent)
            return result().put("message", msg)
        }
        val session = target(id)
        confirm(state, if (key == "home") "Назначить Luma главным экраном?" else "Продолжить на ТВ?",
            if (key == "home") "Luma Launcher станет главным экраном. Google TV останется доступен." else msg)
        checkTarget(state)
        if (key != "test") {
            catalog.checkInstalled(session, Product.LAUNCHER, state.packages.getValue(Product.LAUNCHER))
            checkTarget(state)
        }
        val ctl = session.transport
        when (key) {
            "home" -> {
                val status = ctl.shell("cmd package set-home-activity --user 0 ws.luma.launcher/.MainActivity")
                val after = session.inspect()
                if (after.home == true && status.contains("Success", true)) {
                    return result().put("device", after.json()).put("message","Luma назначена главным экраном. Проверьте кнопку «Домой».")
                }
                openOnTv(ctl, "am start -a android.settings.HOME_SETTINGS")
            }
            "service" -> openOnTv(ctl, "am start -a android.settings.ACCESSIBILITY_SETTINGS")
            "details" -> openOnTv(ctl, "am start -a android.settings.APPLICATION_DETAILS_SETTINGS -d package:ws.luma.launcher")
            "test" -> {
                ctl.shell("input keyevent KEYCODE_HOME")
                Thread.sleep(2000)
                val first = session.current()
                Thread.sleep(2100)
                val after = session.inspect()
                val passed = first == LAUNCHER && after.foreground == LAUNCHER
                return result().put("device", after.json()).put("passed", passed).put("message",
                    if (passed) "Luma Launcher остался на экране. Проверьте физическую кнопку на пульте."
                    else "Открытие Luma Launcher не подтверждено. Проверьте главный экран и службу пульта.")
            }
        }
        return result().put("message", msg)
    }

    private fun openOnTv(channel: TvTransport, action: String) {
        val response = channel.shell(action)
        ensure("Error" !in response && "Exception" !in response && "denied" !in response,
            "POLICY_BLOCKED","Телевизор не открыл этот раздел. Откройте настройки вручную с пульта.")
    }

    private fun launch(intent: Intent) {
        val done = CountDownLatch(1)
        var started = false
        activity.runOnUiThread {
            try {
                if (localDocument()) { activity.startActivity(intent); started = true }
            } catch (_: Exception) {
            } finally { done.countDown() }
        }
        ensure(done.await(10,TimeUnit.SECONDS) && started, "NO_HANDLER","На устройстве нет приложения для этого действия. Используйте QR-код или откройте настройки вручную.")
    }

    private fun confirm(target: TvState, title: String, message: String) {
        val done = CountDownLatch(1)
        var approved = false
        activity.runOnUiThread {
            if (!localDocument() || !activity.hasWindowFocus()) { done.countDown(); return@runOnUiThread }
            val model = target.name.filterNot { it.isISOControl() || it in '\u202A'..'\u202E' || it in '\u2066'..'\u2069' }
            dialog = AlertDialog.Builder(activity).setTitle(title)
                .setMessage("$model · ${target.host ?: "этот телевизор"}\n\n$message")
                .setPositiveButton("Продолжить") { _, _ -> approved = localDocument() }
                .setNegativeButton("Отмена", null)
                .setOnDismissListener { done.countDown() }.show()
            dialog?.getButton(AlertDialog.BUTTON_NEGATIVE)?.requestFocus()
        }
        try {
            ensure(done.await(90,TimeUnit.SECONDS) && approved && !closed, "USER_CANCELLED","Действие отменено.")
        } finally { activity.runOnUiThread { dialog?.dismiss(); dialog = null } }
    }

    override fun close() {
        closed = true
        dialog?.dismiss()
        io.shutdownNow()
        search.shutdownNow()
        feeds.shutdownNow()
        catalog.close()
        opening?.close()
        remote?.transport?.close()
    }
}
