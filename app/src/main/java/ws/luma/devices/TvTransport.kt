package ws.luma.devices

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import io.github.muntashirakon.adb.AdbAuthenticationFailedException
import io.github.muntashirakon.adb.AdbConnection
import io.github.muntashirakon.adb.AdbPairingRequiredException
import io.github.muntashirakon.adb.PairingConnectionCtx
import java.io.ByteArrayOutputStream
import java.io.Closeable
import java.io.File
import java.io.IOException
import java.net.InetAddress
import java.net.NetworkInterface
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.util.concurrent.CancellationException
import java.util.concurrent.ExecutionException
import java.util.concurrent.FutureTask
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.SynchronousQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import javax.security.auth.x500.X500Principal

/**
 * One user-selected LAN target. Keep this object on the native side and call
 * only from a worker thread. Callers must verify the TV and APK before writes.
 */
internal class TvTransport(context: Context) : Closeable {
    private val cacheDir = context.cacheDir
    private val label = if (context.packageName.startsWith("ws.luma.tv")) "Luma@TV" else "Luma@Android"
    private val closed = AtomicBoolean()
    private val active = AtomicReference<Closeable?>()
    private val pending = AtomicReference<FutureTask<*>?>()

    fun pair(host: String, port: Int, code: String) {
        validate(host, port)
        require(code.matches(Regex("[0-9]{6}"))) { "Нужны шесть цифр с экрана сопряжения ТВ." }
        check(active.get() == null)
        timed(30, "Сопряжение не удалось. Получите новый код и проверьте порт сопряжения.") {
            val identity = identity()
            val digits = code.toByteArray(Charsets.US_ASCII)
            try {
                val pairing = PairingConnectionCtx(host, port, digits, identity.privateKey, identity.certificate, label)
                attach(pairing)
                try {
                    pairing.start()
                } finally {
                    if (active.compareAndSet(pairing, null)) runCatching { pairing.close() }
                }
            } finally {
                digits.fill(0)
            }
        }
    }

    fun connect(host: String, port: Int) {
        validate(host, port)
        check(active.get() == null)
        timed(55, "Нет подключения. Проверьте адрес, порт подключения и разрешите доступ на ТВ.") {
            val identity = identity()
            val adb = AdbConnection.Builder(host, port)
                .setPrivateKey(identity.privateKey)
                .setCertificate(identity.certificate)
                .setDeviceName(label)
                .setApi(24)
                .build()
            attach(adb)
            if (!adb.connect(45, TimeUnit.SECONDS, false)) {
                throw TransportError("ТВ не подтвердил доступ. Проверьте запрос отладки на телевизоре.")
            }
        }
    }

    /** Only caller-owned fixed commands. Never pass a renderer-supplied command here. */
    internal fun shell(command: String): String {
        require(command.isNotBlank() && '\u0000' !in command)
        return timed(15, "Не удалось получить ответ от ТВ. Проверьте соединение.") {
            execute(command, null)
        }
    }

