import type {TalentEngine,TalentExecuteContext,TalentResult,ToolDefinition} from '../talents/types';
import type {WorkerHandle} from '../localAgent/localWorker';
import type {ApiCompletionParams} from '../../utils/completionTypes';
import {wrapUntrustedTool} from '../talents/untrustedContent';
import {ApprovalSession} from './ApprovalSession';
import {runAgent} from './AgentRunner';

const fail=(message:string,errorCode?:'user_declined'|'method_declined'|'external_unknown'):TalentResult=>({type:'error',summary:message,errorMessage:message,...(errorCode?{errorCode}:{})});
/** Run-scoped sequential delegation. The child uses the SAME executor and
 * restricted parent tool set, not just a text consultation. Never recurse,
 * switch the active model, or grant new permissions. */
export class DelegateEngine implements TalentEngine{
  readonly name='local_delegate';
  private active=false;
  private broken=false;
  private seq=0;
  private readonly names:string[];
  constructor(private readonly modelName:string,private readonly openWorker:()=>Promise<WorkerHandle>,names:string[],private readonly lookup:(name:string)=>TalentEngine|undefined){
    this.names=[...new Set(names)].filter(n=>n.startsWith('local_')&&n!=='local_delegate'&&n!=='local_consult'&&n!=='local_mcp'&&n!=='local_screen'&&n!=='local_autopie');
  }
  toToolDefinition():ToolDefinition{
    return {type:'function',function:{name:this.name,description:'Delegate a concrete executable subtask to the selected on-device GGUF agent. It has a separate limited context and can perform actual permitted phone/ESP actions after confirmation. Choose an appropriate subset of tools, provide exact target IDs/arguments when known, and expect compact observed receipts. The child is not a cloud model and has no hosted web tools or recursive delegation; explicit external tools can still use their own network access. You remain responsible for checking results; if it is more efficient, use direct tools yourself.',parameters:{type:'object',properties:{task:{type:'string',minLength:1,maxLength:2400},tools:{type:'array',items:{type:'string',enum:this.names},minItems:1,maxItems:7}},required:['task','tools'],additionalProperties:false}}};
  }
  async execute(args:Record<string,unknown>,ctx?:TalentExecuteContext):Promise<TalentResult>{
    if(this.broken)return fail('Worker cleanup failed; restart app before further delegation');
    if(this.active||!ctx?.signal||ctx.signal.aborted)return fail('Worker busy, cancelled or outside active task');
    if(typeof args.task!=='string'||!args.task.trim()||args.task.length>2400||!Array.isArray(args.tools)||!args.tools.length||args.tools.length>7||args.tools.some(n=>typeof n!=='string'||!this.names.includes(n)))return fail('Invalid worker task or unauthorized tool subset');
    const names=[...new Set(args.tools as string[])];
    const handlers=new Map<string,TalentEngine>();
    for(const n of names){const h=this.lookup(n);if(!h)return fail('Worker tool unavailable: '+n);handlers.set(n,h);}
    this.active=true;
    const signal=ctx.signal;
    let worker:WorkerHandle|undefined;
    let dispatched=false;
    let result:TalentResult|undefined;
    const receipts:{tool:string;type:string;result:string}[]=[];
    const approval=new ApprovalSession('manual');
    try{
      worker=await this.openWorker();
      if(signal.aborted)return fail('Worker cancelled before execution');
      const params={
        messages:[
          {role:'system',content:'Execute the given subtask using the provided tools. Use exact observed identifiers and arguments. Only perform requested actions. Stop on denied or unknown effects. Verify actual results. Do not invent success. Return a short result. No hosted web tools or other agents. Use network-dependent external tools only when explicitly part of the task and approved.'},
          {role:'user',content:args.task},
        ],tools:[...handlers.values()].map(h=>h.toToolDefinition()),jinja:true,temperature:0.1,n_predict:768,enable_thinking:false,reasoning_format:'auto',parallel_tool_calls:false,
      } as ApiCompletionParams;
      for await(const event of runAgent({engine:worker.engine,initialParams:params,allowedTalentNames:names,triggerMarkers:[],messageId:'delegate-'+(++this.seq),signal,maxTurns:8,executionPolicy:{deniedMessage:'Operation declined; no more actions.',unknownMessage:'Effect uncertain; inspect before retrying.'},talentLookup:n=>{
        const h=handlers.get(n);return h?{name:h.name,toToolDefinition:()=>h.toToolDefinition(),execute:(a,c)=>{dispatched=true;return h.execute(a,c?{...c,approval}:c);}}:undefined;
      }})){
        if(event.type==='tool_call_finished'){
          const o=event.outcome;
          receipts.push({tool:o.toolName,type:o.result.type,result:o.responseContent.slice(0,1200)});
          if(o.result.type==='error'&&(o.result.errorCode==='user_declined'||o.result.errorCode==='external_unknown')){
            result=fail('Local worker stopped: '+o.result.errorMessage,o.result.errorCode);
          }
        }else if(event.type==='run_finished'&&!result){
          const errors=receipts.filter(x=>x.type==='error').length;
          result={type:'text',summary:wrapUntrustedTool(JSON.stringify({model:this.modelName,status:event.result.hitMaxTurns?'partial':receipts.length===0?'no_tool_execution':errors?'completed_with_errors':'completed',calls:receipts.length,errors,receipts:receipts.slice(-8),omitted_receipts:Math.max(0,receipts.length-8),report:(event.result.finalResult.content??'').slice(0,1600),note:'Child text is not proof; inspect actual receipts and verify physical effects.'}))};
        }else if(event.type==='run_failed'&&!result){
          result=fail('Local worker failed: '+event.error.message,dispatched?'external_unknown':undefined);
        }
      }
      if(signal.aborted)return fail('Worker cancelled; inspect any dispatched effects',dispatched?'external_unknown':undefined);
      return result??fail('Worker ended without final result',dispatched?'external_unknown':undefined);
    }catch(e){return fail('Local worker unavailable: '+(e instanceof Error?e.message:String(e)),dispatched?'external_unknown':undefined);}
    finally{
      try{await worker?.release();}catch(e){this.broken=true;console.warn('Worker context release failed',e);}
      this.active=false;
    }
  }
}
