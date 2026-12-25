import {DelegateEngine} from '../DelegateEngine';
import type {CompletionEngine,CompletionResult} from '../../../utils/completionTypes';
import type {TalentEngine,TalentResult} from '../../talents/types';

function setup(outcome:TalentResult){
 const execute=jest.fn(async()=>outcome);
 const tool:TalentEngine={name:'local_esp',toToolDefinition:()=>({type:'function',function:{name:'local_esp',description:'device',parameters:{type:'object',properties:{action:{type:'string'}},required:['action'],additionalProperties:false}}}),execute};
 const result:CompletionResult={text:'',content:'',tool_calls:[{id:'call-1',type:'function',function:{name:'local_esp',arguments:'{"action":"status"}'}}]};
 const completion=jest.fn().mockResolvedValueOnce(result).mockResolvedValue({text:'observed',content:'observed'});
 const engine:CompletionEngine={completion,stopCompletion:jest.fn(async()=>{})};
 const release=jest.fn(async()=>{});
 const open=jest.fn(async()=>({engine,release}));
 const d=new DelegateEngine('test GGUF',open,['local_esp','local_delegate','web_search'],n=>n==='local_esp'?tool:undefined);
 return {d,open,execute,release,completion};
}
it('delegates an actual tool call and returns observed receipts, releasing worker',async()=>{
 const x=setup({type:'text',summary:'USB device observed'});
 const result=await x.d.execute({task:'Find board',tools:['local_esp']},{signal:new AbortController().signal});
 expect(x.open).toHaveBeenCalledTimes(1);expect(x.execute).toHaveBeenCalledTimes(1);expect(x.release).toHaveBeenCalledTimes(1);
 expect(result.type).toBe('text');expect(result.summary).toContain('USB device observed');
 expect(x.completion).toHaveBeenCalledTimes(2);
});
it('rejects unauthorized tools without loading model and propagates refusal',async()=>{
 const x=setup({type:'error',summary:'Declined',errorMessage:'Declined',errorCode:'user_declined'});
 const ctx={signal:new AbortController().signal};
 expect((await x.d.execute({task:'test',tools:['web_search']},ctx)).type).toBe('error');
 expect(x.open).not.toHaveBeenCalled();
 const result=await x.d.execute({task:'Find board',tools:['local_esp']},ctx);
 expect(result).toMatchObject({type:'error',errorCode:'user_declined'});
 expect(x.release).toHaveBeenCalledTimes(1);
});
