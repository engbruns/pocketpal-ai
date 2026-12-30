package com.pocketpal

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import android.util.Base64
import org.json.JSONObject
import org.json.JSONArray
import java.io.File
import java.io.InputStream
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.URL
import java.net.URLEncoder
import java.net.HttpURLConnection
import java.math.BigInteger
import java.security.KeyFactory
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.Signature
import java.security.spec.RSAPublicKeySpec
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Single-profile experimental OSS Sign in with ChatGPT client.
 * No credentials leave this native bridge. Fixed public HTTPS endpoints only.
 * OAuth: https://developers.openai.com/siwc/token-sharing-open-source/sign-in
 * Inference: https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference
 */
internal class ChatGptPlanBridge(private val context:Context) {
  private val issuer="https://auth.openai.com"
  private val resource="https://api.openai.com/v1"
  private val tokenUrl="$issuer/api/accounts/oauth/token"
  private val alias="com.engbruns.localagent.siwc.v1"
  private val random=SecureRandom()
  private val file=AtomicFile(File(context.noBackupFilesDir,"chatgpt-plan-v1.enc"))
  private val busy=AtomicBoolean(false)
  private val cancelled=AtomicBoolean(false)
  private val socket=AtomicReference<ServerSocket?>(null)
  private val connection=AtomicReference<HttpURLConnection?>(null)
  private val flags=Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
  private val scope="openid profile email offline_access resource.invoke chatgpt.tokens.use.direct"
  private fun b64(b:ByteArray)=Base64.encodeToString(b,flags)
  private fun decode(s:String)=Base64.decode(s,flags)
  private fun nonce()=b64(ByteArray(32).also{random.nextBytes(it)})
  private fun check(){require(!cancelled.get()){"Cancelled"}}
  fun cancel(){cancelled.set(true);try{socket.get()?.close()}catch(_:Exception){};connection.get()?.disconnect()}
  private fun key():SecretKey{
    val ks=KeyStore.getInstance("AndroidKeyStore").apply{load(null)}
    (ks.getKey(alias,null) as? SecretKey)?.let{return it}
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore").apply{
      init(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build())
    }.generateKey()
  }
  private fun load():JSONObject {
    if(!file.baseFile.exists())return JSONObject()
    val raw=JSONObject(String(file.readFully(),Charsets.UTF_8))
    val cipher=Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE,key(),GCMParameterSpec(128,decode(raw.getString("iv"))))
    return JSONObject(String(cipher.doFinal(decode(raw.getString("data"))),Charsets.UTF_8))
  }
  private fun save(data:JSONObject){
    val cipher=Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE,key())
    val bytes=JSONObject().put("iv",b64(cipher.iv)).put("data",b64(cipher.doFinal(data.toString().toByteArray()))).toString().toByteArray()
    val out=file.startWrite()
    try{out.write(bytes);file.finishWrite(out)}catch(e:Exception){file.failWrite(out);throw e}
  }
  private fun host(data:JSONObject):String{
    val old=data.optString("host")
    if(old.isNotBlank())return old
    val id="urn:uuid:"+UUID.randomUUID().toString()
    data.put("host",id);save(data);return id
  }
  private fun form(params:Map<String,String>)=params.entries.joinToString("&"){URLEncoder.encode(it.key,"UTF-8")+"="+URLEncoder.encode(it.value,"UTF-8")}
  private fun constant(a:String,b:String)=MessageDigest.isEqual(a.toByteArray(),b.toByteArray())
  private fun scopes(data:JSONObject)=data.optString("scope").split(Regex("\\s+")).toSet()
  private fun granted(data:JSONObject)=scopes(data).containsAll(listOf("resource.invoke","chatgpt.tokens.use.direct"))
  private fun status(data:JSONObject)=JSONObject().put("connected",granted(data)&&data.optString("access_token").isNotBlank())
    .put("registered",data.optString("client_id").isNotBlank())
    .put("email",data.optString("email")).put("registration",data.optString("client_id"))
    .put("expires_at",data.optLong("expires_at"))
  private fun bounded(input:InputStream,limit:Int):ByteArray{
    val out=java.io.ByteArrayOutputStream();val buffer=ByteArray(8192)
    while(true){check();val n=input.read(buffer);if(n<0)break;require(out.size()+n<=limit){"Response too large"};out.write(buffer,0,n)}
    return out.toByteArray()
  }
  private fun <T> http(url:String,method:String,body:String?,type:String?,token:String?,onHeaders:((HttpURLConnection)->Unit)?=null,read:(InputStream)->T):T{
    check()
    val u=URL(url);require(u.protocol=="https"&&u.userInfo==null&&u.port==-1&&u.host in setOf("auth.openai.com","api.openai.com"))
    val conn=u.openConnection() as HttpURLConnection
    connection.set(conn)
    try{
      check();conn.instanceFollowRedirects=false;conn.useCaches=false;conn.connectTimeout=20000;conn.readTimeout=120000
      conn.requestMethod=method;conn.setRequestProperty("Accept",if(url.endsWith("/responses"))"text/event-stream" else "application/json")
      if(token!=null)conn.setRequestProperty("Authorization","Bearer $token")
      if(body!=null){conn.doOutput=true;conn.setRequestProperty("Content-Type",type);conn.outputStream.use{it.write(body.toByteArray(Charsets.UTF_8))}}
      val code=conn.responseCode
      onHeaders?.invoke(conn)
      if(code !in 200..299 && url==tokenUrl){
        val known=setOf("invalid_grant","invalid_client","invalid_request","invalid_scope","unauthorized_client","unsupported_grant_type","access_denied","server_error","temporarily_unavailable")
        val oauthError=try{conn.errorStream?.use{JSONObject(String(bounded(it,16384),Charsets.UTF_8)).optString("error")}}catch(_:Exception){null}
        throw IllegalStateException("OpenAI HTTP $code"+(if(oauthError in known)" "+oauthError else ""))
      }
      if(code !in 200..299)throw IllegalStateException(when(code){401->"ChatGPT authorization expired or revoked; sign in again";403->"ChatGPT plan permission or model access denied";429->"ChatGPT usage or rate limit reached; check Settings / Usage";else->"OpenAI HTTP $code"})
      return conn.inputStream.use(read)
    }finally{connection.compareAndSet(conn,null);conn.disconnect()}
  }
  private fun get(url:String,token:String?=null)=http(url,"GET",null,null,token){JSONObject(String(bounded(it,2*1024*1024),Charsets.UTF_8))}
  private fun exchange(params:Map<String,String>)=http(tokenUrl,"POST",form(params),"application/x-www-form-urlencoded",null){JSONObject(String(bounded(it,512*1024),Charsets.UTF_8))}
  private fun verifyIdentity(jwt:String,client:String,expectedNonce:String?):JSONObject{
    require(jwt.length in 1..65536)
    val p=jwt.split(".");require(p.size==3)
    val header=JSONObject(String(decode(p[0]),Charsets.UTF_8))
    require(header.getString("alg")=="RS256"){"invalid_algorithm"}
    val keys=get("$issuer/.well-known/jwks.json").getJSONArray("keys")
    val matches=(0 until keys.length()).map{keys.getJSONObject(it)}.filter{it.optString("kid")==header.getString("kid")}
    require(matches.size==1){"invalid_jwk"}
    val k=matches.single();require(k.getString("kty")=="RSA"&&k.optString("use","sig")=="sig"&&k.optString("alg","RS256")=="RS256")
    val modulus=BigInteger(1,decode(k.getString("n")));require(modulus.bitLength()>=2048)
    val pub=KeyFactory.getInstance("RSA").generatePublic(RSAPublicKeySpec(modulus,BigInteger(1,decode(k.getString("e")))))
    val valid=Signature.getInstance("SHA256withRSA").run{initVerify(pub);update((p[0]+"."+p[1]).toByteArray(Charsets.US_ASCII));verify(decode(p[2]))}
    require(valid){"invalid_signature"}
    val claims=JSONObject(String(decode(p[1]),Charsets.UTF_8))
    val audience=claims.opt("aud")
    val audiences=if(audience is JSONArray)(0 until audience.length()).map{audience.getString(it)} else listOf(audience)
    require(client in audiences&& (audiences.size==1||claims.optString("azp")==client)){"invalid_audience"}
    if(claims.has("azp"))require(claims.optString("azp")==client){"invalid_audience"}
    val now=System.currentTimeMillis()/1000
    require(claims.getString("iss")==issuer&&claims.getString("sub").isNotBlank()){"invalid_issuer"}
    require(claims.getLong("exp")>now&&claims.getLong("iat")<=now+60&&claims.optLong("nbf",0)<=now+60){"invalid_expiry"}
    if(expectedNonce!=null)require(constant(claims.optString("nonce"),expectedNonce)){"invalid_nonce"}
    return claims
  }
  private fun storeTokens(old:JSONObject,tokens:JSONObject,client:String,identity:JSONObject?,initial:Boolean):JSONObject{
    require(tokens.optString("token_type").equals("Bearer",true)&&tokens.optString("access_token").isNotBlank()){"invalid_token_type"}
    val merged=JSONObject(old.toString())
    val newScope=tokens.optString("scope",if(initial)"" else old.optString("scope"))
    merged.put("scope",newScope);require(granted(merged)){"ChatGPT plan usage permission was not granted"}
    if(identity!=null){
      val subject=identity.getString("sub")
      require(old.optString("subject").isEmpty()||old.optString("subject")==subject){"Account mismatch; existing registration retained"}
      merged.put("subject",subject).put("email",if(identity.optBoolean("email_verified"))identity.optString("email") else "")
    }
    val refresh=tokens.optString("refresh_token",if(initial)"" else old.optString("refresh_token"))
    require(refresh.isNotBlank()){"No renewable ChatGPT session"}
    val expires=tokens.getLong("expires_in");require(expires in 1..2592000){"invalid_token_expiry"}
    merged.put("client_id",client).put("access_token",tokens.getString("access_token")).put("refresh_token",refresh)
      .put("expires_at",System.currentTimeMillis()+expires*1000)
    if(tokens.has("id_token"))merged.put("id_token",tokens.getString("id_token"))
    check();save(merged);return merged
  }
  private fun access():JSONObject{
    val old=load();require(granted(old)&&old.optString("access_token").isNotBlank()){"Connect your ChatGPT plan first"}
    if(old.optLong("expires_at")>System.currentTimeMillis()+90000)return old
    val client=old.getString("client_id")
    val tokens=exchange(mapOf("grant_type" to "refresh_token","client_id" to client,"refresh_token" to old.getString("refresh_token"),"resource" to resource))
    val identity=if(tokens.has("id_token"))verifyIdentity(tokens.getString("id_token"),client,null)else null
    return storeTokens(old,tokens,client,identity,false)
  }
  private fun line(input:InputStream,max:Int):String{
    val out=java.io.ByteArrayOutputStream()
    while(true){val b=input.read();if(b==-1||b==10)break;require(out.size()<max);if(b!=13)out.write(b)}
    return String(out.toByteArray(),Charsets.UTF_8)
  }
  private fun <T> authStage(stage:String,block:()->T):T {
    try{return block()}catch(e:Exception){
      val reason=when(e){
        is java.net.SocketTimeoutException -> "timeout"
        is java.net.UnknownHostException -> "dns"
        is javax.net.ssl.SSLException -> "tls"
        is java.io.IOException -> "io"
        else -> e.message?.takeIf{it.matches(Regex("OpenAI HTTP [0-9]{3}(?: [a-z_]+)?"))||it in setOf("Cancelled","invalid_signature","invalid_audience","invalid_issuer","invalid_expiry","invalid_nonce","invalid_algorithm","invalid_jwk","invalid_token_shape","ChatGPT plan usage permission was not granted","No renewable ChatGPT session","Account mismatch; existing registration retained","invalid_token_type","invalid_token_expiry","foreground_timeout")}?: "invalid_or_missing_data"
      }
      throw IllegalStateException("ChatGPT sign-in [$stage]: $reason")
    }
  }
  // Fixed public endpoints, same default routing as OAuth. No tokens or addresses in output.
  private fun networkDoctor():JSONObject{
    val result=JSONObject()
    val cm=context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    val network=cm.activeNetwork
    val caps=cm.getNetworkCapabilities(network)
    val lp=cm.getLinkProperties(network)
    val transports=JSONArray()
    for((kind,name) in listOf(NetworkCapabilities.TRANSPORT_WIFI to "wifi",NetworkCapabilities.TRANSPORT_CELLULAR to "cellular",NetworkCapabilities.TRANSPORT_VPN to "vpn",NetworkCapabilities.TRANSPORT_ETHERNET to "ethernet")){
      if(caps?.hasTransport(kind)==true)transports.put(name)
    }
    result.put("network",JSONObject().put("transports",transports)
      .put("validated",caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)==true)
      .put("vpn",caps?.hasTransport(NetworkCapabilities.TRANSPORT_VPN)==true)
      .put("dns_server_count",lp?.dnsServers?.size?:0)
      .put("private_dns",if(Build.VERSION.SDK_INT>=28)lp?.isPrivateDnsActive==true else false)
      .put("system_proxy",cm.defaultProxy!=null))
    fun reason(e:Exception)=when(e){
      is java.net.UnknownHostException -> "dns"
      is java.net.SocketTimeoutException -> "timeout"
      is javax.net.ssl.SSLException -> "tls"
      is java.net.ConnectException -> "connect"
      is java.io.IOException -> "io"
      else -> "unavailable"
    }
    val endpoints=JSONArray()
    for(address in listOf("$issuer/.well-known/openid-configuration","$resource/models")){
      check()
      val url=URL(address)
      val item=JSONObject().put("host",url.host)
      try{
        val proxies=java.net.ProxySelector.getDefault()?.select(url.toURI())
        item.put("proxy_types",JSONArray(proxies?.map{it.type().name}?:emptyList<String>()))
      }catch(_:Exception){item.put("proxy_types",JSONArray())}
      try{
        val addresses=InetAddress.getAllByName(url.host)
        item.put("dns","ok").put("address_count",addresses.size)
      }catch(e:Exception){item.put("dns",reason(e))}
      var conn:HttpURLConnection?=null
      try{
        check()
        val probe=url.openConnection() as HttpURLConnection
        conn=probe;connection.set(probe)
        probe.instanceFollowRedirects=false
        probe.connectTimeout=10000;probe.readTimeout=10000
        probe.requestMethod="GET"
        probe.setRequestProperty("Accept","application/json")
        // A 401/403 is still evidence that DNS/TLS/HTTP transport worked.
        val status=probe.responseCode
        item.put("https","ok").put("http_status",status)
      }catch(e:Exception){item.put("https",reason(e))}
      finally{if(conn!=null){connection.compareAndSet(conn,null);conn.disconnect()}}
      endpoints.put(item)
    }
    return result.put("endpoints",endpoints)
  }
  // The browser callback is delivered while this app may still be paused.
  // Keep the one-time authorization code in memory and only exchange it
  // once the user has brought the Android activity back to the foreground.
  private fun waitForForeground(deadline:Long){
    while(android.os.SystemClock.elapsedRealtime()<deadline){
      check()
      if(MainActivity.resumedForChatGptSignIn){
        Thread.sleep(500)
        check()
        if(MainActivity.resumedForChatGptSignIn && android.os.SystemClock.elapsedRealtime()<deadline)return
      }else Thread.sleep(200)
    }
    throw IllegalStateException("foreground_timeout")
  }
  private fun postCallbackNetwork(){
    val deadline=android.os.SystemClock.elapsedRealtime()+60000
    authStage("return_to_app"){waitForForeground(deadline)}
    authStage("post_callback_network"){
      // Retry only a public, credential-free GET on DNS failure.
      // Never replay the authorization-code POST automatically.
      for(attempt in 0..2){
        waitForForeground(deadline)
        try{
          get("$issuer/.well-known/openid-configuration")
          waitForForeground(deadline)
          break
        }catch(e:java.net.UnknownHostException){
          if(attempt==2||android.os.SystemClock.elapsedRealtime()>=deadline)throw e
          Thread.sleep(1000L*(attempt+1))
        }
      }
    }
  }
  private fun signIn():JSONObject{
    // Use the same HTTPS route as token exchange; a configured proxy may resolve DNS remotely.
    authStage("preflight_https"){get("$issuer/.well-known/openid-configuration")}
    val old=load();val hostId=host(old);val registered=old.optString("client_id")
    val state=nonce();val verifier=nonce();val oidcNonce=nonce()
    val listener=ServerSocket().apply{bind(InetSocketAddress(InetAddress.getByName("127.0.0.1"),0));soTimeout=1000}
    socket.set(listener)
    var code="";var client=""
    try{
      val redirect="http://127.0.0.1:"+listener.localPort+"/auth/callback"
      val params=linkedMapOf("client_id" to registered.ifBlank{"dynamic_agent_client"},"ext_agent_host_id" to hostId,
        "response_type" to "code","redirect_uri" to redirect,"scope" to scope,"resource" to resource,
        "state" to state,"nonce" to oidcNonce,"code_challenge_method" to "S256",
        "code_challenge" to b64(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII))))
      if(registered.isBlank())params["agent_name_hint"]="PocketPal Agent"
      else if(old.optString("id_token").isNotBlank())params["id_token_hint"]=old.getString("id_token")
      context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse("$issuer/api/accounts/authorize?"+form(params))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      val deadline=android.os.SystemClock.elapsedRealtime()+300000
      while(android.os.SystemClock.elapsedRealtime()<deadline){
        check()
        val accepted=try{listener.accept()}catch(_:java.net.SocketTimeoutException){continue}
        accepted.use{s->
          s.soTimeout=2000
          val request=try{line(s.getInputStream(),16384)}catch(_:Exception){""}
          val target=request.split(" ").getOrNull(1)?:""
          val uri=Uri.parse(target)
          val match=request.startsWith("GET ")&&target.startsWith("/auth/callback?")&&uri.path=="/auth/callback"&&constant(uri.getQueryParameter("state")?:"",state)
          if(match){
            code=uri.getQueryParameter("code")?:""
            client=uri.getQueryParameter("client_id")?:registered
            if(uri.getQueryParameter("error")!=null)code=""
          }
          val message=if(match)"Callback received. Return to PocketPal Agent now to complete sign-in. Token exchange starts after the app is in the foreground." else "Invalid callback."
          val body=message.toByteArray()
          try{s.getOutputStream().write(("HTTP/1.1 "+(if(match)"200 OK" else "400 Bad Request")+"\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\nContent-Length: "+body.size+"\r\n\r\n").toByteArray());s.getOutputStream().write(body);s.getOutputStream().flush()}catch(_:Exception){}
          if(match){require(code.isNotBlank()){"Sign-in declined or incomplete"}}
        }
        if(code.isNotBlank())break
      }
      require(code.isNotBlank()){"Sign-in expired"}
      require(client.startsWith("oaiapp_")&&client.length<=256&&(registered.isBlank()||registered==client)){"Invalid issued client"}
      check()
      authStage("registration_save"){old.put("client_id",client);save(old)}
      postCallbackNetwork()
      val tokens=authStage("token_exchange"){exchange(mapOf("grant_type" to "authorization_code","client_id" to client,"code" to code,
        "code_verifier" to verifier,"redirect_uri" to redirect,"resource" to resource))}
      val identity=authStage("identity_validation"){verifyIdentity(tokens.getString("id_token"),client,oidcNonce)}
      return authStage("permission_and_storage"){status(storeTokens(old,tokens,client,identity,true))}
    }finally{socket.compareAndSet(listener,null);try{listener.close()}catch(_:Exception){}}
  }
  private fun signOut():JSONObject{
    val old=load();var revoked=false
    val refresh=old.optString("refresh_token")
    if(refresh.isNotBlank())try{
      val endpoint=get("$issuer/.well-known/openid-configuration").getString("revocation_endpoint")
      require(URL(endpoint).host=="auth.openai.com")
      http(endpoint,"POST",form(mapOf("token" to refresh,"token_type_hint" to "refresh_token","client_id" to old.getString("client_id"))),"application/x-www-form-urlencoded",null){bounded(it,65536);Unit}
      revoked=true
    }catch(_:Exception){}
    for(k in listOf("access_token","refresh_token","id_token","scope","expires_at"))old.remove(k)
    save(old);return status(old).put("revocation_confirmed",revoked)
  }
  private fun models():JSONObject{
    val data=access();val rows=get("$resource/models",data.getString("access_token")).getJSONArray("models")
    val items=JSONArray()
    for(i in 0 until rows.length()){
      val row=rows.getJSONObject(i)
      if(row.optString("visibility")!="list")continue
      val slug=row.getString("slug");if(slug.isBlank()||slug.length>200)continue
      items.put(JSONObject().put("id",slug).put("display_name",row.optString("display_name",slug)))
    }
    return JSONObject().put("models",items)
  }
  private fun infer(payload:JSONObject):JSONObject{
    val data=access();require(payload.getString("registration")==data.getString("client_id")){"ChatGPT connection changed; reload model"}
    val body=payload.getJSONObject("body")
    require(body.getBoolean("stream")&&!body.getBoolean("store")&&body.getJSONArray("input").length()>0)
    require(body.toString().length<=2*1024*1024){"Input exceeds alpha limit"}
    val rateHeaders=JSONObject()
    val names=JSONArray()
    return http("$resource/responses","POST",body.toString(),"application/json",data.getString("access_token"),onHeaders={conn->
      val allowed=setOf("x-ratelimit-limit-requests","x-ratelimit-remaining-requests","x-ratelimit-reset-requests","x-ratelimit-limit-tokens","x-ratelimit-remaining-tokens","x-ratelimit-reset-tokens","retry-after")
      for(name in allowed){
        val value=conn.getHeaderField(name)
        if(value!=null&&value.length<=64&&value.matches(Regex("[A-Za-z0-9 .:,-]+")))rateHeaders.put(name,value)
      }
      // Discover only field names, never unknown header values, tokens or cookies.
      conn.headerFields.keys.filterNotNull().map{it.lowercase()}.distinct().sorted().filter{
        it.matches(Regex("[a-z0-9-]{1,80}"))&&(it.contains("ratelimit")||it.contains("rate-limit")||it.contains("quota")||it.contains("usage"))
      }.take(30).forEach{names.put(it)}
    }){input->
      val reader=input.bufferedReader(Charsets.UTF_8)
      var count=0L
      while(true){
        check();val s=reader.readLine()?:break;count+=s.length;require(count<=8*1024*1024){"Response exceeds alpha limit"}
        if(!s.startsWith("data:"))continue
        val raw=s.substring(5).trim();if(raw.isEmpty()||raw=="[DONE]")continue
        val event=JSONObject(raw)
        when(event.optString("type")){
          "response.completed"->return@http event.getJSONObject("response").put("pocketpal_rate_headers",rateHeaders).put("pocketpal_rate_header_names",names)
          "response.failed","response.incomplete","error"->{
            val err=event.optJSONObject("response")?.optJSONObject("error")?:event
            val code=err.optString("code")
            throw IllegalStateException(if(code.startsWith("subscription_sharing_"))"ChatGPT plan usage unavailable or limit reached; check Settings / Usage" else "ChatGPT response did not complete")
          }
        }
      }
      throw IllegalStateException("Stream ended without response.completed")
    }
  }
  // Errors are sanitized by the RN wrapper; never expose raw HTTP bodies or credentials.
  fun execute(action:String,payload:String):JSONObject{
    require(busy.compareAndSet(false,true)){"ChatGPT connection busy"}
    cancelled.set(false)
    try{return when(action){
      "status"->status(load())
      "network_doctor"->networkDoctor()
      "signin"->signIn()
      "signout"->signOut()
      "models"->models()
      "response"->infer(JSONObject(payload))
      else->throw IllegalArgumentException("Unsupported ChatGPT plan action")
    }}finally{busy.set(false)}
  }
}
