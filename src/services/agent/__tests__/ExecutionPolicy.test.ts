import {runAgent} from '../AgentRunner';
import {ExecutionPolicy} from '../ExecutionPolicy';
import type {AgentEvent} from '../AgentRunner.types';
import type {CompletionEngine, CompletionResult, ApiCompletionParams} from '../../../utils/completionTypes';
import type {TalentEngine, TalentResult} from '../../talents/types';

const call=(id:string,name:string,args:Record<string,unknown>={})=>({id,type:'function' as const,function:{name,arguments:JSON.stringify(args)}});
const result=(...calls:ReturnType<typeof call>[]):CompletionResult=>({text:'',content:'',tool_calls:calls});
const error=(message:string):TalentResult=>({type:'error',summary:message,errorMessage:message});
const talent=(name:string,execute:TalentEngine['execute']):TalentEngine=>({name,execute,toToolDefinition:()=>({type:'function',function:{name,description:name,parameters:{}}})});
async function run(scripts:CompletionResult[],handlers:TalentEngine[],inspectionOnly=false){
  const completion=jest.fn(async (_params:ApiCompletionParams)=>scripts.shift()??{text:'final',content:'final'});
  const engine:CompletionEngine={completion,stopCompletion:jest.fn(async()=>{})};
  const events:AgentEvent[]=[];
  for await(const event of runAgent({engine,initialParams:{messages:[],tools:handlers.map(t=>t.toToolDefinition())} as ApiCompletionParams,
    allowedTalentNames:handlers.map(t=>t.name),talentLookup:name=>handlers.find(t=>t.name===name),
    triggerMarkers:[],messageId:'test',maxTurns:8,executionPolicy:{deniedMessage:'Stopped by user',inspectionOnly}}))events.push(event);
  return {events,completion};
}

describe('Local Agent execution policy',()=>{
  it('does not dispatch another tool after a refusal, even in the same batch, and does not ask the model again',async()=>{
    const denied=jest.fn(async():Promise<TalentResult>=>({type:'error',summary:'denied',errorMessage:'denied',errorCode:'user_declined'}));
    const other=jest.fn(async():Promise<TalentResult>=>({type:'text',summary:'done'}));
    const {events,completion}=await run([result(call('a','local_workspace'),call('b','local_terminal'))],[talent('local_workspace',denied),talent('local_terminal',other)]);
    expect(denied).toHaveBeenCalledTimes(1);expect(other).not.toHaveBeenCalled();expect(completion).toHaveBeenCalledTimes(1);
    expect(events).toContainEqual({type:'token',delta:{content:'Stopped by user'}});
    expect(events.filter(e=>e.type==='tool_call_finished')).toHaveLength(2);
  });
  it('disables failed web reader but permits an unrelated tool and omits the reader from the next schema',async()=>{
    const read=jest.fn(async()=>error('request failed (401)'));
    const device=jest.fn(async():Promise<TalentResult>=>({type:'text',summary:'device'}));
    const {completion}=await run([result(call('a','read_url',{url:'a'}),call('b','read_url',{url:'b'}),call('c','local_device')),result(call('d','read_url',{url:'c'}))],[talent('read_url',read),talent('local_device',device)]);
    expect(read).toHaveBeenCalledTimes(1);expect(device).toHaveBeenCalledTimes(1);
    expect(completion.mock.calls[1][0].tools).toEqual([expect.objectContaining({function:expect.objectContaining({name:'local_device'})})]);
    expect(completion.mock.calls[2][0].tools).toEqual([expect.objectContaining({function:expect.objectContaining({name:'local_device'})})]);
  });
  it('rejects a method without stopping a permitted alternative, including a sibling call',async()=>{
    const reject=jest.fn(async():Promise<TalentResult>=>({type:'error',summary:'method declined',errorMessage:'method declined',errorCode:'method_declined'}));
    const alternative=jest.fn(async():Promise<TalentResult>=>({type:'text',summary:'done'}));
    const {completion}=await run([result(call('a','local_workspace'),call('b','local_workspace'),call('c','local_terminal'))],[talent('local_workspace',reject),talent('local_terminal',alternative)]);
    expect(reject).toHaveBeenCalledTimes(1);expect(alternative).toHaveBeenCalledTimes(1);
    expect(completion.mock.calls[1][0].tools).toEqual([expect.objectContaining({function:expect.objectContaining({name:'local_terminal'})})]);
  });
  it('bounds identical failures even with reordered JSON arguments, but permits a changed call',async()=>{
    const execute=jest.fn(async(args:Record<string,unknown>):Promise<TalentResult>=>args.path==='ok'?{type:'text',summary:'ok'}:error('missing'));
    await run([result(call('a','local_workspace',{path:'bad',action:'read'})),result(call('b','local_workspace',{action:'read',path:'bad'})),result(call('c','local_workspace',{path:'bad',action:'read'}),call('d','local_workspace',{path:'ok',action:'read'}))],[talent('local_workspace',execute)]);
    expect(execute).toHaveBeenCalledTimes(3);
  });
  it('replays an identical completed private write only after compaction, without repeating the side effect',()=>{
    const policy=new ExecutionPolicy();
    const write=call('a','local_workspace',{action:'write',path:'x',content:'one'});
    policy.observe(write,{callId:'a',toolName:'local_workspace',result:{type:'text',summary:'verified'},responseContent:'verified'});
    expect(policy.replayCompleted(write)).toBeUndefined();
    policy.markCompacted();
    expect(policy.replayCompleted({...write,id:'b'})?.callId).toBe('b');
    expect(policy.replayCompleted(call('c','local_workspace',{action:'write',path:'x',content:'two'}))).toBeUndefined();
    policy.observe(call('d','local_workspace',{action:'write',path:'x',content:'two'}),{callId:'d',toolName:'local_workspace',result:{type:'text',summary:'verified two'},responseContent:'verified two'});
    expect(policy.replayCompleted(write)).toBeUndefined();
  });
  it('does not discard ordinary recovery after a missing file',async()=>{
    const execute=jest.fn(async(args:Record<string,unknown>):Promise<TalentResult>=>args.action==='read'?error('ENOENT'):{type:'text',summary:'created'});
    await run([result(call('a','local_workspace',{action:'read'})),result(call('b','local_workspace',{action:'write'}))],[talent('local_workspace',execute)]);
    expect(execute).toHaveBeenCalledTimes(2);
  });
});


