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
  constructor(private readonly model:string,private readonly registration:string){}
  async completion(params:ApiCompletionParams,callback?:(data:CompletionStreamData)=>void):Promise<CompletionResult>{
    this.stopped=false;
    const body=planBody(this.model,params,this.groups);
    const response=await planRequest<any>('response',{registration:this.registration,body});
    planUsageStore.record(response?.usage);
    if(this.stopped)return {text:'',content:'',interrupted:true};
    const result=planResult(response);
    const group=planReasoningGroup(body.input,response,result);
    if(group){this.groups=[...this.groups.filter(g=>body.input.some((item:any)=>item.type==='reasoning'&&g.items.some((old:any)=>old.id===item.id))),group].slice(-8);}else this.groups=[];
    // Initial alpha consumes SSE natively and exposes only the verified completed step.
    callback?.({content:result.content,accumulated_text:result.content,tool_calls:result.tool_calls});
    return result;
  }
  async stopCompletion(){this.stopped=true;this.groups=[];await cancelPlan();}
}
