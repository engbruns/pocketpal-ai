package com.pocketpal

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule
import com.pocketpal.specs.NativeLocalTerminalSpec
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@ReactModule(name = NativeLocalTerminalSpec.NAME)
class LocalTerminalModule(ctx: ReactApplicationContext) : NativeLocalTerminalSpec(ctx) {
  private val executor = Executors.newSingleThreadExecutor()
  private val commands = mapOf(
    "date" to listOf("/system/bin/date"),
    "uname" to listOf("/system/bin/uname", "-a"),
    "id" to listOf("/system/bin/id"),
    "getprop ro.product.model" to listOf("/system/bin/getprop", "ro.product.model"),
    "getprop ro.build.version.release" to listOf("/system/bin/getprop", "ro.build.version.release"),
    "getprop ro.product.cpu.abi" to listOf("/system/bin/getprop", "ro.product.cpu.abi")
  )
  override fun execute(command: String, promise: Promise) {
    val argv = commands[command]
    if (argv == null) {
      promise.reject("UNSUPPORTED", "Command not in minimal terminal allowlist")
      return
    }
    executor.execute {
      var process: Process? = null
      try {
        val builder = ProcessBuilder(argv).redirectErrorStream(true)
        builder.environment().clear()
        builder.environment()["PATH"] = "/system/bin"
        val running = builder.start()
        process = running
        running.outputStream.close()
        if (!running.waitFor(5, TimeUnit.SECONDS)) {
          running.destroyForcibly()
          promise.reject("TIMEOUT", "Command timed out")
        } else {
          val output = running.inputStream.bufferedReader().use { it.readText().take(8192) }
          promise.resolve(JSONObject().put("exit_code", running.exitValue()).put("output", output).toString())
        }
      } catch (e: Exception) {
        promise.reject("TERMINAL", e.message, e)
      } finally {
        process?.destroy()
      }
    }
  }
  override fun invalidate() {
    executor.shutdownNow()
    super.invalidate()
  }
}
