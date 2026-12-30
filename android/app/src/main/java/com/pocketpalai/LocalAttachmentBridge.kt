package com.pocketpal

import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.util.UUID

/** Explicit composer inputs only. No clipboard monitor or unrestricted file traversal. */
internal object LocalAttachmentBridge {
    private fun selected(ctx:Context,raw:String):Uri {
        val uri=Uri.parse(raw)
        if(uri.scheme=="content")return uri
        require(uri.scheme=="file" || uri.scheme==null) { "Select a local image" }
        val file=File(uri.path ?: error("Invalid path")).canonicalFile
        val roots=listOfNotNull(ctx.cacheDir,ctx.filesDir,ctx.externalCacheDir,ctx.getExternalFilesDir(null))
        require(roots.any{file.path.startsWith(it.canonicalPath+File.separator)}) { "Select the image again using the picker" }
        return Uri.fromFile(file)
    }
    private fun jpeg(ctx:Context,raw:String):ByteArray {
        require(Build.VERSION.SDK_INT>=28) { "Image attachments require Android 9+" }
        val uri=selected(ctx,raw)
        val source=if(uri.scheme=="file")ImageDecoder.createSource(File(uri.path!!))else ImageDecoder.createSource(ctx.contentResolver,uri)
        val bitmap=ImageDecoder.decodeBitmap(source){decoder,info,_->
            val w=info.size.width;val h=info.size.height
            require(w>0&&h>0) { "Invalid image" }
            val scale=minOf(1.0,1440.0/maxOf(w,h))
            decoder.setTargetSize(maxOf(1,(w*scale).toInt()),maxOf(1,(h*scale).toInt()))
            decoder.allocator=ImageDecoder.ALLOCATOR_SOFTWARE
        }
        try {
            for(quality in listOf(88,78,66,55,42)){
                val bytes=ByteArrayOutputStream()
                check(bitmap.compress(Bitmap.CompressFormat.JPEG,quality,bytes)) { "Image compression failed" }
                if(bytes.size()<=250000)return bytes.toByteArray()
            }
            error("Image too detailed for the current attachment limit; crop the relevant region")
        }finally{bitmap.recycle()}
    }
    fun dataUrl(ctx:Context,uri:String):JSONObject {
        val bytes=jpeg(ctx,uri)
        return JSONObject().put("data_url","data:image/jpeg;base64,"+Base64.encodeToString(bytes,Base64.NO_WRAP))
    }
    fun copyImage(ctx:Context,uri:String):JSONObject = save(ctx,jpeg(ctx,uri))
    fun saveWindow(ctx:Context,bitmap:Bitmap):JSONObject = save(ctx,windowBytes(bitmap))
    fun encodeWindow(bitmap:Bitmap):JSONObject = JSONObject().put("data_url","data:image/jpeg;base64,"+Base64.encodeToString(windowBytes(bitmap),Base64.NO_WRAP))
    private fun windowBytes(bitmap:Bitmap):ByteArray {
        val scale=minOf(1.0,1440.0/maxOf(bitmap.width,bitmap.height))
        val scaled=Bitmap.createScaledBitmap(bitmap,maxOf(1,(bitmap.width*scale).toInt()),maxOf(1,(bitmap.height*scale).toInt()),true)
        try {
            for(quality in listOf(88,78,66,55,42)){
                val out=ByteArrayOutputStream();check(scaled.compress(Bitmap.CompressFormat.JPEG,quality,out))
                if(out.size()<=250000)return out.toByteArray()
            }
            error("Window image too detailed; use a cropped screenshot")
        }finally{if(scaled!==bitmap)scaled.recycle()}
    }
    private fun save(ctx:Context,bytes:ByteArray):JSONObject {
        val dir=File(ctx.filesDir,"composer-images");check(dir.isDirectory||dir.mkdirs())
        val file=File(dir,UUID.randomUUID().toString()+".jpg")
        file.writeBytes(bytes)
        return JSONObject().put("uri",Uri.fromFile(file).toString())
    }
    fun readText(ctx:Context,raw:String):JSONObject {
        val uri=Uri.parse(raw);require(uri.scheme=="content") { "Select a text file using Android's picker" }
        val type=ctx.contentResolver.getType(uri).orEmpty()
        require(type.startsWith("text/")||type=="application/json"||type=="application/xml") { "Only text files are supported in this version" }
        val bytes=ctx.contentResolver.openInputStream(uri)?.use { input ->
            val out=ByteArrayOutputStream();val buffer=ByteArray(4096)
            while(true){val n=input.read(buffer);if(n<0)break;require(out.size()+n<=32768) { "Text file exceeds 32 KiB; choose an excerpt" };out.write(buffer,0,n)}
            out.toByteArray()
        } ?: error("Cannot open selected file")
        val text=Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString()
        require(!text.contains('\u0000')) { "Binary files are not supported" }
        return JSONObject().put("text",text)
    }
}
