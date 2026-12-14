package com.pocketpal

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.usb.UsbManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.Promise
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

internal object LocalExternalBridge {
  const val TERMUX_PERMISSION = "com.termux.permission.RUN_COMMAND"
  private const val TERMUX = "com.termux"
  private val sequence = AtomicInteger(10000)
  private val handler = Handler(Looper.getMainLooper())
  private data class Pending(val promise: Promise, val callback: PendingIntent)
  private val pending = ConcurrentHashMap<String,Pending>()
  private fun installed(context: Context, packageName: String): Boolean =
    runCatching { context.packageManager.getPackageInfo(packageName,0); true }.getOrDefault(false)
  fun status(context: Context): JSONObject =
    JSONObject().put("installed",installed(context,TERMUX)).put("permission",
      context.checkSelfPermission(TERMUX_PERMISSION)==PackageManager.PERMISSION_GRANTED)
      .put("external_apps_configuration","not_probed").put("autopie_installed",installed(context,"com.autopi"))
  fun runTermux(context: Context, language: String, source: String, promise: Promise, timeoutMs:Long=45000L) {
    try {
      require(timeoutMs in 10000L..600000L){"Invalid timeout"}
      check(!LocalAgentTaskControl.stopRequested()){"Agent task stopped"}
      require(language == "python" || language == "bash") { "Unsupported interpreter" }
      require(source.isNotBlank() && source.toByteArray(Charsets.UTF_8).size<=8000 && !source.contains('\u0000')) { "Expected script up to 8 KB" }
      check(installed(context,TERMUX)) { "Termux is not installed" }
      check(context.checkSelfPermission(TERMUX_PERMISSION)==PackageManager.PERMISSION_GRANTED) { "Enable Run commands in Termux environment in Android permissions" }
      val token = UUID.randomUUID().toString()
      val callbackIntent = Intent(context,LocalTermuxResultReceiver::class.java).setData(Uri.parse("local-agent-termux://result/" + token))
      val flags = PendingIntent.FLAG_ONE_SHOT or (if(Build.VERSION.SDK_INT>=31) PendingIntent.FLAG_MUTABLE else 0)
      val callback = PendingIntent.getBroadcast(context,sequence.incrementAndGet(),callbackIntent,flags)
      pending[token] = Pending(promise,callback)
      // Documented Termux RUN_COMMAND integration. A separate confirmation in
      // the JS tool shows the exact source before the external interpreter runs.
      val command = Intent("com.termux.RUN_COMMAND")
        .setClassName(TERMUX,"com.termux.app.RunCommandService")
        .putExtra("com.termux.RUN_COMMAND_PATH","/data/data/com.termux/files/usr/bin/" + language)
        .putExtra("com.termux.RUN_COMMAND_ARGUMENTS",arrayOf("-c",source))
        .putExtra("com.termux.RUN_COMMAND_BACKGROUND",true)
        // RUN_COMMAND_SERVICE extra, not TERMUX_SERVICE.EXTRA_PENDING_INTENT.
        .putExtra("com.termux.RUN_COMMAND_PENDING_INTENT",callback)
      try {
        context.startService(command)
      } catch (e: Exception) {
        pending.remove(token); callback.cancel()
        promise.reject("TERMUX_START","Termux did not accept service start: " + (e.message ?: "unknown"),e)
        return
      }
      handler.postDelayed({
        pending.remove(token)?.let { p ->
          p.callback.cancel()
          p.promise.resolve(JSONObject().put("status","unknown").put("reason","No callback; command may still be running. Do not retry automatically.").toString())
        }
      },timeoutMs)
    } catch(e: Exception) { promise.reject("TERMUX",e.message,e) }
  }
  fun result(intent: Intent) {
    val token = intent.data?.lastPathSegment ?: return
    val entry = pending.remove(token) ?: return
    try {
      val result = intent.getBundleExtra("result") ?: error("Missing Termux result bundle")
      fun int(key: String): Int? {
        val value = result.get(key)
        return (value as? Number)?.toInt() ?: value?.toString()?.toIntOrNull()
      }
      val err = int("err")
      val exit = int("exitCode")
      val stdout = result.getString("stdout").orEmpty()
      val stderr = result.getString("stderr").orEmpty()
      val status = when { err != null && err != -1 -> "failed"; exit == null -> "unknown"; exit == 0 -> "ok"; else -> "failed" }
      entry.promise.resolve(JSONObject().put("status",status).put("exit_code",exit ?: JSONObject.NULL)
        .put("stdout",stdout.take(12000)).put("stderr",stderr.take(4000))
        .put("truncated",stdout.length>12000 || stderr.length>4000 || (int("stdout_original_length") ?: stdout.length)>stdout.length)
        .put("termux_error",err ?: JSONObject.NULL).put("message",result.getString("errmsg").orEmpty().take(400)).toString())
    } catch(e:Exception) {
      entry.promise.resolve(JSONObject().put("status","unknown").put("reason","Malformed Termux callback; execution outcome unknown").toString())
    }
  }
  private fun launchers(context: Context) = context.packageManager.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER),0)
    .distinctBy { it.activityInfo.packageName }
  fun inventory(context: Context, kind: String, filter: String): JSONObject {
    require(filter.length<=120) { "Filter too long" }
    if (kind == "apps") {
      val apps = launchers(context).map {
        Pair(it.activityInfo.packageName,it.loadLabel(context.packageManager).toString())
      }.filter { (pkg,label) -> pkg.contains(filter,ignoreCase=true)||label.contains(filter,ignoreCase=true) }
        .sortedWith(compareBy<Pair<String,String>> { it.second.lowercase() }.thenBy { it.first })
      return JSONObject().put("apps",JSONArray(apps.take(80).map { (pkg,label) -> JSONObject().put("package",pkg).put("label",label) }))
        .put("truncated",apps.size>80)
    }
    require(kind == "usb") { "Unsupported inventory" }
    val manager = context.getSystemService(Context.USB_SERVICE) as? UsbManager ?: error("USB service unavailable")
    val devices = manager.deviceList.values.sortedBy { it.deviceId }
    return JSONObject().put("devices",JSONArray(devices.map { d ->
      JSONObject().put("device_id",d.deviceId).put("vid",d.vendorId).put("pid",d.productId)
        .put("class",d.deviceClass).put("interface_count",d.interfaceCount).put("permission",manager.hasPermission(d))
    })).put("note","Enumeration only; not a serial or flashing capability")
  }
  fun launch(context: Context, packageName: String): JSONObject {
    require(packageName.length<=200 && packageName.matches(Regex("[A-Za-z0-9_.]+"))) { "Expected exact package name" }
    check(launchers(context).any { it.activityInfo.packageName == packageName }) { "No visible launcher for this package" }
    val intent = context.packageManager.getLaunchIntentForPackage(packageName) ?: error("Launch intent unavailable")
    context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    return JSONObject().put("intent_dispatched",true).put("package",packageName).put("foreground_verified",false)
  }
  fun autoPieIntent(command: String,input: String): Intent {
    require(command.isNotBlank() && command.length<=200 && input.length<=4000) { "Invalid AutoPie recipe or input" }
    return Intent(Intent.ACTION_MAIN).setClassName("com.autopi","com.autopi.DirectCommandActivity")
      .putExtra("commandId",command).putExtra("input",input).putExtra("async",false)
      .putExtra("processId",sequence.incrementAndGet())
  }
  fun autoPieResult(context: Context, resultCode: Int, data: Intent?): JSONObject {
    val reported = data?.getStringExtra("status") ?: "unknown"
    val status = if (reported=="ok" && resultCode!=Activity.RESULT_OK) "unknown" else reported
    val log = data?.extras?.get("logFile")
    val uri = when(log) { is Uri -> log; is String -> Uri.parse(log); else -> null }
    val answer = JSONObject().put("status",status).put("activity_result",resultCode)
      .put("process_id",data?.extras?.get("processId")?.toString() ?: JSONObject.NULL)
      .put("log_available",false)
    if (uri?.scheme == "content" && (uri.authority == "com.autopi" || uri.authority?.startsWith("com.autopi.") == true)) {
      // Read only the URI supplied by this activity result; never take a URI
      // from model arguments. The resolver enforces the returned read grant.
      runCatching {
        context.contentResolver.openInputStream(uri)?.use { input ->
          val out = ByteArrayOutputStream()
          val buf = ByteArray(4096)
          while(out.size()<12000) {
            val n = input.read(buf,0,minOf(buf.size,12000-out.size()))
            if(n<0)break
            out.write(buf,0,n)
          }
          answer.put("log_available",true).put("log",out.toString("UTF-8"))
            .put("log_may_be_truncated",out.size()>=12000)
        }
      }
    }
    return answer
  }
}

/** Non-exported receiver; result can enter through the one-shot explicit
 * PendingIntent created for the user-approved command. */
class LocalTermuxResultReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context,intent: Intent) { LocalExternalBridge.result(intent) }
}
