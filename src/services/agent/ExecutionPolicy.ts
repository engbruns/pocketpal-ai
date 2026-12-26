import type {AgentToolCall, AgentToolOutcome} from '../../utils/types';
import {inspectionCall} from './MutationGuard';

// Run-local state only. It never grants permissions and never dispatches a tool.
function fingerprint(call: AgentToolCall): string {
  let args: unknown;
  try {args=JSON.parse(call.function.arguments || '{}');}
  catch {return JSON.stringify([call.function.name,call.function.arguments]);}
  const normalize=(value: unknown): unknown=>{
    if(Array.isArray(value))return value.map(normalize);
    if(value && typeof value==='object')return Object.fromEntries(
      Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,normalize(v)]));
    return value;
  };
  return JSON.stringify([call.function.name,normalize(args)]);
}

function privateWriteTarget(call:AgentToolCall):string|undefined {
  if(call.function.name!=='local_workspace')return undefined;
  try{
    const args=JSON.parse(call.function.arguments||'{}');
    if((args.action==='write'||args.action==='mkdir')&&typeof args.path==='string')return args.path;
  }catch{}
  return undefined;
}

function actionKey(call:AgentToolCall):string|undefined {
  try{const a=JSON.parse(call.function.arguments||'{}');return typeof a.action==='string'?JSON.stringify([call.function.name,a.action]):undefined;}catch{return undefined;}
}
const isWeb=(name:string)=>name==='web_search'||name==='read_url';
// Match executor transport errors, not snippets, HTTP statuses or empty hits.
const transportError=(message:string)=>/^(?:timed out|timeout|network request failed|failed to fetch|fetch failed|network error|internet connection appears to be offline|unable to resolve host|no internet connection)(?:[.!])?$/i.test(message.trim());

export class ExecutionPolicy {
  constructor(private readonly inspectionOnly=false){}
  readonly webTransportBlocked=new Set<string>();
  private transportFailures=new Map<string,number>();
  webFailureMessage(russian:boolean):string {
    return russian
      ? 'Сетевой инструмент не ответил после двух последовательных ошибок соединения. Повторные обращения к нему в этой задаче остановлены. Это не означает отсутствия информации в интернете. Проверьте подключение и повторите запрос.'
      : 'A web tool failed twice consecutively due to connection errors. Further calls to that tool are stopped for this task. This is not evidence that the information is absent. Check the connection and retry.';
  }
  readonly disabled=new Set<string>();
  private declinedActions=new Set<string>();
  private failed=new Map<string,number>();
  private completed=new Map<string,{key:string;outcome:AgentToolOutcome}>();
  private compacted=false;
  markCompacted(){this.compacted=true;}
  replayCompleted(call:AgentToolCall):AgentToolOutcome|undefined{
    if(!this.compacted||this.before(call))return undefined;
    const target=privateWriteTarget(call);
    const cached=target===undefined?undefined:this.completed.get(target);
    if(!cached||cached.key!==fingerprint(call))return undefined;
    const responseContent='Previously completed in this task; not executed again. Verify current state with a read if needed.\n'+cached.outcome.responseContent;
    return {...cached.outcome,callId:call.id,result:{type:'text',summary:responseContent},responseContent};
  }
  denied=false;
  uncertainExternal=false;

  before(call: AgentToolCall): string | undefined {
    if(this.uncertainExternal)return 'Skipped: external operation outcome is unknown. Verify it before retrying.';
    if(this.denied)return 'Skipped: user declined a previous operation. No further actions in this task.';
    if(this.inspectionOnly&&!inspectionCall(call))return 'Skipped: this task is limited to inspection. No changes or external execution. Do not resume a denied operation; ask the user to unlock actions for a new task if needed.';
    if(this.webTransportBlocked.has(call.function.name))return 'Skipped: two consecutive network transport failures. Do not retry this tool until the next user task.';
    if(this.declinedActions.has(actionKey(call)??''))return 'Skipped: this operation type was declined for the current task; use a different approved operation, not a bypass.';
    if(this.disabled.has(call.function.name))return 'Skipped: this tool is unavailable for the current task.';
    if((this.failed.get(fingerprint(call))??0)>=2)return 'Skipped: identical call already failed twice. Do not repeat.';
    return undefined;
  }

  observe(call: AgentToolCall, outcome: AgentToolOutcome): void {
    const result=outcome.result;
    const target=privateWriteTarget(call);
    if(target!==undefined){
      if(result.type==='text')this.completed.set(target,{key:fingerprint(call),outcome});
      else this.completed.delete(target); // failed writes may have changed state
    }
    if(isWeb(call.function.name)){
      const name=call.function.name;
      if(result.type==='error'&&transportError(result.errorMessage)){
        const count=(this.transportFailures.get(name)??0)+1;
        this.transportFailures.set(name,count);
        if(count>=2){this.webTransportBlocked.add(name);this.disabled.add(name);}
        return;
      }
      // A response, including an empty search, is not a connection failure.
      this.transportFailures.delete(name);
    }
    if(result.type!=='error')return;
    if(result.errorCode==='user_declined'){
      this.denied=true;
      return;
    }
    const name=call.function.name;
    if(result.errorCode==='external_unknown'){
      this.uncertainExternal=true;
      this.disabled.add(name);
      return;
    }
    if(result.errorCode==='method_declined'){
      const key=actionKey(call);if(key)this.declinedActions.add(key);else this.disabled.add(name);
      return;
    }
    if((name==='web_search'||name==='read_url') && /^request failed \((401|403|429)\)$/.test(result.errorMessage)){
      this.disabled.add(name);
      return;
    }
    const key=fingerprint(call);
    this.failed.set(key,(this.failed.get(key)??0)+1);
  }
}

export function policyOutcome(call: AgentToolCall, message: string): AgentToolOutcome {
  return {callId:call.id,toolName:call.function.name,
    result:{type:'error',summary:message,errorMessage:message,errorCode:'policy_blocked'},
    responseContent:message};
}
