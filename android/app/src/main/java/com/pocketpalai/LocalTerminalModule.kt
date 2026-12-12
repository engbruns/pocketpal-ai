package com.pocketpal

import android.app.Activity
import android.content.Intent
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule
import com.pocketpal.specs.NativeLocalTerminalSpec
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

@ReactModule(name = NativeLocalTerminalSpec.NAME)
class LocalTerminalModule(private val ctx: ReactApplicationContext) : NativeLocalTerminalSpec(ctx) {
  private val executor = Executors.newSingleThreadExecutor()
  private val workspace = LocalWorkspaceBridge(ctx)
  private val picker = AtomicReference<Promise?>(null)
  private val activityListener = object : BaseActivityEventListener() {
    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
      if(requestCode != 5311) return
      val pending = picker.getAndSet(null) ?: return
      val uri = data?.data
      if(resultCode != Activity.RESULT_OK || uri == null) { pending.reject("CANCELLED","Workspace picker cancelled"); return }
      val flags = data?.flags ?: 0
      executor.execute {
        try { pending.resolve(workspace.acceptPicker(uri,flags).toString()) }
        catch(e: Exception) { pending.reject("WORKSPACE",e.message,e) }
      }
    }
  }
  init { ctx.addActivityEventListener(activityListener) }
  private fun background(promise: Promise, action: () -> JSONObject) {
    executor.execute { try { promise.resolve(action().toString()) } catch(e: Exception) { promise.reject("LOCAL_AGENT",e.message,e) } }
  }
  override fun listWorkspaces(promise: Promise) = background(promise) { workspace.roots() }
  override fun revokeWorkspace(id: String,promise: Promise) = background(promise) { workspace.revoke(id) }
  override fun workspaceOp(id: String,action: String,path: String,content: String,promise: Promise) = background(promise) { workspace.operation(id,action,path,content) }
  override fun pickWorkspace(promise: Promise) {
    val activity = ctx.currentActivity ?: run { promise.reject("NO_ACTIVITY","Open the app first"); return }
    if(!picker.compareAndSet(null,promise)) { promise.reject("BUSY","Picker already open"); return }
    activity.runOnUiThread {
      try {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
        activity.startActivityForResult(intent,5311)
      } catch(e: Exception) { picker.getAndSet(null)?.reject("PICKER",e.message,e) }
    }
  }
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
    ctx.removeActivityEventListener(activityListener)
    picker.getAndSet(null)?.reject("CANCELLED","Native module closed")
    executor.shutdownNow()
    super.invalidate()
  }
}
