import {parseToolArguments} from '../../agent/ToolValidation';
import {EffectLedger} from '../../agent/EffectLedger';
import type {AgentToolCall,AgentToolOutcome} from '../../../utils/types';
import type {TalentResult} from '../../talents/types';
const schema={type:'object',properties:{action:{type:'string',enum:['read','write']},path:{type:'string'}},required:['action'],additionalProperties:false};
const call=(name:string,args:Record<string,unknown>,id='a'):AgentToolCall=>({id,function:{name,arguments:JSON.stringify(args)}});
const result=(c:AgentToolCall,r:TalentResult):AgentToolOutcome=>({callId:c.id,toolName:c.function.name,result:r,responseContent:r.summary});
describe('local structured tool validation',()=>{
  it('accepts proper arguments and rejects wrong types/keys/missing/unsafe structures',()=>{
    expect(parseToolArguments('{"action":"read","path":"a"}',schema)).toEqual({action:'read',path:'a'});
    for(const raw of ['[]','null','{"action":"delete"}','{"action":3}','{"path":"x"}','{"action":"read","foo":1}','{"action":"read","__proto__":{}}'])expect(()=>parseToolArguments(raw,schema)).toThrow();
  });
});
describe('effect ledger',()=>{
  it('tracks adapter verification and invalidates earlier evidence after a later effect',()=>{
    const l=new EffectLedger(),c=call('local_workspace',{action:'write',path:'x'});
    l.observe(c,result(c,{type:'text',summary:'checked',evidence:{scope:'private',target:'x',operation:'write',state:'verified',sha256:'a'.repeat(64)}}));
    expect(l.note()).toBeUndefined();
    const d=call('local_termux',{action:'direct_python'},'b');
    l.observe(d,result(d,{type:'text',summary:'exit code 0'}));
    expect(l.note()).toContain('stale');expect(l.note()).toContain('observed');
  });
  it('does not trust textual success or count user-denied actions',()=>{
    const l=new EffectLedger(),c=call('local_workspace',{action:'write',path:'x'});
    l.observe(c,result(c,{type:'error',summary:'denied',errorMessage:'denied',errorCode:'user_declined'}));
    expect(l.note()).toBeUndefined();
    l.observe(c,result(c,{type:'text',summary:'verified true'}));
    expect(l.note()).toContain('observed');
  });
});

describe('T10 workspace receipt regression',()=>{
  it('does not stale verified parent directory existence when creating a child',()=>{
    const l=new EffectLedger(),d=call('local_workspace',{action:'mkdir',path:'alpha-test'});
    l.observe(d,result(d,{type:'text',summary:'mkdir',evidence:{scope:'private',target:'alpha-test',operation:'mkdir',state:'verified'}}));
    const w=call('local_workspace',{action:'write',path:'alpha-test/probe.txt'},'b');
    l.observe(w,result(w,{type:'text',summary:'write',evidence:{scope:'private',target:'alpha-test/probe.txt',operation:'write',state:'verified',sha256:'a'.repeat(64)}}));
    expect(l.note()).toBeUndefined();
  });
  it('does invalidate directory evidence for unknown external execution',()=>{
    const l=new EffectLedger(),d=call('local_workspace',{action:'mkdir',path:'a'});
    l.observe(d,result(d,{type:'text',summary:'mkdir',evidence:{scope:'private',target:'a',operation:'mkdir',state:'verified'}}));
    const b=call('local_termux',{action:'direct_bash'},'b');l.observe(b,result(b,{type:'text',summary:'returned'}));
    expect(l.note()).toContain('stale');
  });
});
