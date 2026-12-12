package com.pocketpal

import java.util.Locale

/** Pure deterministic naming plan. Does not read or mutate Android storage. */
internal object LocalBatchNames {
  data class Entry(val id:String,val name:String,val modified:Long?,val mime:String)
  data class Rename(val entry:Entry,val target:String)
  fun plan(entries:List<Entry>,prefix:String,start:Int,digits:Int,sort:String,filter:String):List<Rename>{
    require(prefix.matches(Regex("[\\p{L}\\p{N}_-]{1,60}"))&&start in 0..999999&&digits in 1..8)
    require(sort in setOf("modified","name")&&filter in setOf("images","all_files"))
    require(entries.map{it.name.lowercase(Locale.ROOT)}.toSet().size==entries.size) { "Ambiguous case-insensitive names" }
    val selected=entries.filter{it.mime!="vnd.android.document/directory"&&!it.name.startsWith(".")&&
      (filter=="all_files"||it.mime.startsWith("image/"))}
    require(selected.size in 1..1000) { "Expected 1–1000 matching files" }
    val byName=compareBy<Entry>{it.name.lowercase(Locale.ROOT)}.thenBy{it.name}.thenBy{it.id}
    val ordered=if(sort=="modified")selected.sortedWith(compareBy<Entry>{it.modified==null}.thenBy{it.modified?:Long.MAX_VALUE}.then(byName))
      else selected.sortedWith(byName)
    val ids=selected.map{it.id}.toSet()
    val reserved=entries.filter{it.id !in ids}.map{it.name.lowercase(Locale.ROOT)}.toHashSet()
    return ordered.mapIndexed{i,e->
      val dot=e.name.lastIndexOf('.')
      val ext=if(dot>0&&dot<e.name.length-1)e.name.substring(dot)else ""
      val target=prefix+(start+i).toString().padStart(digits,'0')+ext
      require(target.length<=120&&reserved.add(target.lowercase(Locale.ROOT))) { "Target name collision: "+target }
      Rename(e,target)
    }
  }
}
