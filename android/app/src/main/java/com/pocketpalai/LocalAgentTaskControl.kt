package com.pocketpal

import org.json.JSONObject

/** Process-scoped control for one explicit user-started generation lease.
 * No scheduler or boot/resume replay. Native stop can be read even before
 * JS timers resume. */
internal object LocalAgentTaskControl {
  @Volatile private var run:String?=null
  @Volatile private var running=false
  @Volatile private var stopped=false
  @Synchronized fun begin(id:String){
    require(id.matches(Regex("[A-Za-z0-9_-]{1,120}"))){"Invalid run id"}
    check(run==null||run==id){"Another foreground task is active"}
    run=id;running=false;stopped=false
  }
  @Synchronized fun markRunning(id:String):Boolean{
    if(run!=id||stopped)return false
    running=true;return true
  }
  @Synchronized fun requestStop(id:String){
    if(run==id){stopped=true;running=false}
  }
  @Synchronized fun complete(id:String):Boolean{
    if(run!=id)return false
    run=null;running=false;stopped=false;return true
  }
  @Synchronized fun activeRunId():String?=if(stopped)null else run
  fun stopRequested():Boolean=run!=null&&stopped
  @Synchronized fun status(id:String):JSONObject=JSONObject().put("matches",run==id)
    .put("running",run==id&&running).put("stop_requested",run==id&&stopped)
}
