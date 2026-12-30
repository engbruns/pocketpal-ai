package com.pocketpal

import android.app.Activity
import android.content.Intent
import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule
import com.pocketpal.specs.NativeLocalTerminalSpec
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import java.util.concurrent.atomic.AtomicInteger

@ReactModule(name = NativeLocalTerminalSpec.NAME)
class LocalTerminalModule(private val ctx: ReactApplicationContext) : NativeLocalTerminalSpec(ctx) {
  private val executor = Executors.newSingleThreadExecutor()
  private val planExecutor = Executors.newCachedThreadPool()
  private val chatGptPlan = ChatGptPlanBridge(ctx)
  override fun chatGptPlan(action:String,payload:String,promise:Promise){
    planExecutor.execute {
      try{promise.resolve(chatGptPlan.execute(action,payload).toString())}
      catch(e:Exception){
        val safe=e.message?.takeIf{it in setOf("Cancelled","ChatGPT connection busy","Connect your ChatGPT plan first","ChatGPT connection changed; reload model","Sign-in declined or incomplete","Sign-in expired","ChatGPT plan usage permission was not granted","Account mismatch; existing registration retained","No renewable ChatGPT session","ChatGPT authorization expired or revoked; sign in again","ChatGPT plan permission or model access denied","ChatGPT usage or rate limit reached; check Settings / Usage","ChatGPT plan usage unavailable or limit reached; check Settings / Usage","ChatGPT response did not complete","Stream ended without response.completed","Input exceeds alpha limit")||it.matches(Regex("OpenAI HTTP [0-9]{3}(?: [a-z_]+)?"))||it.matches(Regex("ChatGPT sign-in \\[([a-z_]+)\\]: [A-Za-z0-9_ ;.-]{1,120}"))}
        promise.reject("CHATGPT_PLAN",safe?:"ChatGPT plan operation failed; check network, authorization and device clock")
      }
    }
  }
  override fun preparePlanImage(uri:String,promise:Promise) = background(promise) { LocalAttachmentBridge.dataUrl(ctx,uri) }
  override fun readTextAttachment(uri:String,promise:Promise) = background(promise) { LocalAttachmentBridge.readText(ctx,uri) }
  override fun pasteImage(promise:Promise) {
    Handler(Looper.getMainLooper()).post {
      try {
        val activity=ctx.currentActivity ?: error("Open PocketPal first")
        check(activity.hasWindowFocus()) { "Focus PocketPal before pasting" }
        val clipboard=ctx.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
        val clip=clipboard.primaryClip ?: error("Clipboard is empty")
        val uri=(0 until clip.itemCount).mapNotNull{clip.getItemAt(it).uri}.firstOrNull{it.scheme=="content" && ctx.contentResolver.getType(it)?.startsWith("image/")==true} ?: error("No accessible image in clipboard; use gallery")
        background(promise){LocalAttachmentBridge.copyImage(ctx,uri.toString())}
      }catch(e:Exception){promise.reject("ATTACHMENT",e.message,e)}
    }
  }
  override fun cancelChatGptPlan(promise:Promise){chatGptPlan.cancel();promise.resolve("{}")}
  private val workspace = LocalWorkspaceBridge(ctx)
  private val picker = AtomicReference<Promise?>(null)
  private data class AutoPieCall(val requestCode:Int,val promise:Promise)
  private val autopie = AtomicReference<AutoPieCall?>(null)
  private val requestSequence = AtomicInteger(6000)
  private val activityListener = object : BaseActivityEventListener() {
    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
      if(requestCode != 5311) {
        val call = autopie.get() ?: return
        if(call.requestCode != requestCode || !autopie.compareAndSet(call,null)) return
        executor.execute {
          try { call.promise.resolve(LocalExternalBridge.autoPieResult(ctx,resultCode,data).toString()) }
          catch(e:Exception) { call.promise.resolve(JSONObject().put("status","unknown").put("reason","Malformed AutoPie result").toString()) }
        }
        return
      }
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
  override fun runtimeInfo(promise:Promise) = background(promise) {
    JSONObject().put("runtime_fingerprint",DevBundleStore.runtime(ctx))
      .put("android_api",android.os.Build.VERSION.SDK_INT)
  }
  override fun cancelWorkspace(promise:Promise){workspace.cancel();promise.resolve("{\"cancel_requested\":true}")}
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
  override fun deviceInventory(kind:String,filter:String,promise:Promise) = background(promise) { LocalExternalBridge.inventory(ctx,kind,filter) }
  override fun launchApp(packageName:String,promise:Promise) = background(promise) { LocalExternalBridge.launch(ctx,packageName) }
  override fun termuxStatus(promise:Promise) = background(promise) { LocalExternalBridge.status(ctx) }
  override fun requestTermuxPermission(promise:Promise) {
    val activity=ctx.currentActivity ?: run { promise.reject("NO_ACTIVITY","Open the app first"); return }
    activity.runOnUiThread {
      try { activity.requestPermissions(arrayOf(LocalExternalBridge.TERMUX_PERMISSION),5313); promise.resolve(JSONObject().put("requested",true).toString()) }
      catch(e:Exception) { promise.reject("PERMISSION",e.message,e) }
    }
  }
  override fun runTermux(language:String,source:String,promise:Promise) = LocalExternalBridge.runTermux(ctx,language,source,promise)
  override fun runAutoPie(command:String,input:String,promise:Promise) {
    val activity=ctx.currentActivity ?: run { promise.reject("NO_ACTIVITY","Open the app first"); return }
    val call=AutoPieCall(requestSequence.incrementAndGet(),promise)
    if(call.requestCode>65000) { promise.reject("LIMIT","Restart app before another recipe");return }
    if(!autopie.compareAndSet(null,call)) { promise.reject("BUSY","An AutoPie activity is already open");return }
    activity.runOnUiThread {
      try {
        activity.startActivityForResult(LocalExternalBridge.autoPieIntent(command,input),call.requestCode)
        Handler(Looper.getMainLooper()).postDelayed({
          if(autopie.compareAndSet(call,null))promise.resolve(JSONObject().put("status","unknown").put("reason","AutoPie callback not received; operation may still be running").toString())
        },120000L)
      } catch(e:Exception) { if(autopie.compareAndSet(call,null))promise.reject("AUTOPIE",e.message,e) }
    }
  }
  override fun screenImage(promise:Promise) = LocalScreenService.windowImage(promise)
  override fun armScreenSession(packageName:String,mode:String,promise:Promise){
    if(mode!="read"&&mode!="control"){promise.reject("SCREEN_SCOPE","Invalid session mode");return}
    LocalScreenService.arm(ctx,packageName,promise,mode=="control",true)
  }
  override fun awaitScreenSetup(promise:Promise){
    val activity=ctx.currentActivity ?: run{promise.reject("NO_ACTIVITY","Open PocketPal first");return}
    val main=Handler(Looper.getMainLooper())
    main.post{
      try {
        if(LocalScreenService.ready()){promise.resolve("{\"status\":\"ready\"}");return@post}
        activity.startActivity(Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS))
        val deadline=android.os.SystemClock.elapsedRealtime()+120000L
        fun poll(){
          if(LocalAgentTaskControl.stopRequested()){promise.reject("CANCELLED","Task stopped");return}
          if(LocalScreenService.ready()&&MainActivity.resumedForChatGptSignIn&&ctx.currentActivity?.hasWindowFocus()==true){promise.resolve("{\"status\":\"ready\"}");return}
          if(android.os.SystemClock.elapsedRealtime()>=deadline){promise.resolve("{\"status\":\"setup_timeout\"}");return}
          main.postDelayed({poll()},400L)
        }
        main.postDelayed({poll()},400L)
      }catch(e:Exception){promise.reject("SCREEN_SETUP",e.message,e)}
    }
  }
  override fun screenStatus(promise:Promise) = LocalScreenService.status(promise)
  override fun armScreen(packageName:String,promise:Promise) = LocalScreenService.arm(ctx,packageName,promise)
  override fun disarmScreen(promise:Promise) = LocalScreenService.disarm(promise)
  override fun screenOp(action:String,snapshot:String,node:String,value:String,promise:Promise) = LocalScreenService.operation(action,snapshot,node,value,promise)
  override fun openAccessibilitySettings(promise:Promise) {
    val activity=ctx.currentActivity ?: run {promise.reject("NO_ACTIVITY","Open the app first");return}
    activity.runOnUiThread{
      try{activity.startActivity(Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS));promise.resolve("{\"opened\":true}")}
      catch(e:Exception){promise.reject("SETTINGS",e.message,e)}
    }
  }
  override fun startAgentTask(id:String,promise:Promise) {
    val activity=ctx.currentActivity ?: run{promise.reject("NO_ACTIVITY","Foreground activity required");return}
    activity.runOnUiThread{
      try{
        LocalAgentTaskControl.begin(id)
        val intent=Intent(ctx,LocalAgentForegroundService::class.java).putExtra("run",id)
        if(android.os.Build.VERSION.SDK_INT>=26)ctx.startForegroundService(intent)else ctx.startService(intent)
        promise.resolve(JSONObject().put("requested",true).toString())
      }catch(e:Exception){LocalAgentTaskControl.complete(id);promise.reject("FOREGROUND",e.message,e)}
    }
  }
  override fun agentTaskStatus(id:String,promise:Promise){promise.resolve(LocalAgentTaskControl.status(id).toString())}
  override fun finishAgentTask(id:String,promise:Promise){
    if(LocalAgentTaskControl.complete(id))ctx.stopService(Intent(ctx,LocalAgentForegroundService::class.java))
    promise.resolve("{\"finished\":true}")
  }
  override fun espOp(action:String,deviceId:Double,payload:String,promise:Promise) {
    if(!deviceId.isFinite()||deviceId!=deviceId.toInt().toDouble()){promise.reject("ESP","Invalid device id");return}
    val stop=try{LocalEspBridge.reserve()}catch(e:Exception){promise.reject("ESP",e.message,e);return}
    try{executor.execute{
      try{promise.resolve(LocalEspBridge.operation(ctx,action,deviceId.toInt(),payload,stop).toString())}
      catch(e:Exception){promise.reject("ESP",e.message,e)}
      finally{LocalEspBridge.release(stop)}
    }}catch(e:Exception){LocalEspBridge.release(stop);promise.reject("ESP",e.message,e)}
  }
  override fun cancelEsp(promise:Promise){LocalEspBridge.cancel();promise.resolve("{}")}
  override fun usbDetail(deviceId:Double,promise:Promise) = background(promise) {
    require(deviceId.isFinite()&&deviceId==deviceId.toInt().toDouble())
    LocalUsbAccess.detail(ctx,deviceId.toInt())
  }
  override fun requestUsbPermission(deviceId:Double,promise:Promise){
    if(!deviceId.isFinite()||deviceId!=deviceId.toInt().toDouble()){promise.reject("USB","Invalid device id");return}
    LocalUsbAccess.request(ctx,deviceId.toInt(),promise)
  }
  override fun runTermuxJob(language:String,source:String,timeoutSeconds:Double,promise:Promise){
    if(!timeoutSeconds.isFinite()||timeoutSeconds<10||timeoutSeconds>600){promise.reject("TIMEOUT","Expected 10–600 seconds");return}
    LocalExternalBridge.runTermux(ctx,language,source,promise,(timeoutSeconds*1000).toLong())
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
    autopie.getAndSet(null)?.promise?.resolve(JSONObject().put("status","unknown").put("reason","Native module closed").toString())
    chatGptPlan.cancel()
    LocalEspBridge.cancel()
    planExecutor.shutdownNow()
    executor.shutdownNow()
    super.invalidate()
  }
}
