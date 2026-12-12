import type {ApiCompletionParams,CompletionEngine} from '../../utils/completionTypes';
import type {TalentEngine,TalentExecuteContext,TalentResult,ToolDefinition} from '../talents/types';
import {wrapUntrusted} from '../talents/untrustedContent';

type Role='planner'|'reviewer';
type Provider={name:string;remote:boolean;getEngine:()=>Promise<CompletionEngine>};
type Authorize=(detail:string,ctx?:TalentExecuteContext)=>Promise<void>;
export class RoleSession implements TalentEngine {
  readonly name='local_consult';
  used=0;
  private remaining=0;
  constructor(private readonly provider:Provider,private readonly params:ApiCompletionParams,private readonly authorize:Authorize){}
  setRemaining(n:number){this.remaining=Math.max(0,n);}
  toToolDefinition():ToolDefinition{
    return {type:'function',function:{name:this.name,description:'Ask a bounded, sequential planner or reviewer for text-only advice. It cannot execute tools, grant permissions or see the chat unless you pass relevant context. At most two calls per task and subject to the same turn budget. The main agent remains responsible for actual execution and verification.',parameters:{type:'object',properties:{role:{type:'string',enum:['planner','reviewer']},task:{type:'string',maxLength:2000},context:{type:'string',maxLength:2000}},required:['role','task'],additionalProperties:false}}};
  }
  async execute(args:Record<string,unknown>,ctx?:TalentExecuteContext):Promise<TalentResult>{
    const error=(message:string,errorCode?:'user_declined'|'method_declined'):TalentResult=>({type:'error',summary:message,errorMessage:message,...(errorCode?{errorCode}:{})});
    if(this.used>=2||this.remaining<=0)return error('Shared consultation budget exhausted');
    if(!['planner','reviewer'].includes(String(args.role))||typeof args.task!=='string'||!args.task.trim()||args.task.length>2000||
       (args.context!==undefined&&(typeof args.context!=='string'||args.context.length>2000)))return error('Invalid consultation request');
    const role=args.role as Role;
    const payload=JSON.stringify({task:args.task,context:args.context??''});
    if(ctx?.signal.aborted)return error('Cancelled');
    if(this.provider.remote){
      try{await this.authorize('Remote model: '+this.provider.name+'\n\nData to transmit:\n'+payload,ctx);}
      catch(e){
        const code=(e as {code?:unknown})?.code;
        return error('Remote consultation declined or cancelled',code==='method_declined'?'method_declined':'user_declined');
      }
    }
    if(ctx?.signal.aborted)return error('Cancelled');
    this.used++;this.remaining--;
    let engine:CompletionEngine|undefined;
    const stop=()=>{void engine?.stopCompletion().catch(()=>{});};
    try{
      engine=await this.provider.getEngine();
      if(ctx?.signal.aborted)return error('Cancelled');
      ctx?.signal.addEventListener('abort',stop,{once:true});
      const result=await engine.completion({...this.params,
        tools:undefined,grammar:undefined,tool_choice:undefined,response_format:undefined,
        enable_thinking:false,reasoning:{enabled:false},chat_template_kwargs:{...this.params.chat_template_kwargs,enable_thinking:false},
        n_predict:256,temperature:0.2,
        messages:[
          {role:'system',content:role==='planner'?'Give a concise actionable plan and identify missing evidence. You have no tools; never claim an action was performed.':'Review the supplied plan or evidence for errors, omissions and unverified assumptions. You have no tools; do not claim new facts or execution.'},
          {role:'user',content:payload},
        ]});
      if(ctx?.signal.aborted||result.interrupted)return error('Consultation cancelled');
      if(result.context_full||result.truncated||result.tool_calls?.length||!result.content?.trim())return error('Consultation did not return usable advice');
      return {type:'text',summary:wrapUntrusted(JSON.stringify({role,provider:this.provider.name,remote:this.provider.remote,advice:result.content.slice(0,2400),tokens:result.tokens_predicted??null,verified:false,note:'Advisory only. Main agent must check actual results.'}))};
    }catch{return error('Consultation provider failed; no automatic fallback or retry');}
    finally{ctx?.signal.removeEventListener('abort',stop);}
  }
}
