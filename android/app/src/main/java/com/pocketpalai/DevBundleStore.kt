package com.pocketpal

import android.content.Context
import android.net.Uri
import android.util.AtomicFile
import org.json.JSONObject
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.security.MessageDigest
import java.util.zip.ZipFile

/** Developer-only, manually selected local packages. No automatic network loader. */
object DevBundleStore {
  private const val LIMIT = 48L * 1024 * 1024
  private val shaPattern = Regex("[a-f0-9]{64}")
  private fun dir(ctx: Context) = File(ctx.noBackupFilesDir, "local-agent-dev").apply { mkdirs() }
  private fun state(ctx: Context) = AtomicFile(File(dir(ctx), "selection.json"))
  private fun bundle(ctx: Context, id: String) = File(dir(ctx), "$id.bundle")
  fun runtime(ctx: Context): String = try {
    ctx.assets.open("local-agent-runtime.txt").bufferedReader().use { it.readText().trim() }
  } catch (_: Exception) { "unavailable" }
  private fun read(ctx: Context): JSONObject = try {
    JSONObject(String(state(ctx).readFully(), Charsets.UTF_8))
  } catch (_: Exception) { JSONObject() }
  private fun write(ctx: Context, data: JSONObject) {
    val file = state(ctx)
    val stream = file.startWrite()
    try { stream.write(data.toString().toByteArray(Charsets.UTF_8)); file.finishWrite(stream) }
    catch (e: Exception) { file.failWrite(stream); throw e }
  }
  private fun copyLimited(input: InputStream, output: OutputStream, limit: Long) {
    val bytes = ByteArray(64 * 1024)
    var count = 0L
    while (true) {
      val n = input.read(bytes)
      if (n < 0) break
      count += n
      require(count <= limit) { "File exceeds allowed size" }
      output.write(bytes, 0, n)
    }
  }
  private fun digest(file: File): String {
    val md = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
      val bytes = ByteArray(64 * 1024)
      while (true) {
        val n = input.read(bytes)
        if (n < 0) break
        md.update(bytes, 0, n)
      }
    }
    return md.digest().joinToString("") { "%02x".format(it.toInt() and 0xff) }
  }
  @Synchronized fun importPackage(ctx: Context, uri: Uri, expected: String): String {
    val wanted = expected.trim().lowercase()
    require(shaPattern.matches(wanted)) { "Enter SHA-256 from the trusted GitHub release" }
    val runtime = runtime(ctx)
    require(shaPattern.matches(runtime)) { "This native build has no compatibility fingerprint" }
    val zip = File.createTempFile("import-", ".zip", dir(ctx))
    val temp = File.createTempFile("bundle-", ".tmp", dir(ctx))
    try {
      val input = ctx.contentResolver.openInputStream(uri) ?: error("Cannot open selected file")
      input.use { i -> zip.outputStream().use { o -> copyLimited(i, o, LIMIT) } }
      require(digest(zip) == wanted) { "Package SHA-256 mismatch" }
      val metadata = ZipFile(zip).use { z ->
        val names = z.entries().toList().map { it.name }
        require(names.size == 2 && names.toSet() == setOf("manifest.json", "index.android.bundle")) { "Unexpected package entries" }
        val manifest = z.getEntry("manifest.json")
        require(manifest.size in 1..8192) { "Invalid manifest size" }
        val out = java.io.ByteArrayOutputStream()
        z.getInputStream(manifest).use { copyLimited(it, out, 8192) }
        val info = JSONObject(out.toString("UTF-8"))
        require(info.getInt("format") == 1 && info.getString("runtime") == runtime) { "Native runtime mismatch: install matching APK" }
        val entry = z.getEntry("index.android.bundle")
        require(entry.size in 1..LIMIT) { "Invalid bundle size" }
        z.getInputStream(entry).use { i -> temp.outputStream().use { o -> copyLimited(i, o, LIMIT) } }
        require(digest(temp) == info.getString("bundleSha256")) { "Bundle SHA-256 mismatch" }
        info
      }
      val target = bundle(ctx, wanted)
      if (target.exists()) {
        require(digest(target) == metadata.getString("bundleSha256")) { "Existing bundle differs; rollback first" }
      } else {
        require(temp.setReadOnly()) { "Cannot protect bundle file" }
        require(temp.renameTo(target)) { "Cannot store bundle" }
      }
      write(ctx, JSONObject().put("id", wanted).put("runtime", runtime)
        .put("bundleSha256", metadata.getString("bundleSha256")).put("phase", "staged")
        .put("revision", metadata.optString("revision", "unknown").take(64)))
      return wanted
    } finally { zip.delete(); temp.delete() }
  }
  /** Called once per app process; a trial that did not finish mounting is not retried. */
  @Synchronized fun select(ctx: Context): String? {
    val info = read(ctx)
    val id = info.optString("id")
    if (!shaPattern.matches(id)) return null
    val target = bundle(ctx, id)
    return try {
      require(info.optString("runtime") == runtime(ctx))
      require(info.optString("phase") in setOf("staged", "healthy"))
      require(target.isFile && digest(target) == info.optString("bundleSha256"))
      if (info.optString("phase") == "staged") {
        info.put("phase", "trial")
        write(ctx, info)
      }
      target.absolutePath
    } catch (_: Exception) {
      rollback(ctx)
      null
    }
  }
  @Synchronized fun healthy(ctx: Context, selectedPath: String?) {
    if (selectedPath == null) return
    val info = read(ctx)
    val id = info.optString("id")
    if (shaPattern.matches(id) && selectedPath == bundle(ctx, id).absolutePath && info.optString("phase") == "trial") {
      info.put("phase", "healthy")
      write(ctx, info)
    }
  }
  @Synchronized fun rollback(ctx: Context) { state(ctx).delete() }
  fun status(ctx: Context): String {
    val data = read(ctx)
    return if (data.has("id")) data.optString("phase") + " / " + data.optString("revision")
      else "Built-in APK bundle"
  }
  private fun logFile(ctx: Context) = File(dir(ctx), "agent.log")
  @Synchronized fun record(ctx: Context, value: String) {
    // Only fixed event metadata, not prompts, tool arguments, results, keys or files.
    if (!Regex("[a-zA-Z0-9_ .:=/-]{1,180}").matches(value)) return
    val file = logFile(ctx)
    if (file.length() > 256 * 1024) file.delete()
    file.appendText(System.currentTimeMillis().toString() + " " + value + "\n")
  }
  fun logs(ctx: Context): ByteArray = logFile(ctx).takeIf { it.isFile }?.readBytes() ?: ByteArray(0)
}
