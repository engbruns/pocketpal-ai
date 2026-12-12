import type {TalentEngine,TalentExecuteContext,TalentResult,ToolDefinition} from '../talents/types';
import {wrapUntrusted} from '../talents/untrustedContent';
import {parseToolArguments} from './ToolValidation';

export type McpConfig={url:string;enabled:boolean};
type ToolInfo={name:string;description:string;inputSchema:Record<string,unknown>};
type Authorize=(detail:string,ctx?:TalentExecuteContext)=>Promise<void>;
type Transport=typeof fetch;
const PROTOCOLS=['2025-11-25','2025-03-26'];
const object=(value:unknown):Record<string,unknown>=>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Expected object in MCP response');
  return value as Record<string,unknown>;
};

export function validateMcpUrl(value:string):string{
  if(typeof value!=='string'||value.length>1000||/[\r\n]/.test(value))throw Error('Invalid MCP endpoint');
  const url=new URL(value.trim());
  const loopback=['localhost','127.0.0.1','[::1]'].includes(url.hostname.toLowerCase());
  if(url.username||url.password||url.hash||url.search||!(url.protocol==='https:'||url.protocol==='http:'&&loopback))throw Error('Use HTTPS or HTTP loopback; no URL credentials, query or fragment');
  return url.toString();
}
function decodeResponse(text:string,mime:string,id:number):Record<string,unknown>{
  let candidates:unknown[];
  if(mime.includes('application/json'))candidates=[JSON.parse(text)];
  else if(mime.includes('text/event-stream')){
    // Finite SSE responses only; a long-lived stream will time out. No
    // resumability or server-initiated requests are supported here.
    candidates=text.replace(/\r\n/g,'\n').split('\n\n').flatMap(block=>{
      const data=block.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');
      return data?[JSON.parse(data)]:[];
    });
  }else throw Error('Unsupported MCP response content type');
  const matching=candidates.filter(x=>x&&typeof x==='object'&&!Array.isArray(x)&&(x as Record<string,unknown>).id===id);
  if(matching.length!==1)throw Error('MCP response id mismatch');
  const row=object(matching[0]);
  if(row.jsonrpc!=='2.0'||row.error!==undefined||row.result===undefined)throw Error('MCP JSON-RPC returned an error or invalid response');
  return object(row.result);
}

/** Optional run-local MCP client. The model cannot configure a server, set
 * credentials or grant access. Every network operation has user consent.
 * Implements the 2025 Streamable HTTP lifecycle, JSON and finite SSE only. */
