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
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import android.os.SystemClock
import java.util.concurrent.atomic.AtomicBoolean

/** User-selected document trees, independently validated on every operation.
 * No arbitrary content URIs, shell paths, silent overwrites or deletion. */
internal class LocalWorkspaceBridge(private val context: Context) {
  private val resolver = context.contentResolver
  private val cancelled=AtomicBoolean(false)
  private val plans=LinkedHashMap<String,BatchPlan>()
  private data class BatchPlan(val id:String,val root:String,val path:String,val created:Long,val sort:String,val filter:String,val original:List<Node>,val items:List<LocalBatchNames.Rename>)
  private data class Stage(val original:Node,val target:String,val hash:String,var current:Node)
  fun cancel(){cancelled.set(true)}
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
  private fun ensureActive(id:String,tree:Uri){
    check(!cancelled.get()&&!LocalAgentTaskControl.stopRequested()){ "Workspace operation cancelled" }
    check(this.tree(id,true)==tree){"Workspace selection changed"}
  }
  private fun uniqueChildren(tree:Uri,parent:Node):List<Node>{
    check(parent.directory){"Not a directory"}
    val (items,truncated)=children(tree,parent.id,5000)
    check(!truncated&&items.map{it.name.lowercase(java.util.Locale.ROOT)}.toSet().size==items.size){"Directory listing is incomplete or ambiguous"}
    return items
  }
  private fun freeName(tree:Uri,parent:Node,name:String){
    check(uniqueChildren(tree,parent).none{it.name.equals(name,ignoreCase=true)}){"Destination exists; no overwrite"}
  }
  private fun hash(tree:Uri,n:Node,checkCancel:Boolean=true):String{
    check(!n.directory){"Expected a regular file"}
    val md=MessageDigest.getInstance("SHA-256")
    resolver.openInputStream(doc(tree,n.id))?.use{input->
      val buf=ByteArray(65536);var total=0L
      while(true){
        if(checkCancel)check(!cancelled.get()&&!LocalAgentTaskControl.stopRequested()){"Workspace operation cancelled"}
        val size=input.read(buf);if(size<0)break
        total+=size;check(total<=256L*1024*1024){"File exceeds 256 MiB per-operation limit"}
        md.update(buf,0,size)
      }
    }?:error("Unable to read document")
    return md.digest().joinToString(""){ "%02x".format(it.toInt() and 255) }
  }
  private fun renamed(tree:Uri,parent:Node,n:Node,name:String):Node{
    freeName(tree,parent,name)
    check(n.flags and Document.FLAG_SUPPORTS_RENAME !=0){"Provider does not support rename"}
    val uri=DocumentsContract.renameDocument(resolver,doc(tree,n.id),name)?:error("Provider returned no rename receipt")
    val actual=node(tree,DocumentsContract.getDocumentId(uri))
    check(actual.name==name&&uniqueChildren(tree,parent).any{it.id==actual.id&&it.name==name}){"Provider changed the requested name or returned wrong parent"}
    return actual
  }
  private fun journal(file:File,data:JSONObject){
    FileOutputStream(file,true).use{out->out.write((data.toString()+"\n").toByteArray(Charsets.UTF_8));out.fd.sync()}
  }
  private fun batchFile(id:String):File{
    require(id.matches(Regex("[a-f0-9-]{36}"))){"Invalid plan id"}
    val dir=File(context.filesDir,"LocalAgent/BatchJournals")
    check(dir.isDirectory||dir.mkdirs()){"Unable to create batch journal"}
    return File(dir,id+".jsonl")
  }
  private fun preview(p:BatchPlan,offset:Int):JSONObject{
    require(offset in 0..p.items.size){"Invalid preview offset"}
    val page=p.items.drop(offset).take(25)
    return JSONObject().put("plan_id",p.id).put("root_id",p.root).put("directory",p.path)
      .put("count",p.items.size).put("changed",p.items.count{it.entry.name!=it.target}).put("sort",p.sort)
      .put("unknown_modified",p.items.count{it.entry.modified==null}).put("filter",p.filter)
      .put("entries",JSONArray(page.map{JSONObject().put("from",it.entry.name).put("to",it.target).put("modified_ms",it.entry.modified?:JSONObject.NULL)}))
      .put("next_offset",if(offset+page.size<p.items.size)offset+page.size else JSONObject.NULL)
      .put("note","Dry run only. modified_ms is provider last-modified, not creation/download date. Unknown dates last; ties by name.")
  }
  private fun prepareBatch(id:String,tree:Uri,path:String,payload:JSONObject):JSONObject{
    val parent=resolve(tree,segments(path,true))
    val items=uniqueChildren(tree,parent)
    val sort=payload.optString("sort","modified")
    val filter=payload.optString("filter","images")
    val result=LocalBatchNames.plan(items.map{LocalBatchNames.Entry(it.id,it.name,it.modified,it.mime)},
      payload.getString("prefix"),payload.optInt("start",1),payload.optInt("digits",4),sort,filter)
    val idMap=items.associateBy{it.id}
    check(result.all{it.entry.name==it.target||((idMap[it.entry.id]?.flags?:0) and Document.FLAG_SUPPORTS_RENAME)!=0}){"Some selected files do not support rename"}
    val plan=BatchPlan(UUID.randomUUID().toString(),id,path,SystemClock.elapsedRealtime(),sort,filter,items,result)
    plans[plan.id]=plan
    while(plans.size>4)plans.remove(plans.keys.first())
    return preview(plan,0)
  }
  private fun findPlan(id:String,path:String,payload:JSONObject):BatchPlan{
    val plan=plans[payload.getString("plan_id")]?:error("Plan unavailable; create a new dry run")
    check(plan.root==id&&plan.path==path&&SystemClock.elapsedRealtime()-plan.created<=600000){"Plan expired or scope changed; replan"}
    return plan
  }
  private fun applyBatch(id:String,tree:Uri,path:String,p:BatchPlan):JSONObject{
    val parent=resolve(tree,segments(path,true))
    val original=uniqueChildren(tree,parent)
    check(original.sortedBy{it.id}==p.original.sortedBy{it.id}){"Directory changed since dry run; replan"}
    check(plans.remove(p.id)!=null){"Plan already used"}
    val file=batchFile(p.id)
    check(!file.exists()){"Existing journal; do not replay"}
    journal(file,JSONObject().put("event","begin").put("root",id).put("directory",path)
      .put("mapping",JSONArray(p.items.map{JSONObject().put("from",it.entry.name).put("to",it.target)})))
    val originals=original.associateBy{it.id}
    val stages=ArrayList<Stage>()
    var uncertain=false
    var completed=0
    try{
      // First rename all changed sources to unique staging names, then assign
      // the final names. Hash before and after each change. Journal each
      // pending provider operation before dispatch.
      for((i,change) in p.items.withIndex()){
        if(change.entry.name==change.target)continue
        ensureActive(id,tree)
        val n=originals[change.entry.id]?:error("Source changed")
        check(node(tree,n.id)==n){"Source changed since plan"}
        val sha=hash(tree,n)
        val temp="localagent-stage-"+p.id+"-"+i+change.target.substringAfterLast('.', "").let{if(change.target.contains('.'))"."+it else ""}
        val stage=Stage(n,change.target,sha,n)
        journal(file,JSONObject().put("event","pending").put("from",n.name).put("to",temp).put("sha256",sha))
        uncertain=true
        stage.current=renamed(tree,parent,n,temp)
        uncertain=false
        stages.add(stage)
        journal(file,JSONObject().put("event","staged").put("original",n.name).put("current",stage.current.name))
      }
      for(stage in stages){
        ensureActive(id,tree)
        journal(file,JSONObject().put("event","pending").put("from",stage.current.name).put("to",stage.target).put("sha256",stage.hash))
        uncertain=true
        stage.current=renamed(tree,parent,stage.current,stage.target)
        uncertain=false
        check(hash(tree,stage.current)==stage.hash){"Post-rename SHA-256 mismatch"}
        completed++
        journal(file,JSONObject().put("event","verified").put("name",stage.current.name).put("sha256",stage.hash))
      }
      journal(file,JSONObject().put("event","complete").put("count",completed))
      return JSONObject().put("status","ok").put("verified",true).put("renamed",completed).put("unchanged",p.items.size-stages.size)
        .put("journal","BatchJournals/"+file.name)
    }catch(e:Exception){
      // Never assume a provider error means no mutation. If all affected
      // names are known, move them out of the way, then restore originals.
      // No automatic cleanup/deletion of a possibly valuable document.
      var rolledBack=false
      if(!uncertain&&runCatching{this.tree(id,true)==tree}.getOrDefault(false)){
        rolledBack=runCatching{
          for((i,s) in stages.withIndex()){
            check(hash(tree,s.current,false)==s.hash){"Content changed; manual recovery"}
            val temp="localagent-rollback-"+p.id+"-"+i+s.original.name.substringAfterLast('.', "").let{if(s.original.name.contains('.'))"."+it else ""}
            journal(file,JSONObject().put("event","rollback_pending").put("from",s.current.name).put("to",temp))
            s.current=renamed(tree,parent,s.current,temp)
            journal(file,JSONObject().put("event","rollback_staged").put("current",s.current.name).put("original",s.original.name))
          }
          for(s in stages){
            journal(file,JSONObject().put("event","rollback_pending").put("from",s.current.name).put("to",s.original.name))
            s.current=renamed(tree,parent,s.current,s.original.name)
            check(hash(tree,s.current,false)==s.hash){"Rollback hash mismatch"}
            journal(file,JSONObject().put("event","restored").put("name",s.original.name))
          }
          true
        }.getOrDefault(false)
      }
      runCatching{journal(file,JSONObject().put("event",if(rolledBack)"rolled_back" else "unknown").put("reason",e.message?:"Operation failed"))}
      return JSONObject().put("status",if(rolledBack)"failed" else "unknown").put("rolled_back",rolledBack)
        .put("reason",e.message?:"Batch interrupted").put("journal","BatchJournals/"+file.name)
    }
  }
  private fun transfer(id:String,tree:Uri,action:String,path:String,destination:String):JSONObject{
    val sourceParts=segments(path,false);val destParts=segments(destination,false)
    val sourceParent=resolve(tree,sourceParts.dropLast(1));val destParent=resolve(tree,destParts.dropLast(1))
    val n=resolve(tree,sourceParts);val name=destParts.last()
    check(!n.directory){"Only regular files supported"}
    freeName(tree,destParent,name)
    val before=hash(tree,n)
    ensureActive(id,tree)
    if(action=="rename")check(sourceParent.id==destParent.id){"Use move for another folder"}
    if(action=="move"){
      check(android.os.Build.VERSION.SDK_INT>=24&&n.flags and Document.FLAG_SUPPORTS_MOVE!=0){"Provider does not support move"}
      check(name==n.name&&sourceParent.id!=destParent.id){"Move preserves filename; rename separately"}
    }
    if(action=="copy")check(destParent.flags and Document.FLAG_DIR_SUPPORTS_CREATE!=0){"Provider cannot create documents"}
    try{
      val result=when(action){
        "rename"->renamed(tree,sourceParent,n,name)
        "move"->{
          val uri=DocumentsContract.moveDocument(resolver,doc(tree,n.id),doc(tree,sourceParent.id),doc(tree,destParent.id))?:error("Provider returned no move receipt")
          node(tree,DocumentsContract.getDocumentId(uri))
        }
        else->{
          val uri=DocumentsContract.createDocument(resolver,doc(tree,destParent.id),n.mime,name)?:error("Provider returned no new file")
          val created=node(tree,DocumentsContract.getDocumentId(uri))
          check(created.name==name){"Provider changed destination name"}
          resolver.openInputStream(doc(tree,n.id))?.use{input->
            resolver.openOutputStream(doc(tree,created.id),"w")?.use{out->
              val buf=ByteArray(65536);var total=0L
              while(true){ensureActive(id,tree);val count=input.read(buf);if(count<0)break;total+=count;check(total<=256L*1024*1024);out.write(buf,0,count)}
            }?:error("Destination stream unavailable")
          }?:error("Source stream unavailable")
          created
        }
      }
      check(result.name==name&&uniqueChildren(tree,destParent).any{it.id==result.id&&it.name==name}){"Destination metadata not verified"}
      check(hash(tree,result)==before){"Destination SHA-256 differs from original"}
      if(action=="copy")check(hash(tree,n)==before){"Source changed while copying"}
      else check(uniqueChildren(tree,sourceParent).none{it.name==n.name}){"Old source path still exists"}
      return JSONObject().put("status","ok").put("verified",true).put("action",action).put("from",path).put("path",destination).put("sha256",before)
    }catch(e:Exception){
      return JSONObject().put("status","unknown").put("reason","Provider may have changed a document. Inspect before retrying: "+(e.message?:"unknown")).put("from",path).put("path",destination)
    }
  }
  fun operation(id: String, action: String, path: String, content: String): JSONObject {
    cancelled.set(false)
    if(action in setOf("hash","copy","rename","move","batch_plan","batch_preview","batch_apply")){
      val mutation=action in setOf("copy","rename","move","batch_apply")
      val tree=tree(id,mutation)
      return when(action){
        "hash"->JSONObject().put("path",path).put("sha256",hash(tree,resolve(tree,segments(path,false))))
        "copy","rename","move"->transfer(id,tree,action,path,JSONObject(content).getString("destination"))
        "batch_plan"->prepareBatch(id,tree,path,JSONObject(content))
        "batch_preview"->JSONObject(content).let{preview(findPlan(id,path,it),it.optInt("offset",0))}
        else->applyBatch(id,tree,path,findPlan(id,path,JSONObject(content)))
      }
    }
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
          val page=if(content.isBlank())JSONObject()else JSONObject(content)
          val offset=page.optInt("offset",0)
          val limit=page.optInt("limit",40)
          require(offset in 0..5000&&limit in 1..80){"Invalid directory page bounds"}
          val (items,truncated)=children(tree,n.id,5000)
          check(!truncated){"Directory exceeds 5000 entries; use a compatible external executor for complete coverage"}
          val sorted=items.sortedWith(compareBy<Node>{it.name}.thenBy{it.id})
          val md=MessageDigest.getInstance("SHA-256")
          // Bind token to the selected root, directory, ordered IDs and metadata.
          md.update(JSONArray(listOf(id,path,n.id)).toString().toByteArray(Charsets.UTF_8))
          for(entry in sorted){
            check(!cancelled.get()&&!LocalAgentTaskControl.stopRequested()){"Workspace operation cancelled"}
            md.update(entry.json().put("document_id",entry.id).toString().toByteArray(Charsets.UTF_8))
          }
          val token=md.digest().joinToString(""){"%02x".format(it.toInt() and 255)}
          val supplied=page.optString("snapshot_token","")
          check((offset==0&&supplied.isEmpty())||supplied==token){"Directory snapshot changed or missing; restart listing"}
          require(offset<=sorted.size){"Offset beyond directory"}
          val selected=sorted.drop(offset).take(limit)
          val next=offset+selected.size
          JSONObject().put("path",path).put("entries",JSONArray(selected.map{it.json()}))
            .put("total_entries",sorted.size).put("snapshot_token",token)
            .put("next_offset",if(next<sorted.size)next else JSONObject.NULL)
            .put("truncated",next<sorted.size)
            .put("note","Directory metadata snapshot only; content may change. Recurse into subfolders and track unreadable entries for complete analysis.")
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
    val mime = if (action == "mkdir") Document.MIME_TYPE_DIR else if (name.endsWith(".txt",true)) "text/plain" else "application/octet-stream"
    val created = DocumentsContract.createDocument(resolver,doc(tree,parent.id),mime,name) ?: error("Provider did not create the document")
    try {
      var n = node(tree,DocumentsContract.getDocumentId(created))
      if(n.name != name && action == "write_new" && !n.directory && n.flags and Document.FLAG_SUPPORTS_RENAME != 0) {
        check(uniqueChildren(tree,parent.id).none { it.id != n.id && it.name.equals(name,ignoreCase=true) }) { "Requested name now occupied; no overwrite" }
        val renamed = DocumentsContract.renameDocument(resolver,doc(tree,n.id),name) ?: error("Provider cannot preserve exact name")
        n = node(tree,DocumentsContract.getDocumentId(renamed))
      }
      check(n.name == name && uniqueChildren(tree,parent.id).any { it.id==n.id && it.name==name }) { "Provider created a different name: " + n.name }
      if (action == "mkdir") {
        check(n.directory) { "Provider did not create a directory" }
      } else {
        check(!n.directory) { "Provider did not create a regular document" }
        resolver.openOutputStream(doc(tree,n.id),"w")?.use { it.write(bytes) } ?: error("Provider did not open new document")
        check(readText(tree,n.copy(size=null)) == content) { "Read-back verification failed" }
      }
      return JSONObject().put("path",path).put("created",true).put("verified",true)
    } catch (e: Exception) {
      return JSONObject().put("status","unknown").put("path",path).put("reason","A document may have been created; inspect before retrying: "+(e.message?:"unknown error"))
    }
  }
}
