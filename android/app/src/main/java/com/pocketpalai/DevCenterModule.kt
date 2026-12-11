package com.pocketpal

import android.content.Intent
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule
import com.pocketpal.specs.NativeDevCenterSpec

@ReactModule(name = NativeDevCenterSpec.NAME)
class DevCenterModule(private val ctx: ReactApplicationContext) : NativeDevCenterSpec(ctx) {
  override fun open() {
    ctx.startActivity(Intent(ctx, DevCenterActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  }
  override fun markHealthy() {
    try { DevBundleStore.healthy(ctx, (ctx.applicationContext as MainApplication).selectedDevBundle) } catch (_: Exception) {}
  }
  override fun record(event: String) { try { DevBundleStore.record(ctx,event) } catch (_: Exception) {} }
}
