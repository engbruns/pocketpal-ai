import {AgentMemory,clampThreshold,type MemoryCheckpoint} from '../AgentMemory';
import type {ApiCompletionParams} from '../../../utils/completionTypes';
const task='Do not change original.txt. Read it and create a copy.';
const initial=[{role:'system' as const,content:'Use verified tools.'},{role:'user' as const,content:'old '.repeat(4000)},{role:'assistant' as const,content:'previous'},{role:'user' as const,content:task}];
const measure=async(p:ApiCompletionParams)=>Math.ceil(JSON.stringify(p.messages).length/4);
const summary=jest.fn(async()=>({text:'Original is unchanged.',content:'Original is unchanged.'}));
describe('AgentMemory',()=>{
  it('retains the original task and exact archive, saves before swapping context, and summarizes without tools',async()=>{
    const saved:MemoryCheckpoint[]=[];
    const m=new AgentMemory(initial,{contextLength:2048,threshold:75,measure,save:async c=>{saved.push(c);}});
    m.observe([{id:'x',function:{name:'local_workspace',arguments:'{"path":"original.txt"}'}}],[{callId:'x',toolName:'local_workspace',responseContent:'actual evidence',result:{type:'text',summary:'actual evidence'}}],{text:'',content:''});
    const result=await m.compact({messages:initial} as ApiCompletionParams,summary);
    expect(result).toBeDefined();expect(JSON.stringify(result)).toContain(task);
    expect(saved).toHaveLength(1);expect(saved[0].archive).toContain('actual evidence');
    expect(saved[0].stats.after).toBeLessThan(saved[0].stats.before);
    expect((await m.execute({action:'read',index:4})).summary).toContain('actual evidence');
    expect((await m.execute({action:'read',index:999})).type).toBe('error');
  });
  it('does not compact below threshold',async()=>{
    const save=jest.fn(async()=>{});
    const messages=[{role:'user' as const,content:task}];
    const m=new AgentMemory(messages,{contextLength:8192,threshold:75,measure,save});
    expect(await m.compact({messages},summary)).toBeUndefined();expect(save).not.toHaveBeenCalled();
  });
  it('does not return a replacement if archive persistence fails',async()=>{
    const m=new AgentMemory(initial,{contextLength:2048,threshold:75,measure,save:async()=>{throw new Error('disk full');}});
    await expect(m.compact({messages:initial},summary)).rejects.toThrow('disk full');expect(m.lastStats).toBeUndefined();
  });
  it('does not compact a fresh single-message task just because the schema is large',async()=>{
    const save=jest.fn(async()=>{});
    const messages=[{role:'system' as const,content:'instructions'},{role:'user' as const,content:task}];
    const m=new AgentMemory(messages,{contextLength:2048,threshold:75,measure:async()=>1800,save});
    expect(await m.compact({messages},summary)).toBeUndefined();expect(save).not.toHaveBeenCalled();
  });
  it('falls back to the original prompt when native measurement is unavailable',async()=>{
    const save=jest.fn(async()=>{});
    const m=new AgentMemory(initial,{contextLength:2048,threshold:75,measure:async()=>{throw new Error('tokenizer unavailable');},save});
    expect(await m.compact({messages:initial},summary)).toBeUndefined();expect(save).not.toHaveBeenCalled();
  });
  it('clamps the trigger threshold',()=>{expect(clampThreshold(90)).toBe(85);expect(clampThreshold(2)).toBe(60);expect(clampThreshold(undefined)).toBe(75);});
});


describe('deterministic pruning',()=>{
  it('archives long old tool output before semantic summarization and keeps the recent round',async()=>{
    const old='Old verified result '.repeat(450);
    const messages=[
      {role:'system',content:'Use tools'},
      {role:'user',content:'Earlier exact constraint'},
      {role:'assistant',content:'',tool_calls:[{id:'old',type:'function',function:{name:'web_search',arguments:'{}'}}]},
      {role:'tool',tool_call_id:'old',content:old},
      {role:'assistant',content:'Previous answer'},
      {role:'user',content:'Now search the corrected term'},
      {role:'assistant',content:'',tool_calls:[{id:'new',type:'function',function:{name:'web_search',arguments:'{}'}}]},
      {role:'tool',tool_call_id:'new',content:'Recent result'},
    ] as NonNullable<ApiCompletionParams['messages']>;
    const save=jest.fn(async(_c:MemoryCheckpoint)=>{});
    const summarize=jest.fn(async()=>({text:'bad',content:'bad'}));
    const m=new AgentMemory(messages,{contextLength:2048,threshold:75,measure,save});
    const selected=await m.compact({messages},summarize);
    expect(JSON.stringify(selected)).toContain('Archived result entry 3');
    expect(JSON.stringify(selected)).toContain('Earlier exact constraint');
    expect(JSON.stringify(selected)).toContain('Recent result');
    expect(summarize).not.toHaveBeenCalled();
    expect(save.mock.calls[0][0].archive).toContain(old);
    expect(m.lastStats?.semantic).toBe(false);
  });
});
