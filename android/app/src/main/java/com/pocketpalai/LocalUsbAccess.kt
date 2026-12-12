package com.pocketpal

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.Promise
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/** Android USB permission is for this APK only; it does not grant another
 * process a serial port or permit flashing. No USB data transfer here. */
internal object LocalUsbAccess {
  private val sequence=AtomicInteger(21000)
  private val main=Handler(Looper.getMainLooper())
  private data class Pending(val id:Int,val name:String,val vid:Int,val pid:Int,val promise:Promise,val callback:PendingIntent)
  private val pending=ConcurrentHashMap<String,Pending>()
  private fun manager(context:Context)=context.getSystemService(Context.USB_SERVICE) as? UsbManager ?: error("USB service unavailable")
  private fun find(context:Context,id:Int):UsbDevice=manager(context).deviceList.values.singleOrNull{it.deviceId==id}?:error("Device disconnected or ambiguous")
  fun detail(context:Context,id:Int):JSONObject{
    val m=manager(context);val d=find(context,id)
    return JSONObject().put("device_id",d.deviceId).put("vid",d.vendorId).put("pid",d.productId)
      .put("class",d.deviceClass).put("subclass",d.deviceSubclass).put("protocol",d.deviceProtocol)
      .put("permission",m.hasPermission(d))
      .put("interfaces",JSONArray((0 until d.interfaceCount).map{i->
        val f=d.getInterface(i)
        JSONObject().put("id",f.id).put("class",f.interfaceClass).put("subclass",f.interfaceSubclass)
          .put("protocol",f.interfaceProtocol).put("endpoints",JSONArray((0 until f.endpointCount).map{j->
            val e=f.getEndpoint(j)
            JSONObject().put("address",e.address).put("direction",e.direction).put("type",e.type).put("max_packet_size",e.maxPacketSize)
          }))
      })).put("note","USB descriptor and this app's permission only. No board identification, serial driver or programmer compatibility is implied.")
  }
  fun request(context:Context,id:Int,promise:Promise){
    main.post{
      try{
        val m=manager(context);val d=find(context,id)
        if(m.hasPermission(d)){promise.resolve(detail(context,id).put("status","granted").toString());return@post}
        val token=UUID.randomUUID().toString()
        val intent=Intent(context,LocalUsbPermissionReceiver::class.java).setData(Uri.parse("local-agent-usb://permission/"+token))
        val flags=PendingIntent.FLAG_ONE_SHOT or (if(Build.VERSION.SDK_INT>=31)PendingIntent.FLAG_MUTABLE else 0)
        val callback=PendingIntent.getBroadcast(context,sequence.incrementAndGet(),intent,flags)
        pending[token]=Pending(id,d.deviceName,d.vendorId,d.productId,promise,callback)
        try{m.requestPermission(d,callback)}catch(e:Exception){pending.remove(token);callback.cancel();throw e}
        main.postDelayed({
          pending.remove(token)?.let{it.callback.cancel();it.promise.resolve(JSONObject().put("status","unknown").put("reason","USB permission callback timed out").toString())}
        },60000L)
      }catch(e:Exception){promise.reject("USB_PERMISSION",e.message,e)}
    }
  }
  fun result(context:Context,intent:Intent){
    val token=intent.data?.lastPathSegment?:return
    val p=pending.remove(token)?:return
    try{
      val d=find(context,p.id)
      check(d.deviceName==p.name&&d.vendorId==p.vid&&d.productId==p.pid){"USB device changed"}
      val granted=manager(context).hasPermission(d)
      p.promise.resolve(detail(context,p.id).put("status",if(granted)"granted" else "denied").toString())
    }catch(e:Exception){p.promise.resolve(JSONObject().put("status","unknown").put("reason","Device disappeared or changed").toString())}
  }
}
class LocalUsbPermissionReceiver:BroadcastReceiver(){
  override fun onReceive(context:Context,intent:Intent){LocalUsbAccess.result(context,intent)}
}
