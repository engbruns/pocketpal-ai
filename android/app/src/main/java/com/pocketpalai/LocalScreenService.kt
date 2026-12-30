package com.pocketpal

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.content.Intent
import android.graphics.Rect
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.facebook.react.bridge.Promise
import org.json.JSONArray
import org.json.JSONObject
import java.util.ArrayDeque
import java.util.UUID

/**
 * Explicitly enabled Android service, armed by the user for one visible
 * package for at most five minutes and revoked at run end. Explicit on-demand
 * window observations, no passive capture, global coordinates or event logging. Snapshot-local node
 * identifiers must be revalidated against the current window before action.
 */
class LocalScreenService : AccessibilityService() {
  private data class Scope(val pkg:String,val until:Long,val control:Boolean,val taskId:String?,val session:String=UUID.randomUUID().toString())
  private data class Target(val path:List<Int>,val signature:String)
  private data class Snapshot(val id:String,val window:Int,val pkg:String,val created:Long,val targets:List<Target>,val nodes:JSONArray)
  private var latest:Snapshot?=null
  private var actions=0
  override fun onServiceConnected() {
    super.onServiceConnected()
    instance=this
    configureEvents()
  }
  override fun onAccessibilityEvent(event:AccessibilityEvent?) { /* No passive capture. */ }
  override fun onInterrupt(){clearScope()}
  override fun onDestroy(){
    clearScope()
    if(instance===this)instance=null
    super.onDestroy()
  }
  private fun configureEvents(){
    runCatching { val info=serviceInfo;info.packageNames=arrayOf(scope?.pkg?:packageName);serviceInfo=info }
  }
  private fun clearScope(){
    scope=null;latest=null;actions=0;configureEvents()
  }
  private fun activeScope():Scope {
    check(!LocalAgentTaskControl.stopRequested()){"Agent task stopped"}
    val s=scope ?: error("No user-armed application scope")
    if(s.taskId!=null&&LocalAgentTaskControl.activeRunId()!=s.taskId){clearScope();error("Screen task ended")}
    if(SystemClock.elapsedRealtime()>=s.until){clearScope();error("Screen scope expired")}
    return s
  }
  private fun root(s:Scope):AccessibilityNodeInfo {
    val active=rootInActiveWindow
    if(active!=null&&active.packageName?.toString()==s.pkg)return active
    // Select only the unique visible application window of the armed package.
    val candidates=windows.filter{it.type==android.view.accessibility.AccessibilityWindowInfo.TYPE_APPLICATION}
        .mapNotNull{it.root}.filter{it.packageName?.toString()==s.pkg&&it.isVisibleToUser}
    check(candidates.size==1) { "Selected application has no unique visible accessible window; open it in split screen or focus it" }
    return candidates.single()
  }
  private fun sensitive(n:AccessibilityNodeInfo):Boolean {
    if(n.isPassword)return true
    if(android.os.Build.VERSION.SDK_INT>=34 && n.isAccessibilityDataSensitive)return true
    val labels=listOf(n.text,n.contentDescription,n.viewIdResourceName,if(android.os.Build.VERSION.SDK_INT>=26)n.hintText else null).joinToString(" ").lowercase()
    // Refuse obvious authentication, payment or permission controls rather
    // than trying to automate them. Labels alone are not a security guarantee.
    return listOf("password","passcode","pin code","otp","cvv","card number","credit card","purchase","buy now","pay now","grant permission","allow permission","пароль","код подтверждения","номер карты","оплатить","разрешить доступ").any{labels.contains(it)}
  }
  private fun signature(n:AccessibilityNodeInfo):String {
    val rect=Rect();n.getBoundsInScreen(rect)
    return listOf(n.windowId,n.packageName,n.className,n.viewIdResourceName,n.text,n.contentDescription,
      n.isClickable,n.isLongClickable,n.isEditable,n.isScrollable,n.isEnabled,rect.flattenToString()).joinToString("\u001f")
  }
  private fun capture():Snapshot {
    val s=activeScope();val r=root(s)
    val queue=ArrayDeque<Pair<AccessibilityNodeInfo,List<Int>>>()
    queue.add(Pair(r,emptyList()))
    val targets=ArrayList<Target>();val nodes=JSONArray()
    var scanned=0
    while(queue.isNotEmpty()){
      val (n,path)=queue.removeFirst()
      check(++scanned<=300) { "Window too large to safely inspect in this checkpoint" }
      check(n.packageName?.toString()==s.pkg) { "Unexpected embedded package" }
      check(!sensitive(n)) { "Sensitive control detected; complete this screen manually" }
      if(n.isVisibleToUser){
        val rect=Rect();n.getBoundsInScreen(rect)
        val label=(n.text?.toString().orEmpty()).take(220)
        val desc=n.contentDescription?.toString().orEmpty().take(220)
        if(label.isNotBlank()||desc.isNotBlank()||n.isClickable||n.isEditable||n.isScrollable){
          check(targets.size<120) { "Too many actionable nodes" }
          val actions=JSONArray()
          if(n.isEnabled&&n.isClickable)actions.put("click")
          if(n.isEnabled&&n.isLongClickable)actions.put("long_click")
          if(n.isEnabled&&n.isEditable)actions.put("set_text")
          if(n.isEnabled&&n.isScrollable){actions.put("scroll_forward");actions.put("scroll_backward")}
          nodes.put(JSONObject().put("id",targets.size.toString()).put("text",label)
            .put("description",desc).put("class",n.className?.toString().orEmpty())
            .put("view_id",n.viewIdResourceName?:JSONObject.NULL)
            .put("bounds",JSONArray(listOf(rect.left,rect.top,rect.right,rect.bottom)))
            .put("actions",actions).put("enabled",n.isEnabled))
          targets.add(Target(path,signature(n)))
        }
      }
      for(i in 0 until n.childCount)n.getChild(i)?.let{queue.add(Pair(it,path+i))}
    }
    return Snapshot(UUID.randomUUID().toString(),r.windowId,s.pkg,SystemClock.elapsedRealtime(),targets,nodes).also{latest=it}
  }
  private fun json(s:Snapshot):JSONObject = JSONObject().put("snapshot_id",s.id).put("package",s.pkg)
    .put("nodes",s.nodes).put("valid_for_ms",60000)
    .put("note","A snapshot is observed state, not evidence that a requested task is completed")
  /** Explicit composer action, not an unattended screenshot stream.
   * Check the selected package, visible window and sensitive nodes both before
   * and after capture. Protected windows are rejected by the Android API. */
  private fun image(promise:Promise,inline:Boolean=false){
    check(android.os.Build.VERSION.SDK_INT>=34) { "Window screenshots require Android 14+" }
    val before=capture()
    val allowed=activeScope()
    takeScreenshotOfWindow(before.window,mainExecutor,object:AccessibilityService.TakeScreenshotCallback{
      override fun onFailure(errorCode:Int){promise.reject("SCREEN_IMAGE","Window capture unavailable (Android error "+errorCode+"); use manual screenshot")}
      override fun onSuccess(result:AccessibilityService.ScreenshotResult){
        try {
          result.hardwareBuffer.use { buffer ->
            val after=capture()
            check(activeScope()==allowed&&after.pkg==before.pkg&&after.window==before.window) { "Window or permission changed" }
            val raw=android.graphics.Bitmap.wrapHardwareBuffer(buffer,result.colorSpace) ?: error("No image")
            try{
              val software=raw.copy(android.graphics.Bitmap.Config.ARGB_8888,false) ?: error("No image")
              try {
                val image=if(inline)LocalAttachmentBridge.encodeWindow(software) else LocalAttachmentBridge.saveWindow(this@LocalScreenService,software)
                if(inline)image.put("observation",json(after))
                promise.resolve(image.put("package",before.pkg).toString())
              }
              finally{software.recycle()}
            }finally{raw.recycle()}
          }
        }catch(e:Exception){promise.reject("SCREEN_IMAGE",e.message,e)}
      }
    })
  }
  // Consequential controls are not eligible for autonomous node actions.
  // Labels cannot guarantee semantic safety; unknown effects still stop the run.
  private fun consequential(n:AccessibilityNodeInfo):Boolean {
    val q=ArrayDeque<AccessibilityNodeInfo>();q.add(n);var count=0
    val risk=Regex("\\b(send|submit|delete|uninstall|install|purchase|pay|transfer|reset|grant|allow|share|sign in|log in|pair|confirm|authorize)\\b|отправить|удалить|установить|оплатить|перевести|сбросить|разрешить|поделиться|войти|сопряжение|подтвердить",RegexOption.IGNORE_CASE)
    while(q.isNotEmpty()){
      val item=q.removeFirst()
      if(++count>40)return true
      if(sensitive(item)||risk.containsMatchIn(listOf(item.text,item.contentDescription,item.hintText).joinToString(" ")))return true
      for(i in 0 until item.childCount)item.getChild(i)?.let{q.add(it)}
    }
    return false
  }
  private fun afterAction(s:Scope,promise:Promise,deadline:Long){
    try{
      check(activeScope()==s){"Screen scope changed"}
      val after=capture()
      promise.resolve(json(after).put("status","observed").put("action_accepted",true).put("task_verified",false).toString())
    }catch(e:Exception){
      if(scope==s&&!LocalAgentTaskControl.stopRequested()&&SystemClock.elapsedRealtime()<deadline){
        main.postDelayed({afterAction(s,promise,deadline)},250L)
      }else promise.resolve(JSONObject().put("status","unknown").put("action_accepted",true).put("reason","Action accepted; selected window is not inspectable after action. Do not replay.").toString())
    }
  }
  private fun openSelected(promise:Promise){
    val s=activeScope()
    val visible=runCatching{root(s)}.isSuccess
    if(!visible){
      val intent=packageManager.getLaunchIntentForPackage(s.pkg)?:error("Selected app has no launcher")
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      startActivity(intent)
    }
    val deadline=SystemClock.elapsedRealtime()+8000L
    fun poll(){
      try{
        check(activeScope()==s){"Screen scope changed"}
        val result=capture()
        promise.resolve(json(result).put("status","observed").put("launched",!visible).toString())
      }catch(e:Exception){
        if(scope==s&&!LocalAgentTaskControl.stopRequested()&&SystemClock.elapsedRealtime()<deadline)
          main.postDelayed({poll()},350L)
        else promise.resolve(JSONObject().put("status","window_unavailable").put("reason",e.message?:"Selected window unavailable").put("note","Open the approved app manually or in split screen, then use snapshot. No UI action has been executed.").toString())
      }
    }
    main.postDelayed({poll()},if(visible)0L else 500L)
  }
  private fun returnChat(promise:Promise){
    val s=activeScope()
    val active=rootInActiveWindow?.packageName?.toString()
    val ownVisible=active==packageName||windows.any{it.type==android.view.accessibility.AccessibilityWindowInfo.TYPE_APPLICATION&&it.root?.packageName?.toString()==packageName}
    if(ownVisible){promise.resolve("{\"status\":\"chat_visible\"}");return}
    check(active==s.pkg){"Another app is active; return to chat manually"}
    val intent=packageManager.getLaunchIntentForPackage(packageName)?:error("Chat launcher unavailable")
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    startActivity(intent)
    val deadline=SystemClock.elapsedRealtime()+5000L
    fun poll(){
      val visible=rootInActiveWindow?.packageName?.toString()==packageName||
        windows.any{it.type==android.view.accessibility.AccessibilityWindowInfo.TYPE_APPLICATION&&it.root?.packageName?.toString()==packageName&&it.root?.isVisibleToUser==true}
      if(visible){promise.resolve("{\"status\":\"chat_visible\"}");return}
      if(scope==s&&!LocalAgentTaskControl.stopRequested()&&SystemClock.elapsedRealtime()<deadline)
        main.postDelayed({poll()},250L)
      else promise.resolve("{\"status\":\"return_unverified\",\"note\":\"Use the active task notification to return to PocketPal if necessary.\"}")
    }
    main.postDelayed({poll()},350L)
  }
  private fun back(id:String,promise:Promise){
    val s=activeScope();check(s.control){"Session permits observation only"};check(actions<30){"Screen action budget exhausted"}
    val old=latest?:error("Read a fresh snapshot first")
    check(old.id==id&&old.pkg==s.pkg&&SystemClock.elapsedRealtime()-old.created<=60000){"Stale snapshot; read again"}
    // BACK is permitted only with the approved application in the active window.
    // It may leave the app; in that case we never inspect the next package.
    val active=rootInActiveWindow?:error("No active application")
    check(active.packageName?.toString()==s.pkg&&active.windowId==old.window){"Selected application must have focus for Back"}
    val current=capture()
    check(current.window==old.window){"Window changed; read again"}
    latest=null;actions++
    if(!performGlobalAction(GLOBAL_ACTION_BACK)){promise.resolve("{\"status\":\"failed\",\"action_accepted\":false}");return}
    main.postDelayed({afterAction(s,promise,SystemClock.elapsedRealtime()+3500L)},350L)
  }
  private fun apply(action:String,id:String,node:String,value:String,promise:Promise){
    val s=activeScope();check(s.control){"Session permits observation only"};check(actions<30){"Screen action budget exhausted"}
    val old=latest?:error("Read a fresh snapshot first")
    check(old.id==id&&old.pkg==s.pkg&&SystemClock.elapsedRealtime()-old.created<=60000) { "Stale snapshot; read again" }
    val i=node.toIntOrNull()?:error("Use an exact snapshot node id")
    val target=old.targets.getOrNull(i)?:error("Unknown snapshot node")
    val current=capture() // inspect the entire current tree for changes/sensitive controls
    check(current.window==old.window) { "Window changed; read again" }
    val fresh=current.targets.firstOrNull{it.path==target.path}
    check(fresh?.signature==target.signature) { "Node changed; read again" }
    var n=root(s)
    for(index in target.path)n=n.getChild(index)?:error("Node no longer exists")
    check(n.windowId==old.window&&signature(n)==target.signature&&n.isVisibleToUser&&n.isEnabled&&!sensitive(n)) { "Node changed or is unavailable" }
    if(action in setOf("click","long_click","set_text"))check(!consequential(n)){"This control needs manual confirmation outside screen automation; no action performed"}
    val code=when(action){
      "click"-> {check(n.isClickable);AccessibilityNodeInfo.ACTION_CLICK}
      "long_click"->{check(n.isLongClickable);AccessibilityNodeInfo.ACTION_LONG_CLICK}
      "set_text"->{check(n.isEditable&&!n.isPassword&&value.length<=500&&!value.contains('\u0000'));AccessibilityNodeInfo.ACTION_SET_TEXT}
      "scroll_forward"->{check(n.isScrollable);AccessibilityNodeInfo.ACTION_SCROLL_FORWARD}
      "scroll_backward"->{check(n.isScrollable);AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD}
      else->error("Unsupported action")
    }
    latest=null // one action per snapshot; never reuse an old target
    val args=if(action=="set_text")Bundle().apply{putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,value)}else null
    actions++
    val accepted=if(args==null)n.performAction(code)else n.performAction(code,args)
    if(!accepted){promise.resolve(JSONObject().put("status","failed").put("action_accepted",false).toString());return}
    main.postDelayed({afterAction(s,promise,SystemClock.elapsedRealtime()+3500L)},350L)
  }
  companion object {
    @Volatile private var instance:LocalScreenService?=null
    private var scope:Scope?=null
    private val main=Handler(Looper.getMainLooper())
    private fun blocked(pkg:String,own:String):Boolean {
      val p=pkg.lowercase()
      return pkg==own||p=="android"||p.contains("permissioncontroller")||p.contains("packageinstaller")||
        p.contains("systemui")||p.contains("settings")||p.contains("bank")||p.contains("wallet")||
        p.contains("authenticator")||p=="com.termux"||p=="com.autopi"
    }
    fun ready():Boolean=instance!=null
    fun status(promise:Promise){
      main.post{
        val s=scope;val left=if(s==null)0L else (s.until-SystemClock.elapsedRealtime()).coerceAtLeast(0)
        if(s!=null&&left==0L)instance?.clearScope()
        promise.resolve(JSONObject().put("service_enabled",instance!=null)
          .put("armed",instance!=null&&left>0).put("package",if(left>0)s?.pkg?:JSONObject.NULL else JSONObject.NULL)
          .put("remaining_ms",left).put("mode",if(left>0&&s?.control==true)"control" else "read").toString())
      }
    }
    fun arm(context:Context,pkg:String,promise:Promise,control:Boolean=true,taskBound:Boolean=false){
      main.post{
        try{
          val service=instance?:error("Enable the service manually in Android Accessibility settings")
          require(pkg.matches(Regex("[A-Za-z0-9_.]{1,200}"))&&!blocked(pkg,context.packageName)) { "Application scope is not supported" }
          check(context.packageManager.getLaunchIntentForPackage(pkg)!=null) { "Choose exact installed launcher package" }
          val task=if(taskBound)LocalAgentTaskControl.activeRunId()?:error("No active user task")else null
          scope=Scope(pkg,SystemClock.elapsedRealtime()+300000L,control,task);service.latest=null;service.actions=0;service.configureEvents()
          val armed=scope
          main.postDelayed({if(scope==armed)instance?.clearScope()},300000L)
          promise.resolve(JSONObject().put("armed",true).put("package",pkg).put("duration_ms",300000).put("mode",if(control)"control" else "read").toString())
        }catch(e:Exception){promise.reject("SCREEN_SCOPE",e.message,e)}
      }
    }
    fun revokeNow(){main.post{scope=null;instance?.clearScope()}}
    fun disarm(promise:Promise){
      main.post{scope=null;instance?.clearScope();promise.resolve("{\"armed\":false}")}
    }
    fun windowImage(promise:Promise){
      main.post{
        try{val service=instance?:error("Enable PocketPal Accessibility first");service.image(promise)}
        catch(e:Exception){promise.reject("SCREEN_IMAGE",e.message,e)}
      }
    }
    fun operation(action:String,snapshot:String,node:String,value:String,promise:Promise){
      main.post{
        try{
          val service=instance?:error("Accessibility service not enabled")
          when(action){
            "snapshot"->promise.resolve(service.json(service.capture()).toString())
            "observe"->service.image(promise,true)
            "open"->service.openSelected(promise)
            "return"->service.returnChat(promise)
            "back"->service.back(snapshot,promise)
            else->service.apply(action,snapshot,node,value,promise)
          }
        }catch(e:Exception){promise.reject("SCREEN",e.message,e)}
      }
    }
  }
}
