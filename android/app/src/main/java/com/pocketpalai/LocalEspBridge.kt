package com.pocketpal

import android.content.Context
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.os.SystemClock
import androidx.annotation.Keep
import com.hoho.android.usbserial.driver.UsbSerialPort
import com.hoho.android.usbserial.driver.UsbSerialProber
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.net.URL
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import javax.net.ssl.HttpsURLConnection

/** Native ESP32-C3 demonstration path. No root, Termux, shell, arbitrary
 * firmware URL, flash offsets, erase-all, eFuse or other chip operations. */
@Keep
internal object LocalEspNative {
    init { System.loadLibrary("pocketesp") }
    @JvmStatic external fun operate(port: LocalEspPort, files: Array<String>, offsets: LongArray, expectedChip: Int): String
}

@Keep
internal class LocalEspPort(private val port: UsbSerialPort, private val stop: AtomicBoolean) {
    private var remainder = ByteArray(0)
    private var at = 0
    var written = 0L
        private set
    fun check() { if (stop.get() || Thread.currentThread().isInterrupted) throw IOException("Cancelled; physical state must be checked") }
    // ESP loader requires exact-length reads. Buffer any surplus from USB packets.
    fun read(buffer: ByteArray, timeout: Int): Int {
        val deadline = SystemClock.elapsedRealtime() + timeout.coerceIn(1, 15000)
        var copied = 0
        while (copied < buffer.size) {
            check()
            if (at < remainder.size) {
                val n = minOf(buffer.size - copied, remainder.size - at)
                System.arraycopy(remainder, at, buffer, copied, n)
                at += n
                copied += n
                continue
            }
            val left = deadline - SystemClock.elapsedRealtime()
            if (left <= 0) break
            val packet = ByteArray(4096)
            val n = port.read(packet, minOf(200L, left).toInt())
            if (n > 0) { remainder = packet.copyOf(n); at = 0 }
        }
        return copied
    }
    fun write(buffer: ByteArray, timeout: Int): Int {
        check()
        port.write(buffer, timeout.coerceIn(1, 3000))
        check()
        return buffer.size
    }
    fun baud(rate: Int) { check(); port.setParameters(rate, 8, UsbSerialPort.STOPBITS_1, UsbSerialPort.PARITY_NONE) }
    // Native USB Serial/JTAG reset sequences vary. Require explicit physical BOOT/RESET.
    fun reset(boot: Boolean) { check() }
    fun progress(bytes: Long) { check(); written = bytes }
    fun until(marker: ByteArray, timeout: Long, limit: Int = 16384): ByteArray {
        val start = SystemClock.elapsedRealtime()
        val out = ByteArrayOutputStream()
        var matched = 0
        val one = ByteArray(1)
        while (SystemClock.elapsedRealtime() - start < timeout) {
            check()
            if (read(one, 100) != 1) continue
            out.write(one[0].toInt())
            if (out.size() > limit) throw IOException("Serial output limit")
            matched = if (one[0] == marker[matched]) matched + 1 else if (one[0] == marker[0]) 1 else 0
            if (matched == marker.size) return out.toByteArray().copyOf(out.size() - marker.size)
        }
        throw IOException("Serial response timed out")
    }
    fun capture(ms: Int): String {
        val end = SystemClock.elapsedRealtime() + ms
        val out = ByteArrayOutputStream()
        val one = ByteArray(1)
        while (SystemClock.elapsedRealtime() < end && out.size() < 4096) {
            check()
            if (read(one, 100) == 1) out.write(one[0].toInt())
        }
        return String(out.toByteArray(), Charsets.UTF_8)
    }
    fun enterRepl() {
        write(byteArrayOf(13, 3, 3), 1000)
        Thread.sleep(150)
        capture(180)
        write(byteArrayOf(13, 1), 1000)
        until("raw REPL; CTRL-B to exit".toByteArray(), 6000)
        until(byteArrayOf(62), 2000, 256)
    }
    fun leaveRepl() { write(byteArrayOf(2), 1000) }
    fun exec(code: String): String {
        val bytes = code.toByteArray(Charsets.UTF_8)
        require(bytes.size in 1..16000)
        var pos = 0
        while (pos < bytes.size) {
            val end = minOf(pos + 128, bytes.size)
            write(bytes.copyOfRange(pos, end), 1000)
            pos = end
            Thread.sleep(12)
        }
        write(byteArrayOf(4), 1000)
        val ack = until("OK".toByteArray(), 6000, 256)
        if (ack.isNotEmpty()) throw IOException("Unexpected raw REPL acknowledgement")
        val stdout = String(until(byteArrayOf(4), 15000), Charsets.UTF_8)
        val stderr = String(until(byteArrayOf(4), 3000), Charsets.UTF_8)
        until(byteArrayOf(62), 3000, 256)
        if (stderr.isNotBlank()) throw IOException("MicroPython error: " + stderr.take(700))
        return stdout
    }
}

