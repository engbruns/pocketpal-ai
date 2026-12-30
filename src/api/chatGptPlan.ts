import NativeLocalTerminal from '../specs/NativeLocalTerminal';
import {planUsageStore} from './chatGptPlanUsage';
import type {ApiCompletionParams,CompletionEngine,CompletionResult,CompletionStreamData} from '../utils/completionTypes';
import type {RemoteModelInfo} from '../utils/types';
import {planBody,planResult,planReasoningGroup,type PlanReasoningGroup} from './chatGptPlanWire';
export {CHATGPT_PLAN_SERVER} from './chatGptPlanWire';
export type PlanStatus={connected:boolean;registered:boolean;email:string;registration:string;revocation_confirmed?:boolean};
export async function planRequest<T>(action:string,payload:unknown={}):Promise<T>{
  if(!NativeLocalTerminal?.chatGptPlan)throw Error('Install the ChatGPT plan enabled Android APK');
  return JSON.parse(await NativeLocalTerminal.chatGptPlan(action,JSON.stringify(payload))) as T;
}
export async function cancelPlan(){await NativeLocalTerminal?.cancelChatGptPlan?.();}
export async function planModels():Promise<RemoteModelInfo[]>{
  const result=await planRequest<{models:{id:string;display_name:string}[]}>('models');
  return result.models.map(m=>({id:m.id,object:'model',owned_by:'ChatGPT plan',display_name:m.display_name}));
}
export class ChatGPTPlanCompletionEngine implements CompletionEngine{
  private stopped=false;
  private groups:PlanReasoningGroup[]=[];
  private imageCache=new Map<string,string>();
  constructor(private readonly model:string,private readonly registration:string){}
  async completion(params:ApiCompletionParams,callback?:(data:CompletionStreamData)=>void):Promise<CompletionResult>{
    this.stopped=false;
    // Only explicit user composer/history attachments; never tool-provided paths.
    const messages=await Promise.all((params.messages??[]).map(async message=>{
      if(!Array.isArray(message.content))return message;
      if(message.role!=='user')throw Error('Only user attachments can contain images');
      const parts=await Promise.all(message.content.map(async (part:any)=>{
        if(part.type!=='image_url')return part;
        const uri=part.image_url?.url;
        if(typeof uri!=='string')throw Error('Invalid image attachment');
        let url=this.imageCache.get(uri);
        if(!url){
          if(!NativeLocalTerminal?.preparePlanImage)throw Error('Update the full Android APK to send images');
          const result=JSON.parse(await NativeLocalTerminal.preparePlanImage(uri));
          if(typeof result.data_url!=='string')throw Error('Cannot prepare selected image');
          url=result.data_url as string;
          if(this.imageCache.size>=5)this.imageCache.delete(this.imageCache.keys().next().value!);
          this.imageCache.set(uri,url);
        }
        return {...part,image_url:{url}};
      }));
      return {...message,content:parts};
    }));
    if(this.stopped)return {text:'',content:'',interrupted:true};
    const frames=(params as ApiCompletionParams&{screenFrames?:ReadonlyMap<string,string>}).screenFrames;
    if(frames?.size)this.groups=[]; // no encrypted reasoning prefix retaining screen pixels between tasks
    const body=planBody(this.model,{...params,messages} as ApiCompletionParams,this.groups,frames);
    if(JSON.stringify(body).length>2*1024*1024)throw Error('Chat with attachments exceeds 2 MiB request limit. Start a new chat or use fewer images.');
    const response=await planRequest<any>('response',{registration:this.registration,body});
    planUsageStore.record(response?.usage,response?.pocketpal_rate_headers,response?.pocketpal_rate_header_names);
    if(this.stopped)return {text:'',content:'',interrupted:true};
    const result=planResult(response);
    const group=planReasoningGroup(body.input,response,result);
    if(group&&!frames?.size){this.groups=[...this.groups.filter(g=>body.input.some((item:any)=>item.type==='reasoning'&&g.items.some((old:any)=>old.id===item.id))),group].slice(-8);}else this.groups=[];
    // Initial alpha consumes SSE natively and exposes only the verified completed step.
    callback?.({content:result.content,accumulated_text:result.content,tool_calls:result.tool_calls});
    return result;
  }
  async stopCompletion(){this.stopped=true;this.groups=[];this.imageCache.clear();await cancelPlan();}
}