export class McpSession implements TalentEngine {
  readonly name='local_mcp';
  private url:string;
  private seq=0;
  private protocol?:string;
  private session?:string;
  private tools:ToolInfo[]=[];
  private listed=false;
  constructor(config:McpConfig,private readonly getToken:()=>Promise<string|undefined>,private readonly authorize:Authorize,private readonly transport:Transport=fetch){
    if(!config.enabled)throw Error('MCP disabled');
    this.url=validateMcpUrl(config.url);
  }
  toToolDefinition():ToolDefinition{
    return {type:'function',function:{name:this.name,description:'Use the one user-configured MCP server. List available tools (with consent) before calling an exact name. Arguments must match its returned schema. All network calls require user confirmation. No arbitrary server addresses or credentials.',parameters:{type:'object',properties:{action:{type:'string',enum:['status','list','call']},name:{type:'string',maxLength:128},arguments:{type:'object'}},required:['action'],additionalProperties:false}}};
  }
  private async request(method:string,params:Record<string,unknown>,signal?:AbortSignal,notification=false):Promise<Record<string,unknown>>{
    if(signal?.aborted)throw Error('Cancelled');
    const id=++this.seq;
    const token=await this.getToken();
    if(signal?.aborted)throw Error('Cancelled');
    const controller=new AbortController();
    const abort=()=>controller.abort();
    signal?.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(abort,25000);
    try{
      const headers:Record<string,string>={'Content-Type':'application/json','Accept':'application/json, text/event-stream'};
      if(token)headers.Authorization='Bearer '+token;
      if(this.session)headers['Mcp-Session-Id']=this.session;
      if(this.protocol)headers['MCP-Protocol-Version']=this.protocol;
      const response=await this.transport(this.url,{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',...(notification?{}:{id}),method,params}),signal:controller.signal,redirect:'error'});
      if(response.redirected||(response.url&&validateMcpUrl(response.url)!==this.url))throw Error('MCP redirects are not supported');
      if(!response.ok)throw Error('MCP HTTP request failed');
      if(notification){
        if(response.status!==202&&response.status!==204)throw Error('Unexpected notification response');
        return {};
      }
      const len=Number(response.headers.get('content-length')??0);
      if(Number.isFinite(len)&&len>160000)throw Error('MCP response exceeds limit');
      const raw=await response.text();
      if(raw.length>160000)throw Error('MCP response exceeds limit');
      const result=decodeResponse(raw,response.headers.get('content-type')??'',id);
      if(method==='initialize'){
        const session=response.headers.get('Mcp-Session-Id');
        if(session!==null){
          if(!/^[\x21-\x7e]{1,256}$/.test(session))throw Error('Invalid MCP session id');
          this.session=session;
        }
      }
      return result;
    }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
  }
  private async initialize(signal?:AbortSignal){
    if(this.protocol)return;
    const data=await this.request('initialize',{protocolVersion:PROTOCOLS[0],capabilities:{},clientInfo:{name:'PocketPal Local Agent',version:'0.5.0-alpha'}},signal);
    if(typeof data.protocolVersion!=='string'||!PROTOCOLS.includes(data.protocolVersion))throw Error('Server negotiated unsupported MCP protocol');
    const caps=object(data.capabilities??{});
    if(!caps.tools||typeof caps.tools!=='object')throw Error('MCP server did not advertise tools');
    this.protocol=data.protocolVersion;
    try{await this.request('notifications/initialized',{},signal,true);}
    catch(e){this.protocol=undefined;this.session=undefined;throw e;}
  }
  private async list(signal?:AbortSignal){
    await this.initialize(signal);
    const tools:ToolInfo[]=[];let cursor:unknown;let pages=0;
    do{
      const result=await this.request('tools/list',typeof cursor==='string'?{cursor}:{},signal);
      if(!Array.isArray(result.tools))throw Error('MCP tools list missing');
      for(const row of result.tools){
        if(tools.length>=60)break;
        const tool=object(row);
        if(typeof tool.name!=='string'||!/^[A-Za-z0-9_.-]{1,128}$/.test(tool.name)||tools.some(t=>t.name===tool.name))throw Error('Invalid or duplicate MCP tool name');
        const schema=object(tool.inputSchema);
        if(schema.type!=='object'||JSON.stringify(schema).length>12000)throw Error('Unsupported MCP tool input schema');
        tools.push({name:tool.name,description:typeof tool.description==='string'?tool.description.slice(0,600):'',inputSchema:schema});
      }
      cursor=result.nextCursor;pages++;
      if(cursor!==undefined&&cursor!==null&&(typeof cursor!=='string'||cursor.length>1000))throw Error('Invalid MCP cursor');
    }while(typeof cursor==='string'&&cursor&&pages<3&&tools.length<60);
    this.tools=tools;this.listed=true;
    // Do not fill the small model context with all schemas. Use list to
    // discover names; a named list request returns the exact schema.
    return {tools:tools.map(t=>({name:t.name,description:t.description.slice(0,160)})),truncated:!!cursor||tools.length===60};
  }
  async execute(args:Record<string,unknown>,ctx?:TalentExecuteContext):Promise<TalentResult>{
    const ok=(v:unknown):TalentResult=>({type:'text',summary:wrapUntrusted(JSON.stringify(v))});
    const error=(message:string,code?:'user_declined'|'method_declined'|'external_unknown'):TalentResult=>({type:'error',summary:message,errorMessage:message,...(code?{errorCode:code}:{})});
    if(args.action==='status')return ok({configured:true,protocol:this.protocol??null,listed:this.listed,tools:this.tools.length});
    if(args.action==='list'&&this.listed&&typeof args.name==='string'){
      const tool=this.tools.find(t=>t.name===args.name);
      return tool?ok({name:tool.name,description:tool.description,input_schema:tool.inputSchema}):error('Unknown MCP tool; list available names');
    }
    const selected=args.action==='call'&&typeof args.name==='string'&&this.listed?this.tools.find(t=>t.name===args.name):undefined;
    if(args.action!=='list'&&!selected)return error('List configured MCP tools first and select an exact name');
    let input:Record<string,unknown>={};
    if(selected){
      try{input=parseToolArguments(JSON.stringify(args.arguments??{}),selected.inputSchema);if(JSON.stringify(input).length>16000)throw Error('Input too large');}
      catch{return error('Invalid MCP tool arguments; inspect schema using list with name');}
    }
    try{
      await this.authorize('Server: '+this.url+'\n'+(selected?'Tool: '+selected.name+'\nArguments:\n'+JSON.stringify(input):'Initialize and list available tools'),ctx);
    }catch(e){return error('MCP request declined or cancelled',(e as {code?:unknown})?.code==='method_declined'?'method_declined':'user_declined');}
    if(ctx?.signal.aborted)return error('Cancelled');
    try{
      if(!selected)return ok(await this.list(ctx?.signal));
      const result=await this.request('tools/call',{name:selected.name,arguments:input},ctx?.signal);
      const summary=JSON.stringify(result);
      if(result.isError===true)return error('MCP server reported tool failure; effects may be incomplete','external_unknown');
      return ok({tool:selected.name,server_reported_result:summary.slice(0,12000),truncated:summary.length>12000,verified:false});
    }catch{return error(selected?'MCP call outcome unknown. Inspect external state before retrying.':'MCP server unavailable or incompatible',selected?'external_unknown':undefined);}
  }
}