    /** Read only the single, user-0 Luma base APK used to check the installed signer. */
    internal fun readPackage(pkg: String, destination: File) {
        require(pkg == "ws.luma.tv" || pkg == "ws.luma.launcher")
        val output = destination.canonicalFile
        require(output.path.startsWith(cacheDir.canonicalPath + File.separator) &&
            (output.createNewFile() || output.isFile && output.length() == 0L))
        var complete = false
        try {
            timed(120, "Не удалось получить установленный APK для проверки подписи. Повторите подключение.") {
                // Android 11+ adds a random ~~.../ parent. Reject split installs,
                // external paths, other packages and any shell metacharacters.
                val id = "[A-Za-z0-9_=-]{1,128}"
                val pattern = Regex("package:(/data/app/(?:~~$id/)?${Regex.escape(pkg)}-$id/base\\.apk)")
                val path = pattern.matchEntire(execute("pm path --user 0 $pkg", null))?.groupValues?.get(1)
                    ?: throw TransportError("Не удалось однозначно определить установленный пакет Luma.")
                val size = execute("stat -c %s '$path'", null).toLongOrNull()
                if (size == null || size !in 1..134217728L) throw TransportError("Некорректный размер APK на ТВ.")
                if (cacheDir.usableSpace <= size) throw TransportError("Недостаточно места для проверки подписи.")
                val adb = active.get() as? AdbConnection ?: throw TransportError("Подключите телевизор заново.")
                adb.open("exec:cat '$path' && printf 'LUMA_OK'").use { stream ->
                    output.outputStream().use { file ->
                        val buffer = ByteArray(64 * 1024)
                        var left = size.toInt()
                        while (left > 0) {
                            val count = stream.read(buffer, 0, minOf(buffer.size, left))
                            if (count <= 0) throw IOException("Incomplete APK")
                            file.write(buffer, 0, count)
                            left -= count
                        }
                        // A truncated reply, an error from cat or size drift must
                        // never supply a candidate file to the caller.
                        for (expected in "LUMA_OK".toByteArray()) {
                            if (stream.read(buffer, 0, 1) != 1 || buffer[0] != expected) throw IOException("APK size mismatch")
                        }
                    }
                }
            }
            complete = true
        } finally {
            if (!complete) output.delete()
        }
    }

    /** The verified, app-private APK is streamed directly to Android's package manager. */
    internal fun install(apk: File) {
        val size = apk.length()
        require(apk.isFile && size > 0) { "Не найден файл установки." }
        timed(180, "Связь прервалась. Подключитесь снова и проверьте версии перед повторной установкой.") {
            val result = execute("cmd package install -r -S $size", apk)
            if (result != "Success") {
                val message = when {
                    "INSUFFICIENT_STORAGE" in result -> "На ТВ недостаточно свободного места."
                    "VERSION_DOWNGRADE" in result -> "Нельзя заменить более новую версию на старую."
                    "UPDATE_INCOMPATIBLE" in result -> "Подпись не совпадает с установленной версией."
                    "USER_RESTRICTED" in result || "INSTALL_FAILED_ABORTED" in result ->
                        "Установка не разрешена на телевизоре."
                    else -> "Android не подтвердил установку. Сверьте версии на телевизоре."
                }
                throw TransportError(message)
            }
        }
    }

    private fun execute(command: String, apk: File?): String {
        val adb = active.get() as? AdbConnection ?: throw TransportError("Подключите телевизор заново.")
        // exec: uses a raw stream, unlike an interactive shell with terminal
        // line editing. The trailer separates a complete answer from a dropped link.
        val trailer = "\nLUMA_ADB_END\n".toByteArray()
        val destination = "exec:($command)\nprintf '\\nLUMA_ADB_END\\n'"
        adb.open(destination).use { stream ->
            if (apk != null) {
                val chunk = ByteArray(adb.maxData.coerceIn(1, 64 * 1024))
                apk.inputStream().use { file ->
                    while (true) {
                        val count = file.read(chunk)
                        if (count == -1) break
                        stream.write(chunk, 0, count)
                    }
                }
            }
            val answer = ByteArrayOutputStream()
            val chunk = ByteArray(8192)
            var matched = 0
            while (answer.size() < 2 * 1024 * 1024) {
                val count = stream.read(chunk, 0, chunk.size)
                if (count <= 0) break
                for (i in 0 until count) {
                    matched = when (chunk[i]) {
                        trailer[matched] -> matched + 1
                        trailer[0] -> 1
                        else -> 0
                    }
                    if (matched == trailer.size) {
                        answer.write(chunk, 0, i + 1)
                        return answer.toString("UTF-8").dropLast(trailer.size).trim()
                    }
                }
                answer.write(chunk, 0, count)
            }
            throw IOException("Incomplete ADB response")
        }
    }

