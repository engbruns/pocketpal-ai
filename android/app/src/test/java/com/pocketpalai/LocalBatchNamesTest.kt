package com.pocketpal

import org.junit.Assert.*
import org.junit.Test

class LocalBatchNamesTest {
  private fun e(id:String,name:String,modified:Long?,mime:String="image/jpeg")=LocalBatchNames.Entry(id,name,modified,mime)
  @Test fun stableDateSortUnknownLast(){
    val entries=listOf(e("3","c.JPG",null),e("2","b.JPG",12),e("1","a.jpg",12),e("0","older.jpg",1))
    val p=LocalBatchNames.plan(entries,"photo_",1,4,"modified","images")
    assertEquals(listOf("older.jpg","a.jpg","b.JPG","c.JPG"),p.map{it.entry.name})
    assertEquals(listOf("photo_0001.jpg","photo_0002.jpg","photo_0003.JPG","photo_0004.JPG"),p.map{it.target})
  }
  @Test fun collisionAgainstUnselectedRejected(){
    val entries=listOf(e("a","source.jpg",1),e("b","photo_01.JPG",null,"text/plain"))
    assertThrows(IllegalArgumentException::class.java){LocalBatchNames.plan(entries,"photo_",1,2,"name","images")}
  }
  @Test fun thousandFixtureNames(){
    val entries=(1..1000).reversed().map{e(it.toString(),"original_"+it+".jpg",it.toLong())}
    val p=LocalBatchNames.plan(entries,"img_",1,4,"modified","images")
    assertEquals(1000,p.size);assertEquals(1000,p.map{it.target}.toSet().size)
    assertEquals("img_1000.jpg",p.last().target)
  }
}
