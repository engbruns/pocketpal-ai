import {RoleSession} from '../../agent/RoleSession';
import type {CompletionEngine} from '../../../utils/completionTypes';
const answer=()=>({text:'Plan',content:'Plan',tokens_predicted:12});
describe('bounded advisory subroles',()=>{
  it('uses the parent budget, no tools, no recursive agent',async()=>{
    const completion=jest.fn(async()=>answer());
    const engine:CompletionEngine={completion,stopCompletion:jest.fn(async()=>{})};
    const authorize=jest.fn(async()=>{});
    const r=new RoleSession({name:'local',remote:false,getEngine:async()=>engine},{tools:[{type:'function',function:{name:'forbidden',description:'x',parameters:{}}}] as any},authorize);
    r.setRemaining(1);
    expect((await r.execute({role:'planner',task:'test'})).type).toBe('text');
    expect((await r.execute({role:'reviewer',task:'test'})).type).toBe('error');
    expect(r.used).toBe(1);expect(authorize).not.toHaveBeenCalled();
    expect(completion).toHaveBeenCalledWith(expect.objectContaining({tools:undefined,n_predict:256}));
  });
  it('never sends remote data without explicit consent and preserves refusal',async()=>{
    const getEngine=jest.fn(async()=>({completion:jest.fn(async()=>answer()),stopCompletion:jest.fn(async()=>{})}));
    const r=new RoleSession({name:'cloud',remote:true,getEngine},{},async()=>{throw Object.assign(Error('no'),{code:'user_declined'});});
    r.setRemaining(2);
    expect(await r.execute({role:'reviewer',task:'private'})).toMatchObject({type:'error',errorCode:'user_declined'});
    expect(getEngine).not.toHaveBeenCalled();expect(r.used).toBe(0);
  });
  it('does not fallback after provider failure',async()=>{
    const getEngine=jest.fn(async()=>{throw Error('offline');});
    const r=new RoleSession({name:'cloud',remote:true,getEngine},{},async()=>{});
    r.setRemaining(2);
    expect((await r.execute({role:'planner',task:'test'})).type).toBe('error');
    expect(getEngine).toHaveBeenCalledTimes(1);expect(r.used).toBe(1);
  });
});
