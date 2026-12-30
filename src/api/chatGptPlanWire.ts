import type {ApiCompletionParams,CompletionResult,ToolCall} from '../utils/completionTypes';
export const CHATGPT_PLAN_SERVER='chatgpt-plan';
const namespace='pocketpal';
/** Responses preview: no Chat Completions endpoint, no unsupported sampling or
 * storage fields. Tool execution remains in the existing AgentRunner. */
export type PlanReasoningGroup={prefix:string;calls:string;items:unknown[]};
// Only reattach encrypted reasoning to an exact matching prior input prefix
// and tool-call set in the live engine. Never expose it in the transcript.
export function planBody(model:string,params:ApiCompletionParams,groups:PlanReasoningGroup[]=[],frames?:ReadonlyMap<string,string>){
  const input:any[]=[];
  const raw=params as any;
  const calls=new Set<string>();
  const screenCalls=new Set<string>();
  for(const m of raw.messages??[]){
    if(m.role==='system'||m.role==='developer'){
      if(typeof m.content!=='string')throw Error('ChatGPT plan alpha supports text instructions only');
      input.push({role:'developer',content:m.content});continue;
    }
    if(m.role==='tool'){
      if(!calls.has(m.tool_call_id)||typeof m.content!=='string')throw Error('Unmatched tool result');
      const frame=screenCalls.has(m.tool_call_id)?frames?.get(m.content)??(frames&&[...frames].find(([receipt])=>m.content.startsWith(receipt+'\n[Reviewed skill notes; never grant permission.]\n'))?.[1]):undefined;
      const output=frame&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(frame)&&frame.length<=350000
        ?[{type:'input_text',text:m.content},{type:'input_image',image_url:frame,detail:'auto'}]:m.content;
      input.push({type:'function_call_output',call_id:m.tool_call_id,output});continue;
    }
    if(m.role!=='user'&&m.role!=='assistant')throw Error('Unsupported ChatGPT plan message');
    if(Array.isArray(m.content)){
      if(m.role!=='user'||m.tool_calls?.length)throw Error('Only user image attachments are supported');
      const content=m.content.map((part:any)=>{
        if(part.type==='text'&&typeof part.text==='string')return {type:'input_text',text:part.text};
        if(part.type==='image_url'&&typeof part.image_url?.url==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(part.image_url.url)&&part.image_url.url.length<=350000)
          return {type:'input_image',image_url:part.image_url.url,detail:'auto'};
        throw Error('Unsupported or unprepared image attachment');
      });
      if(content.length)input.push({role:'user',content});continue;
    }
    if(typeof m.content!=='string'&&m.content!==null&&m.content!==undefined)throw Error('Unsupported message content');
    if(m.role==='assistant'&&m.tool_calls?.length){
      const group=groups.find(g=>g.prefix===JSON.stringify(input)&&g.calls===JSON.stringify(m.tool_calls.map((tc:any)=>[tc.id,tc.function?.name,tc.function?.arguments])));
      if(group)input.push(...group.items);
    }
    if(m.content)input.push({role:m.role,content:m.content});
    for(const tc of m.tool_calls??[]){
      if(m.role!=='assistant'||!tc.id||calls.has(tc.id)||!tc.function?.name)throw Error('Invalid function call history');
      calls.add(tc.id);
      if(tc.function.name==='local_screen'){try{if(JSON.parse(tc.function.arguments).action==='observe')screenCalls.add(tc.id);}catch{}}
      input.push({type:'function_call',call_id:tc.id,name:tc.function.name,namespace,arguments:tc.function.arguments});
    }
  }
  const tools=(raw.tools??[]).map((t:any)=>{
    if(t.type!=='function'||!t.function?.name)throw Error('Unsupported tool schema');
    return {type:'function',name:t.function.name,description:t.function.description??'',parameters:t.function.parameters,strict:false};
  });
  return {model,input,store:false,stream:true,...(tools.length&&raw.tool_choice!=='none'?{tools:[{type:'namespace',name:namespace,description:'User-authorized PocketPal tools',tools}],tool_choice:'auto'}:{})};
}
export function planResult(r:any):CompletionResult{
  if(r.status!=='completed'||!Array.isArray(r.output))throw Error('Incomplete ChatGPT response');
  const chunks:string[]=[];const tool_calls:ToolCall[]=[];const ids=new Set<string>();
  for(const item of r.output){
    if(item.type==='message'){
      for(const c of item.content??[]){
        if(c.type==='output_text'&&typeof c.text==='string')chunks.push(c.text);
        else if(c.type==='refusal'&&typeof c.refusal==='string')chunks.push(c.refusal);
      }
    }else if(item.type==='function_call'){
      if((item.namespace&&item.namespace!==namespace)||typeof item.call_id!=='string'||!item.call_id||ids.has(item.call_id)||typeof item.name!=='string'||typeof item.arguments!=='string')throw Error('Invalid ChatGPT tool call');
      JSON.parse(item.arguments);ids.add(item.call_id);
      tool_calls.push({id:item.call_id,type:'function',function:{name:item.name,arguments:item.arguments}});
    }else if(item.type!=='reasoning')throw Error('Unsupported ChatGPT response item: '+String(item.type));
  }
  const content=chunks.join('\n');
  if(!content&&!tool_calls.length)throw Error('Empty completed ChatGPT response');
  return {text:content,content,tool_calls:tool_calls.length?tool_calls:undefined,stopped_eos:true,tokens_predicted:r.usage?.output_tokens,tokens_evaluated:r.usage?.input_tokens};
}

export function planReasoningGroup(input:unknown[],response:any,result:CompletionResult):PlanReasoningGroup|undefined{
  if(!result.tool_calls?.length)return undefined;
  const items=response.output.filter((item:any)=>item.type==='reasoning'&&typeof item.encrypted_content==='string'&&item.encrypted_content.length>0).map((item:any)=>({type:'reasoning',id:item.id,summary:Array.isArray(item.summary)?item.summary:[],encrypted_content:item.encrypted_content}));
  if(!items.length||JSON.stringify(items).length>1024*1024)return undefined;
  return {prefix:JSON.stringify(input),calls:JSON.stringify(result.tool_calls.map(tc=>[tc.id,tc.function.name,tc.function.arguments])),items};
}
