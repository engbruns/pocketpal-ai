package com.pocketpal

import android.app.Activity
import android.app.ActivityManager
import android.app.AlertDialog
import android.content.Intent
import android.os.Bundle
import android.os.Process
import android.text.InputType
import android.widget.*
import android.view.ViewGroup
import java.util.concurrent.Executors

/** Native recovery UI in a separate process, works even if the JS bundle crashes. */
class DevCenterActivity : Activity() {
  private lateinit var status: TextView
  private lateinit var checksum: EditText
  private val worker = Executors.newSingleThreadExecutor()
  private var busy = false
  private var expected = ""
  private fun refresh() {
    status.text = "Native core 0.5.0-alpha.dev1\nRuntime: " + DevBundleStore.runtime(this) +
      "\nSelected: " + DevBundleStore.status(this)
  }
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      val p = (20 * resources.displayMetrics.density).toInt()
      setPadding(p,p,p,p)
    }
    fun label(value: String) = TextView(this).apply { text = value; textSize = 16f; root.addView(this) }
    fun button(value: String, action: () -> Unit) = Button(this).apply {
      text = value; setOnClickListener { if (!busy) action() }; root.addView(this)
    }
    label("Local Agent · Dev Center")
    status = label("")
    label("Import ONLY a package you trust from your project's GitHub Releases. The SHA-256 checks bytes, not author identity. Imported JS runs with this app's permissions. Stop agent tasks before updating.")
    checksum = EditText(this).apply {
      hint = "SHA-256 (64 hex characters)"
      inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
      setSingleLine(false)
      root.addView(this)
    }
    button("Select update ZIP") {
      expected = checksum.text.toString().trim()
      if (!Regex("[a-fA-F0-9]{64}").matches(expected)) {
        message("Paste the package SHA-256 first.")
      } else {
        AlertDialog.Builder(this).setTitle("Trust this update?")
          .setMessage("Only select your own verified build. This changes executable JavaScript.")
          .setNegativeButton("Cancel", null)
          .setPositiveButton("Select") { _, _ ->
            startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
              addCategory(Intent.CATEGORY_OPENABLE); type = "application/zip"
            }, 1)
          }.show()
      }
    }
    button("Restart Local Agent") {
      AlertDialog.Builder(this).setTitle("Restart application?")
        .setMessage("Stop current inference and external tasks first. Restart closes the main app process.")
        .setNegativeButton("Cancel",null).setPositiveButton("Restart") { _, _ -> restart() }.show()
    }
    button("Rollback to APK bundle") {
      AlertDialog.Builder(this).setTitle("Return to built-in JS?")
        .setMessage("Does not remove models or chat data. Changes take effect on restart.")
        .setNegativeButton("Cancel", null).setPositiveButton("Rollback") { _, _ ->
          DevBundleStore.rollback(this); refresh(); restart()
        }.show()
    }
    button("Export agent event log") {
      startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE); type = "text/plain"
        putExtra(Intent.EXTRA_TITLE, "local-agent-events.txt")
      }, 2)
    }
    label("Metro: use the separate developer build (prodDebug). This release uses local bundles and does not connect to a development server automatically.")
    setContentView(ScrollView(this).apply { addView(root, ViewGroup.LayoutParams(-1,-2)) })
    refresh()
  }
  override fun onResume() { super.onResume(); if (::status.isInitialized) refresh() }
  private fun message(value: String) {
    AlertDialog.Builder(this).setMessage(value).setPositiveButton("OK",null).show()
  }
  private fun restart() {
    val am = getSystemService(ACTIVITY_SERVICE) as ActivityManager
    am.runningAppProcesses?.filter { it.processName == packageName }?.forEach { Process.killProcess(it.pid) }
    startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
    finish()
  }
  @Deprecated("Activity result API retained for this small native recovery screen")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode,resultCode,data)
    val uri = data?.data ?: return
    if (resultCode != RESULT_OK) return
    if (requestCode == 1) {
      busy = true
      val hash = expected
      worker.execute {
        val result = runCatching { DevBundleStore.importPackage(applicationContext, uri, hash) }
        runOnUiThread {
          busy = false; refresh()
          message(result.fold({ "Verified and staged. Press Restart Local Agent." }, { it.message ?: "Import failed" }))
        }
      }
    } else if (requestCode == 2) {
      try { contentResolver.openOutputStream(uri)?.use { it.write(DevBundleStore.logs(this)) }
        ?: error("Cannot open export destination"); message("Log exported") }
      catch (e: Exception) { message(e.message ?: "Export failed") }
    }
  }
  override fun onDestroy() { worker.shutdown(); super.onDestroy() }
}