internal object LocalEspBridge {
    private const val firmwareUrl = "https://micropython.org/resources/firmware/ESP32_GENERIC_C3-20260824-v1.29.0.bin"
    private const val version = "MicroPython v1.29.0 / ESP32_GENERIC_C3"
    private const val maxImage = 4 * 1024 * 1024
    private val current = AtomicReference<AtomicBoolean?>(null)
    fun cancel() { current.get()?.set(true) }
    fun reserve():AtomicBoolean {
        val stop=AtomicBoolean(false)
        check(current.compareAndSet(null,stop)) { "ESP operation busy" }
        return stop
    }
    fun release(stop:AtomicBoolean) { current.compareAndSet(stop,null) }
    private fun manager(ctx: Context) = ctx.getSystemService(Context.USB_SERVICE) as UsbManager
    private fun supported(d: UsbDevice) = d.vendorId == 0x303a && d.productId == 0x1001
    private fun image(ctx: Context) = File(ctx.filesDir, "pocketesp-c3-v1.29.0.bin")
    private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it.toInt() and 255) }
    private fun sha(bytes: ByteArray) = hex(MessageDigest.getInstance("SHA-256").digest(bytes))
    private fun validateImage(bytes: ByteArray) {
        require(bytes.size in 262144..maxImage) { "Unexpected firmware size" }
        require((bytes[0].toInt() and 255) == 0xe9 && (bytes[12].toInt() and 255) == 5 && bytes[13].toInt() == 0) { "Not an ESP32-C3 image header" }
    }
    private fun readImage(f: File): ByteArray {
        require(f.isFile && f.length() in 262144L..maxImage.toLong()) { "Run prepare_runtime first" }
        return f.readBytes().also { validateImage(it) }
    }
    private fun status(ctx: Context): JSONObject {
        val m = manager(ctx)
        val devices = JSONArray()
        m.deviceList.values.filter(::supported).forEach { d ->
            val driver=runCatching { UsbSerialProber.getDefaultProber().probeDevice(d) }.getOrNull()
            devices.put(JSONObject().put("device_id", d.deviceId).put("vid", d.vendorId).put("pid", d.productId).put("permission", m.hasPermission(d))
                .put("driver",driver?.javaClass?.simpleName ?: JSONObject.NULL).put("ports",driver?.ports?.size ?: 0))
        }
        val cache = runCatching { sha(readImage(image(ctx))) }.getOrNull()
        return JSONObject().put("devices", devices).put("profile", "ESP32-C3 native USB Serial/JTAG 303a:1001; chip identity checked by ROM")
            .put("runtime", version).put("cached_sha256", cache ?: JSONObject.NULL).put("installed_runtime",JSONObject.NULL)
            .put("cache_note","cached_sha256 is firmware stored on the phone, not evidence of firmware installed on the board; use probe")
            .put("note", "USB VID/PID alone is not chip identity. Use a disposable C3 with >=4 MiB flash, rev3 or newer.")
    }
    private fun prepare(ctx: Context, stop: AtomicBoolean): JSONObject {
        val dst = image(ctx)
        val cached = runCatching { readImage(dst) }.getOrNull()
        if (cached != null) return JSONObject().put("status","ready").put("runtime",version).put("bytes",cached.size).put("sha256",sha(cached)).put("cached",true)
        val connection = URL(firmwareUrl).openConnection() as HttpsURLConnection
        connection.instanceFollowRedirects = false
        connection.connectTimeout = 15000
        connection.readTimeout = 10000
        val tmp = File.createTempFile("pocketesp-", ".tmp", ctx.filesDir)
        try {
            require(connection.responseCode == 200) { "Official MicroPython download failed: HTTP " + connection.responseCode }
            connection.inputStream.use { input -> tmp.outputStream().use { output ->
                val buffer = ByteArray(8192)
                var total = 0
                while (true) {
                    if (stop.get()) throw IOException("Cancelled")
                    val n = input.read(buffer)
                    if (n < 0) break
                    total += n
                    require(total <= maxImage) { "Firmware exceeds limit" }
                    output.write(buffer,0,n)
                }
            } }
            val bytes = readImage(tmp)
            check(tmp.renameTo(dst)) { "Cannot stage firmware" }
            return JSONObject().put("status","ready").put("runtime",version).put("bytes",bytes.size).put("sha256",sha(bytes))
                .put("source",firmwareUrl).put("trust","Official HTTPS download; SHA-256 identifies staged bytes, not a publisher signature")
        } finally { connection.disconnect(); tmp.delete() }
    }
    private fun <T> withPort(ctx: Context, id: Int, stop: AtomicBoolean, run: (LocalEspPort) -> T): T {
        val m = manager(ctx)
        val d = m.deviceList.values.singleOrNull { it.deviceId == id && supported(it) } ?: error("Select exactly one connected native ESP USB device from status")
        require(m.hasPermission(d)) { "Android USB permission required" }
        val driver = UsbSerialProber.getDefaultProber().probeDevice(d) ?: error("USB serial driver not available")
        val port = driver.ports.singleOrNull() ?: error("Ambiguous USB serial ports")
        val connection = m.openDevice(d) ?: error("USB open failed")
        try {
            if (stop.get()) throw IOException("Cancelled")
            port.open(connection)
            port.setParameters(115200, 8, UsbSerialPort.STOPBITS_1, UsbSerialPort.PARITY_NONE)
            return run(LocalEspPort(port, stop))
        } finally {
            runCatching { port.close() }
            connection.close()
        }
    }
    private fun repl(port: LocalEspPort, body: (LocalEspPort) -> JSONObject): JSONObject {
        port.enterRepl()
        try {
            val identity = port.exec("import sys,os\nprint(sys.implementation.name)\nprint(os.uname().machine)")
            require(identity.contains("micropython", true) && (identity.contains("ESP32C3", true) || identity.contains("ESP32-C3",true))) { "Expected MicroPython on ESP32-C3; actual identity: " + identity.take(200) }
            return body(port).put("identity",identity.take(250))
        } finally { runCatching { port.leaveRepl() } }
    }
    private fun deploy(port: LocalEspPort, source: String): JSONObject {
        val bytes = source.toByteArray(Charsets.UTF_8)
        require(bytes.size in 1..6000 && '\u0000' !in source) { "Source must be 1–6000 UTF-8 bytes" }
        val digest = sha(bytes)
        val nonce = UUID.randomUUID().toString().replace("-","").take(12)
        val tmp = "ppnew_" + nonce + ".py"
        val backup = "ppbak_" + nonce + ".py"
        val marker = "PP_VERIFIED_" + nonce
        val hexSource = hex(bytes)
        // Stage, compile, read back exact bytes, preserve existing main.py, then activate.
        val command = """
import os, ubinascii
src = ubinascii.unhexlify('$hexSource')
compile(src.decode(), 'main.py', 'exec')
with open('$tmp','wb') as f:
    f.write(src)
with open('$tmp','rb') as f:
    assert f.read() == src
had_main = 'main.py' in os.listdir()
assert '$backup' not in os.listdir()
if had_main:
    os.rename('main.py','$backup')
try:
    os.rename('$tmp','main.py')
except:
    if had_main:
        os.rename('$backup','main.py')
    raise
with open('main.py','rb') as f:
    assert f.read() == src
print('$marker')
print('backup=$backup' if had_main else 'backup=none')
""".trimIndent()
        val result = port.exec(command)
        require(result.lineSequence().any { it.trim() == marker }) { "No verified deployment receipt" }
        return JSONObject().put("status","verified").put("path","main.py").put("bytes",bytes.size).put("sha256",digest)
            .put("backup",if(result.contains("backup=$backup"))backup else JSONObject.NULL)
            .put("note","Source compiled and read back byte-for-byte; program not started or physical behavior verified.")
    }
    fun operation(ctx: Context, action: String, id: Int, raw: String, stop:AtomicBoolean): JSONObject {
        try {
            check(!stop.get()) { "Cancelled before execution" }
            val args = JSONObject(raw)
            return when(action) {
                "status" -> status(ctx)
                "prepare_runtime" -> prepare(ctx,stop)
                "rom_info" -> withPort(ctx,id,stop) { p ->
                    JSONObject(LocalEspNative.operate(p, emptyArray(), longArrayOf(), 3))
                        .put("status","observed").put("note","Chip enum 3 is ESP32-C3; check flash size/security before install.")
                }
                "install_runtime" -> {
                    val file = image(ctx)
                    val bytes = readImage(file)
                    require(args.getString("sha256") == sha(bytes)) { "Staged firmware digest changed" }
                    // ROM layer identifies chip, rejects secure boot/encryption/secure download,
                    // checks flash size and verifies writes. No automatic reboot or erase-all.
                    withPort(ctx,id,stop) { p ->
                        val result = JSONObject(LocalEspNative.operate(p,arrayOf(file.absolutePath),longArrayOf(0L),3))
                        check(result.optBoolean("verified") && result.optLong("written") == bytes.size.toLong()) { "ROM verification unavailable" }
                        result.put("status","verified").put("sha256",sha(bytes)).put("runtime",version)
                            .put("note","Verified flash contents. Release BOOT and press RESET; actual boot not verified.")
                    }
                }
                "probe" -> withPort(ctx,id,stop) { p -> repl(p) { JSONObject().put("status","observed").put("repl",true) } }
                "program" -> withPort(ctx,id,stop) { p ->
                    val identity = try {
                        p.enterRepl()
                        val info=p.exec("import sys,os\nprint(sys.implementation.name)\nprint(os.uname().machine)")
                        require(info.contains("micropython",true) && (info.contains("ESP32C3",true)||info.contains("ESP32-C3",true))) { "Expected MicroPython on ESP32-C3" }
                        info
                    } catch(e: Exception) {
                        runCatching { p.leaveRepl() }
                        return@withPort JSONObject().put("status","needs_runtime_check").put("stage","probe")
                            .put("reason",e.message ?: "REPL unavailable").put("written",false)
                            .put("next","Check normal boot, USB Serial/JTAG and reset. To install on a spare board explicitly enter ROM BOOT mode, use rom_info and confirmed install_runtime. Do not assume missing MicroPython.")
                    }
                    val result = try { deploy(p,args.getString("source")) } finally { runCatching { p.leaveRepl() } }
                    p.write(byteArrayOf(13,4),1000)
                    val output=p.capture(3000)
                    result.put("stage","program").put("identity",identity.take(250))
                        .put("restart_requested",true).put("output",output)
                        .put("note","main.py syntax/readback verified. Restart requested; console output is observed, not proof of physical LED behavior.")
                }
                "deploy" -> withPort(ctx,id,stop) { p -> repl(p) { deploy(it,args.getString("source")) } }
                "run" -> withPort(ctx,id,stop) { p ->
                    repl(p) { JSONObject() }
                    p.write(byteArrayOf(13,4),1000)
                    JSONObject().put("status","restart_requested").put("output",p.capture(2500))
                        .put("note","Restart command sent. Check console marker or physical result; do not infer execution.")
                }
                "monitor" -> withPort(ctx,id,stop) { p -> JSONObject().put("status","observed").put("output",p.capture(3000)).put("note","Serial capture only; empty output is not proof of failure.") }
                else -> error("Unknown ESP operation")
            }
        } catch(e: UnsatisfiedLinkError) {
            throw IOException("Native ESP loader missing; install full compatible APK",e)
        } finally { release(stop) }
    }
}