    private fun validate(host: String, port: Int) {
        val parts = host.split('.')
        require(parts.size == 4 && parts.all {
            it.length in 1..3 && it.toIntOrNull()?.let { n -> n in 0..255 && n.toString() == it } == true
        } && port in 1..65535) { "Укажите IPv4-адрес ТВ и порт от 1 до 65535." }
        val address = InetAddress.getByAddress(parts.map { it.toInt().toByte() }.toByteArray())
        require(address.isSiteLocalAddress && NetworkInterface.getByInetAddress(address) == null) {
            "Выберите другой телевизор в домашней сети."
        }
    }

    private fun attach(resource: Closeable) {
        if (!active.compareAndSet(null, resource)) {
            runCatching { resource.close() }
            throw TransportError("Завершите предыдущее подключение.")
        }
        if (closed.get()) {
            if (active.compareAndSet(resource, null)) runCatching { resource.close() }
            throw TransportError("Подключение отменено.")
        }
    }

    // libadb's own deadline covers ADB authorization only. Include the TCP
    // connect, TLS handshake and individual stream operations in our deadline.
    private fun <T> timed(seconds: Long, failure: String, action: () -> T): T {
        val task = FutureTask<T> { action() }
        check(pending.compareAndSet(null, task)) { "Дождитесь завершения операции." }
        try {
            if (closed.get()) throw CancellationException()
            workers.execute(task)
            return task.get(seconds, TimeUnit.SECONDS)
        } catch (e: ExecutionException) {
            val cause = e.cause
            if (cause is TransportError) throw cause
            close()
            throw when (cause) {
                is AdbPairingRequiredException -> TransportError("Введите код сопряжения с экрана ТВ.")
                is AdbAuthenticationFailedException -> TransportError("ТВ не разрешил отладку.")
                else -> TransportError(failure)
            }
        } catch (_: RejectedExecutionException) {
            throw TransportError("Предыдущее подключение ещё завершается. Повторите позже.")
        } catch (_: InterruptedException) {
            close()
            Thread.currentThread().interrupt()
            throw TransportError("Подключение отменено.")
        } catch (_: CancellationException) {
            throw TransportError("Подключение отменено.")
        } catch (_: TimeoutException) {
            close()
            throw TransportError(failure)
        } finally {
            pending.compareAndSet(task, null)
        }
    }

    override fun close() {
        closed.set(true)
        pending.getAndSet(null)?.cancel(true)
        active.getAndSet(null)?.let { resource ->
            // Closing the library connection joins its reader thread.
            Thread({ runCatching { resource.close() } }, "Luma-ADB-close").start()
        }
    }

    private class TransportError(message: String) : IOException(message)

    companion object {
        private const val ALIAS = "luma.devices.adb.v1"
        private val workers = ThreadPoolExecutor(0, 3, 30, TimeUnit.SECONDS, SynchronousQueue()) {
            runnable -> Thread(runnable, "Luma-ADB").apply { isDaemon = true }
        }

        // Separate Android app UIDs have independent non-exportable identities.
        // AUTH and TLS supply their own digests and signature padding to Keystore.
        @Synchronized
        private fun identity(): KeyStore.PrivateKeyEntry {
            val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
            if (!store.containsAlias(ALIAS)) {
                val params = KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN)
                    .setKeySize(2048)
                    .setDigests(KeyProperties.DIGEST_NONE, KeyProperties.DIGEST_SHA256)
                    .setSignaturePaddings(KeyProperties.SIGNATURE_PADDING_RSA_PKCS1, KeyProperties.SIGNATURE_PADDING_RSA_PSS)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setCertificateSubject(X500Principal("CN=Luma Devices"))
                    .build()
                KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, "AndroidKeyStore").apply {
                    initialize(params)
                    generateKeyPair()
                }
            }
            return store.getEntry(ALIAS, null) as KeyStore.PrivateKeyEntry
        }
    }
}
