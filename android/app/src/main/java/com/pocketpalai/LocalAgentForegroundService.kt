package com.pocketpal

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/** User-visible, non-sticky service for one active local agent lease.
 * Foreground status improves process priority but does not guarantee JS
 * scheduling, keep a model loaded indefinitely, or revive killed work. */
class LocalAgentForegroundService:Service(){
  private var id:String?=null
  override fun onBind(intent:Intent?):IBinder?=null
  override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int{
    val token=intent?.getStringExtra("run")?:run{stopSelf(startId);return START_NOT_STICKY}
    if(intent?.action==STOP){
      if(!LocalAgentTaskControl.status(token).optBoolean("matches"))return START_NOT_STICKY
      LocalAgentTaskControl.requestStop(token)
      LocalScreenService.revokeNow()
      stopForeground(STOP_FOREGROUND_REMOVE);stopSelf(startId)
      return START_NOT_STICKY
    }
    id=token
    if(!LocalAgentTaskControl.markRunning(token)){stopSelf(startId);return START_NOT_STICKY}
    try{
      val manager=getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if(Build.VERSION.SDK_INT>=26)manager.createNotificationChannel(NotificationChannel(CHANNEL,"Local Agent tasks",NotificationManager.IMPORTANCE_LOW))
      val stopIntent=Intent(this,LocalAgentForegroundService::class.java).setAction(STOP).putExtra("run",token)
      val stop=PendingIntent.getService(this,token.hashCode(),stopIntent,PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      val open=packageManager.getLaunchIntentForPackage(packageName)
      val content=open?.let{PendingIntent.getActivity(this,41,it,PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)}
      val builder=if(Build.VERSION.SDK_INT>=26)Notification.Builder(this,CHANNEL)else Notification.Builder(this)
      builder.setSmallIcon(android.R.drawable.ic_media_play).setContentTitle("Local Agent")
        .setContentText("Выполняется задача. Внешние программы могут работать отдельно.")
        .setOngoing(true).setOnlyAlertOnce(true).addAction(Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel,"Остановить",stop).build())
      if(content!=null)builder.setContentIntent(content)
      val notification=builder.build()
      if(Build.VERSION.SDK_INT>=34)startForeground(NOTIFICATION_ID,notification,ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
      else startForeground(NOTIFICATION_ID,notification)
    }catch(e:Exception){
      LocalAgentTaskControl.requestStop(token);stopSelf(startId)
    }
    return START_NOT_STICKY
  }
  override fun onDestroy(){
    id?.let{LocalAgentTaskControl.requestStop(it)}
    super.onDestroy()
  }
  companion object{
    private const val CHANNEL="local_agent_active_task"
    private const val NOTIFICATION_ID=31415
    private const val STOP="com.engbruns.localagent.STOP_TASK"
  }
}
