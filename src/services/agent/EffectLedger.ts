import type {AgentToolCall,AgentToolOutcome} from '../../utils/types';
import type {TalentEngine,TalentResult,ToolDefinition,EffectEvidence} from '../talents/types';
import {wrapUntrusted} from '../talents/untrustedContent';
import {effectiveWorkspace,sharedRoot,PRIVATE_WORKSPACE} from '../localAgent/workspaceSelection';

type Receipt=Omit<EffectEvidence,'state'> & {callId:string;tool:string;time:number;state:'verified'|'observed'|'unknown'|'stale'};
/** Evidence is provided by an executor, never parsed from free-form model text
 * or stdout. It proves a scoped observation, not the user's entire task. */
export class EffectLedger implements TalentEngine {
  readonly name='local_evidence';
  private receipts:Receipt[]=[];
  private changed=false;
  constructor(private readonly defaultRoot=PRIVATE_WORKSPACE){}
  private invalidate(scope:string,target?:string,action?:string){
    for(const r of this.receipts){
      if((scope!=='*'&&scope!==r.scope)||r.state!=='verified')continue;
      if(target&&r.operation==='mkdir'&&target.startsWith(r.target+'/')&&['write','write_new','mkdir','copy'].includes(action??''))continue;
      if(!target||target===r.target||r.target.startsWith(target+'/')||target.startsWith(r.target+'/'))r.state='stale';
    }
  }
  private target(call:AgentToolCall):{scope:string;target?:string;action:string}|undefined{
    try{
      const a=JSON.parse(call.function.arguments||'{}'),name=call.function.name,action=String(a.action??'');
      if(name==='local_workspace'&&['mkdir','write'].includes(action)){const root=effectiveWorkspace(this.defaultRoot,a.workspace);return {scope:root===PRIVATE_WORKSPACE?'private':'saf:'+root,target:typeof a.path==='string'?a.path:undefined,action};}
      if(name==='local_shared_workspace'&&['mkdir','write_new','copy','rename','move','batch_apply'].includes(action))return {scope:'saf:'+sharedRoot(this.defaultRoot,a.root_id),target:action==='batch_apply'?undefined:typeof a.path==='string'?a.path:undefined,action};
      if(name==='local_terminal'&&typeof a.command==='string'&&/^mkdir\s/i.test(a.command))return {scope:'private',target:a.command.trim().slice(6).trim(),action:'mkdir'};
      if(name==='local_termux'&&['run_python','write','direct_python','direct_bash'].includes(action))return {scope:'*',action};
      if(name==='local_autopie'&&action==='run_recipe')return {scope:'*',action};
      if(name==='local_android'&&action==='launch')return {scope:'screen',action};
      if(name==='local_screen'&&!['status','snapshot'].includes(action))return {scope:'screen',action};
      if(name==='local_mcp'&&action==='call')return {scope:'*',action};
    }catch{}
    return undefined;
  }
  observe(call:AgentToolCall,outcome:AgentToolOutcome){
    const target=this.target(call),result=outcome.result;
    if(result.type==='error'&&(result.errorCode==='policy_blocked'||result.errorCode==='method_declined'||result.errorCode==='user_declined'))return;
    if(target){
      this.changed=true;
      this.invalidate(target.scope,target.target,target.action);
      // A transfer can affect both endpoints; invalidate previous destination evidence as well.
      if(target.scope.startsWith('saf:'))try{
        const args=JSON.parse(call.function.arguments||'{}');
        if(typeof args.destination==='string')this.invalidate(target.scope,args.destination);
      }catch{}
    }
    const explicit=result.type==='text'?result.evidence:undefined;
    if(explicit){
      // A later actual observation of the same target supersedes stale
      // evidence only when the observed hash matches the prior expected hash.
      if(explicit.sha256)for(const r of this.receipts){
        if(r.scope===explicit.scope&&r.target===explicit.target&&r.sha256===explicit.sha256&&r.state==='stale'&&explicit.state==='verified')r.state='verified';
      }
      this.receipts.push({...explicit,callId:call.id,tool:call.function.name,time:Date.now()});
    }else if(target){
      this.receipts.push({scope:target.scope,target:target.target??'(unscoped)',operation:target.action,state:result.type==='error'?'unknown':'observed',callId:call.id,tool:call.function.name,time:Date.now()});
    }
    this.receipts=this.receipts.slice(-80);
  }
  unresolved(){return this.changed?this.receipts.filter(r=>r.state!=='verified'&&r.operation!=='hash'):[];}
  note():string|undefined{
    const rows=this.unresolved();
    if(!rows.length)return undefined;
    return 'Unverified or stale effects: '+rows.slice(-8).map(r=>r.tool+' '+r.operation+' ['+r.state+']').join('; ')+'. Do not claim these effects were verified. Check actual target state where possible, without repeating side effects.';
  }
  toToolDefinition():ToolDefinition{
    return {type:'function',function:{name:this.name,description:'Inspect current executor receipts and identify stale/unknown/observed effects. Use actual read/hash/snapshot tools to verify state; a receipt is not proof of overall task success.',parameters:{type:'object',properties:{},additionalProperties:false}}};
  }
  async execute():Promise<TalentResult>{
    return {type:'text',summary:wrapUntrusted(JSON.stringify({receipts:this.receipts.slice(-16),note:this.note()??'No unresolved tracked effect; task success still requires its own criteria.'}))};
  }
}