describe('unknown external effect',()=>{
  it('blocks siblings and emits a deterministic warning, never replaying an uncertain operation',async()=>{
    const unknown=jest.fn(async():Promise<TalentResult>=>({type:'error',summary:'No callback',errorMessage:'unknown',errorCode:'external_unknown'}));
    const other=jest.fn(async():Promise<TalentResult>=>({type:'text',summary:'done'}));
    const {events,completion}=await run([result(call('a','local_termux'),call('b','local_autopie'))],[talent('local_termux',unknown),talent('local_autopie',other)]);
    expect(unknown).toHaveBeenCalledTimes(1);expect(other).not.toHaveBeenCalled();
    expect(completion).toHaveBeenCalledTimes(1);
    expect(events).toContainEqual({type:'token',delta:{content:'External operation outcome is unknown. Further actions stopped; verify the external executor before retrying.'}});
  });
});

describe('T07 — bounded web transport errors',()=>{
  it('stops a search-only task after two timeouts even when the query changes',async()=>{
    const search=jest.fn(async()=>error('timed out'));
    const {events,completion}=await run([result(call('a','web_search',{query:'one'})),result(call('b','web_search',{query:'two'})),result(call('c','web_search',{query:'three'}))],[talent('web_search',search)]);
    expect(search).toHaveBeenCalledTimes(2);
    expect(completion).toHaveBeenCalledTimes(2);
    expect(events.some(e=>e.type==='token'&&e.delta.content?.includes('failed twice consecutively'))).toBe(true);
  });
  it('does not disable local tools or an independent reader after search timeouts',async()=>{
    const search=jest.fn(async()=>error('timed out'));
    const device=jest.fn(async():Promise<TalentResult>=>({type:'text',summary:'device'}));
    const reader=jest.fn(async():Promise<TalentResult>=>({type:'text',summary:'page'}));
    await run([result(call('a','web_search',{query:'one'})),result(call('b','web_search',{query:'two'}),call('c','web_search',{query:'three'}),call('d','local_device'),call('e','read_url'))],[talent('web_search',search),talent('local_device',device),talent('read_url',reader)]);
    expect(search).toHaveBeenCalledTimes(2);expect(device).toHaveBeenCalledTimes(1);expect(reader).toHaveBeenCalledTimes(1);
  });
  it('resets consecutive failure count after a response and on a new task',()=>{
    const p=new ExecutionPolicy(),c=call('a','web_search',{query:'one'});
    const observe=(r:TalentResult)=>p.observe(c,{callId:c.id,toolName:c.function.name,result:r,responseContent:r.summary});
    observe(error('timed out'));observe(error('no results'));observe(error('timed out'));
    expect(p.before(c)).toBeUndefined();
    observe(error('timed out'));expect(p.before(c)).toContain('two consecutive');
    expect(new ExecutionPolicy().before(c)).toBeUndefined();
  });
});

describe('T11 — inspection-only enforcement',()=>{
  it('prevents stale write intent after actual read and hash, before executor or consent',async()=>{
    const exec=jest.fn(async():Promise<TalentResult>=>({type:'text',summary:'returned'}));
    const {events}=await run([result(call('r','local_workspace',{action:'read',path:'x'})),result(call('h','local_workspace',{action:'hash',path:'x'})),result(call('w','local_workspace',{action:'write',path:'x',content:'changed'}))],[talent('local_workspace',exec)],true);
    expect(exec).toHaveBeenCalledTimes(2);
    expect(events.some(e=>e.type==='tool_call_finished'&&e.outcome.result.type==='error'&&e.outcome.result.errorCode==='policy_blocked')).toBe(true);
  });
  it('blocks alternate effectful adapters while still permitting observation',()=>{
    const p=new ExecutionPolicy(true);
    for(const c of [call('a','local_workspace',{action:'write'}),call('b','local_shared_workspace',{action:'write_new'}),call('c','local_termux',{action:'direct_python'}),call('d','local_autopie',{action:'run_recipe'}),call('e','local_screen',{action:'click'}),call('f','local_mcp',{action:'call'}),call('g','local_terminal',{command:'mkdir x'}),call('h','unknown_tool')])expect(p.before(c)).toContain('inspection');
    expect(p.before(call('i','local_workspace',{action:'read'}))).toBeUndefined();
    expect(p.before(call('j','local_terminal',{command:'uname -r'}))).toBeUndefined();
  });
});
