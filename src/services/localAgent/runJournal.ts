import * as FS from '@dr.pogodin/react-native-fs';
import type {AgentEvent} from '../agent/AgentRunner.types';
import {summarizeJournal,type Receipt,type RunStatus,type RunSummary} from '../agent/RunReceipts';
export type {RunSummary};
export const RUN_ROOT=FS.DocumentDirectoryPath+'/AgentRuns';

/** Private receipt journal, not a replay log. Consumer awaits persistence of
 * dispatch receipt before resuming the serialized local runner. No prompts,
 * arguments, results, keys or script contents are written here. */
export class RunJournal {
  private file:string;
  private started=false;
  private ended=false;
  private unknown=false;
  private blocked=false;
  private pending=new Set<string>();
  constructor(private readonly runId:string){
    const safe=runId.replace(/[^A-Za-z0-9_-]/g,'_').slice(0,100);
    if(!safe)throw Error('Invalid run identifier');
    this.file=RUN_ROOT+'/'+Date.now()+'-'+safe+'.jsonl';
  }
  private async append(event:Omit<Receipt,'time'>){
    const line=JSON.stringify({...event,time:Date.now()})+'\n';
    await FS.appendFile(this.file,line,'utf8');
    if(!(await FS.readFile(this.file,'utf8')).endsWith(line))throw Error('Run journal write verification failed');
  }
  async record(event:AgentEvent,aborted:boolean){
    if(event.type==='run_started'){
      await FS.mkdir(RUN_ROOT);
      if(await FS.exists(this.file))throw Error('Run journal already exists');
      await FS.writeFile(this.file,'','utf8');
      this.started=true;
      await this.append({type:'begin',runId:this.runId});
    }else if(!this.started||this.ended)return;
    else if(event.type==='tool_call_started'){
      const id=event.call.id;
      await this.append({type:'tool_start',callId:id,tool:event.call.function.name});
      this.pending.add(id);
    }else if(event.type==='tool_call_finished'){
      const result=event.outcome.result;
      const code=result.type==='error'?result.errorCode:undefined;
      const status=code==='external_unknown'?'unknown':code==='user_declined'||code==='method_declined'||code==='policy_blocked'?'blocked':result.type==='error'?'error':'returned';
      this.unknown ||= status==='unknown';
      this.blocked ||= code==='user_declined';
      await this.append({type:'tool_end',callId:event.outcome.callId,tool:event.outcome.toolName,result:status});
      this.pending.delete(event.outcome.callId);
    }else if(event.type==='step_finished'){
      await this.append({type:'step',step:event.turn});
    }else if(event.type==='run_finished'){
      await this.finish(this.unknown?'unknown':aborted?'cancelled':this.blocked?'blocked':event.result.hitMaxTurns?'budget':'returned');
    }else if(event.type==='run_failed')await this.finish('failed');
  }
  async finish(status:Exclude<RunStatus,'unfinished'>){
    if(!this.started||this.ended)return;
    await this.append({type:'end',status:this.unknown||this.pending.size>0?'unknown':status});
    this.ended=true;
  }
}
export async function listRunJournals():Promise<RunSummary[]>{
  if(!await FS.exists(RUN_ROOT))return [];
  const files=(await FS.readDir(RUN_ROOT)).filter(x=>x.isFile()&&/^\d+-[A-Za-z0-9_-]+\.jsonl$/.test(x.name))
    .sort((a,b)=>b.name.localeCompare(a.name)).slice(0,20);
  return Promise.all(files.map(async file=>{
    try{
      if(Number(file.size)>256000)throw Error('journal too large');
      return summarizeJournal(await FS.readFile(file.path,'utf8'),file.name);
    }catch{return {id:file.name,started:0,last:0,status:'unknown' as const,calls:0,pending:0,errors:0,corrupt:true};}
  }));
}
export async function clearRunJournals(){
  if(await FS.exists(RUN_ROOT))await FS.unlink(RUN_ROOT);
}
