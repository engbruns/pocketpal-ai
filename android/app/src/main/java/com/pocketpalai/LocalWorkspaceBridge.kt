package com.pocketpal

import android.content.Context
import android.content.Intent
import android.database.Cursor
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.util.UUID

/** User-selected document trees, independently validated on every operation.
 * No arbitrary content URIs, shell paths, overwrite, move or delete. */
internal class LocalWorkspaceBridge(private val context: Context) {
  private val resolver = context.contentResolver
  private val prefs = context.getSharedPreferences("local_agent_saf_v1", Context.MODE_PRIVATE)
  private val columns = arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME,
    Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED, Document.COLUMN_FLAGS)
  private data class Node(val id: String, val name: String, val mime: String, val size: Long?, val modified: Long?, val flags: Int) {
    val directory: Boolean get() = mime == Document.MIME_TYPE_DIR
    fun json() = JSONObject().put("name", name).put("directory", directory).put("mime", mime)
      .put("bytes", size ?: JSONObject.NULL).put("modified_ms", modified ?: JSONObject.NULL)
  }
  private fun row(c: Cursor): Node {
    fun string(column: String): String = c.getString(c.getColumnIndexOrThrow(column)) ?: error("Provider omitted " + column)
    fun long(column: String): Long? {
      val i = c.getColumnIndex(column)
      return if (i < 0 || c.isNull(i)) null else c.getLong(i)
    }
    return Node(string(Document.COLUMN_DOCUMENT_ID), string(Document.COLUMN_DISPLAY_NAME), string(Document.COLUMN_MIME_TYPE),
      long(Document.COLUMN_SIZE), long(Document.COLUMN_LAST_MODIFIED)?.takeIf { it > 0 },
      (long(Document.COLUMN_FLAGS) ?: 0L).toInt())
  }
  private fun doc(tree: Uri, id: String) = DocumentsContract.buildDocumentUriUsingTree(tree, id)
  private fun node(tree: Uri, id: String): Node =
    resolver.query(doc(tree,id), columns, null, null, null)?.use { c ->
      check(c.moveToFirst()) { "Document no longer exists" }; row(c)
    } ?: error("Provider returned no metadata")
  private fun children(tree: Uri, id: String, limit: Int): Pair<List<Node>, Boolean> {
    val uri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, id)
    return resolver.query(uri, columns, null, null, null)?.use { c ->
      val out = ArrayList<Node>()
      while (c.moveToNext()) {
        if (out.size >= limit) return@use Pair(out, true)
        out.add(row(c))
      }
      Pair(out, false)
    } ?: error("Provider returned no directory entries")
  }
  private fun segments(path: String, allowRoot: Boolean): List<String> {
    if (path.isEmpty() && allowRoot) return emptyList()
    require(path.isNotEmpty() && path.length <= 240) { "Expected a relative workspace path" }
    return path.split('/').also { parts ->
      require(parts.none { p -> p.isEmpty() || p == "." || p == ".." || p.startsWith(".") ||
        p.trim() != p || p.any { it == '\\' || it == ':' || it.code < 32 || it.code == 127 } }) { "Invalid workspace path" }
    }
  }
  private fun grant(tree: Uri) = resolver.persistedUriPermissions.firstOrNull { it.uri == tree && it.isReadPermission }
  private fun tree(id: String, write: Boolean): Uri {
    require(id.matches(Regex("[a-f0-9-]{36}"))) { "Invalid workspace id" }
    val raw = prefs.getString("root_" + id, null) ?: error("Workspace has not been selected")
    val uri = Uri.parse(raw)
    val permission = grant(uri) ?: error("Workspace access was revoked; select it again in settings")
    check(!write || permission.isWritePermission) { "Workspace is read-only" }
    return uri
  }
  private fun resolve(tree: Uri, parts: List<String>): Node {
    var current = node(tree, DocumentsContract.getTreeDocumentId(tree))
    for (part in parts) {
      check(current.directory) { "Not a directory" }
      val (items, truncated) = children(tree, current.id, 5000)
      check(!truncated) { "Directory too large for unambiguous resolution" }
      val matches = items.filter { it.name.equals(part, ignoreCase = true) }
      check(matches.size == 1 && matches[0].name == part) { "Missing or ambiguous path segment: " + part }
      current = matches[0]
    }
    return current
  }
  private fun readText(tree: Uri, n: Node): String {
    check(!n.directory && (n.size == null || n.size <= 24000L)) { "Not a text file or exceeds 24 KB" }
    val bytes = resolver.openInputStream(doc(tree,n.id))?.use { input ->
      val output = ByteArrayOutputStream()
      val buf = ByteArray(4096)
      while (true) {
        val count = input.read(buf)
        if (count < 0) break
        check(output.size() + count <= 24000) { "File exceeds 24 KB" }
        output.write(buf,0,count)
      }
      output.toByteArray()
    } ?: error("Provider did not open the file")
    val text = Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
      .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString()
    check(!text.contains('\u0000')) { "Binary files are not supported in this checkpoint" }
    return text
  }
  fun acceptPicker(uri: Uri, flags: Int): JSONObject {
    require(DocumentsContract.isTreeUri(uri) && uri.scheme == "content") { "Expected a document tree" }
    val access = flags and (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
    check(access and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0) { "Picker did not grant read access" }
    resolver.takePersistableUriPermission(uri, access)
    check(grant(uri) != null) { "Provider did not persist access" }
    val previous = prefs.all.entries.firstOrNull { it.key.startsWith("root_") && it.value == uri.toString() }?.key?.removePrefix("root_")
    val id = previous ?: UUID.randomUUID().toString()
    check(prefs.edit().putString("root_" + id, uri.toString()).commit()) { "Could not save workspace selection" }
    return JSONObject().put("id",id).put("selected",true)
  }
  fun roots(): JSONObject {
    val roots = JSONArray()
    for ((key,raw) in prefs.all.toSortedMap()) {
      if (!key.startsWith("root_") || raw !is String) continue
      val uri = Uri.parse(raw)
      val permission = grant(uri)
      val n = runCatching { if (permission != null) node(uri, DocumentsContract.getTreeDocumentId(uri)) else null }.getOrNull()
      roots.put(JSONObject().put("id", key.removePrefix("root_")).put("name", n?.name ?: "Unavailable workspace")
        .put("available", permission != null && n != null).put("write", permission?.isWritePermission == true))
    }
    return JSONObject().put("roots", roots)
  }
  fun revoke(id: String): JSONObject {
    require(id.matches(Regex("[a-f0-9-]{36}"))) { "Invalid workspace id" }
    val key = "root_" + id
    val raw = prefs.getString(key,null) ?: error("Unknown workspace")
    check(prefs.edit().remove(key).commit()) { "Could not revoke workspace selection" }
    val uri = Uri.parse(raw)
    val permission = grant(uri)
    val flags = (if (permission?.isReadPermission == true) Intent.FLAG_GRANT_READ_URI_PERMISSION else 0) or
      (if (permission?.isWritePermission == true) Intent.FLAG_GRANT_WRITE_URI_PERMISSION else 0)
    val released = flags == 0 || runCatching { resolver.releasePersistableUriPermission(uri, flags); true }.getOrDefault(false)
    return JSONObject().put("revoked",true).put("os_grant_released",released)
  }
  fun operation(id: String, action: String, path: String, content: String): JSONObject {
    require(action in setOf("list","stat","read","mkdir","write_new")) { "Unsupported workspace action" }
    val mutation = action == "mkdir" || action == "write_new"
    val tree = tree(id, mutation)
    val parts = segments(path, action == "list" || action == "stat")
    if (!mutation) {
      val n = resolve(tree, parts)
      return when (action) {
        "stat" -> n.json().put("path",path)
        "read" -> JSONObject().put("path",path).put("content",readText(tree,n))
        else -> {
          check(n.directory) { "Not a directory" }
          val (items,truncated) = children(tree,n.id,80)
          JSONObject().put("entries",JSONArray(items.map { it.json() })).put("truncated",truncated)
        }
      }
    }
    val bytes = content.toByteArray(Charsets.UTF_8)
    require(action != "write_new" || (bytes.size <= 8000 && !content.contains('\u0000'))) { "Expected text up to 8 KB" }
    val parent = resolve(tree,parts.dropLast(1))
    check(parent.directory && parent.flags and Document.FLAG_DIR_SUPPORTS_CREATE != 0) { "Provider does not allow creation here" }
    val name = parts.last()
    val (items,truncated) = children(tree,parent.id,5000)
    check(!truncated && items.none { it.name.equals(name,ignoreCase=true) }) { "Destination exists or cannot be verified unique; no overwrite" }
    val mime = if (action == "mkdir") Document.MIME_TYPE_DIR else "text/plain"
    val created = DocumentsContract.createDocument(resolver,doc(tree,parent.id),mime,name) ?: error("Provider did not create the document")
    try {
      val n = node(tree,DocumentsContract.getDocumentId(created))
      check(n.name == name) { "Provider created a different name: " + n.name }
      if (action == "mkdir") {
        check(n.directory) { "Provider did not create a directory" }
      } else {
        check(!n.directory) { "Provider did not create a regular document" }
        resolver.openOutputStream(doc(tree,n.id),"w")?.use { it.write(bytes) } ?: error("Provider did not open new document")
        check(readText(tree,n.copy(size=null)) == content) { "Read-back verification failed" }
      }
      return JSONObject().put("path",path).put("created",true).put("verified",true)
    } catch (e: Exception) {
      throw IllegalStateException("A new document may have been created; inspect before retrying: " + (e.message ?: "unknown error"),e)
    }
  }
}
