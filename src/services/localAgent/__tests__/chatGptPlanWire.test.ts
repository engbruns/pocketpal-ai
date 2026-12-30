import {planBody,planResult,planReasoningGroup} from '../../../api/chatGptPlanWire';
describe('ChatGPT plan Responses adapter',()=>{
  it('uses stateless streaming input and namespaced client tools, omitting chat-only params',()=>{
    const body=planBody('actual-slug',{messages:[{role:'system',content:'rules'},{role:'user',content:'test'}],temperature:0.2,n_predict:100,tools:[{type:'function',function:{name:'local_device',description:'device',parameters:{type:'object'}}}]} as any);
    expect(body).toMatchObject({model:'actual-slug',store:false,stream:true,input:[{role:'developer',content:'rules'},{role:'user',content:'test'}],tools:[{type:'namespace',name:'pocketpal',tools:[{name:'local_device',strict:false}]}]});
    expect(body).not.toHaveProperty('temperature');expect(body).not.toHaveProperty('max_output_tokens');
  });
  it('maps verified completed function calls and sends matching tool outputs in next turn',()=>{
    const r=planResult({status:'completed',output:[{type:'function_call',namespace:'pocketpal',name:'local_device',arguments:'{"action":"battery"}',call_id:'call_1'}]});
    expect(r.tool_calls?.[0].id).toBe('call_1');
    const body=planBody('m',{messages:[{role:'user',content:'test'},{role:'assistant',content:'',tool_calls:r.tool_calls},{role:'tool',tool_call_id:'call_1',content:'actual'}]} as any);
    expect(body.input).toContainEqual({type:'function_call_output',call_id:'call_1',output:'actual'});
    expect(body.input).toContainEqual({type:'function_call',call_id:'call_1',name:'local_device',namespace:'pocketpal',arguments:'{"action":"battery"}'});
  });
  it('rejects incomplete response, unknown namespace and orphan tool output',()=>{
    expect(()=>planResult({status:'incomplete',output:[]})).toThrow();
    expect(()=>planResult({status:'completed',output:[{type:'function_call',namespace:'foreign',call_id:'x',name:'local_device',arguments:'{}'}]})).toThrow();
    expect(()=>planBody('m',{messages:[{role:'tool',tool_call_id:'x',content:'orphan'}]} as any)).toThrow();
  });
  it('does not send tools for forced text-only completion',()=>{
    expect(planBody('m',{messages:[{role:'user',content:'test'}],tool_choice:'none',tools:[{type:'function',function:{name:'local_device'}}]} as any)).not.toHaveProperty('tools');
  });
});

it('retains encrypted reasoning only with exactly matching context and calls',()=>{
  const first=planBody('m',{messages:[{role:'user',content:'test'}]} as any);
  const response={status:'completed',output:[{type:'reasoning',id:'rs_1',summary:[],encrypted_content:'opaque'}, {type:'function_call',name:'local_device',arguments:'{}',call_id:'call_1'}]};
  const r=planResult(response);const group=planReasoningGroup(first.input,response,r)!;
  const messages=[{role:'user',content:'test'},{role:'assistant',content:'',tool_calls:r.tool_calls},{role:'tool',tool_call_id:'call_1',content:'observed'}];
  expect(planBody('m',{messages} as any,[group]).input[1]).toMatchObject({type:'reasoning',encrypted_content:'opaque'});
  expect(planBody('m',{messages:[{role:'user',content:'other'},...messages.slice(1)]} as any,[group]).input.some(x=>x.type==='reasoning')).toBe(false);
  expect(r).not.toHaveProperty('reasoning_content');
});

it('maps explicit prepared image inputs without treating bytes as ordinary text',()=>{
 const url='data:image/jpeg;base64,AQID';
 const messages=[{role:'user',content:[{type:'text',text:'Inspect this'},{type:'image_url',image_url:{url}}]}];
 expect(planBody('m',{messages} as any).input).toEqual([{role:'user',content:[{type:'input_text',text:'Inspect this'},{type:'input_image',image_url:url,detail:'auto'}]}]);
 for(const bad of ['file:///private.jpg','https://example.test/a.jpg','data:text/plain;base64,AQID']){
  expect(()=>planBody('m',{messages:[{role:'user',content:[{type:'image_url',image_url:{url:bad}}]}]} as any)).toThrow();
 }
 expect(()=>planBody('m',{messages:[{role:'assistant',content:[{type:'image_url',image_url:{url}}]}]} as any)).toThrow();
});

it('attaches only a current run-owned image to the matching screen observation, never arbitrary tool output',()=>{
 const image='data:image/jpeg;base64,AQID',receipt='native observation receipt';
 const messages=[{role:'user',content:'look'},{role:'assistant',content:'',tool_calls:[{id:'one',function:{name:'local_screen',arguments:'{"action":"observe"}'}},{id:'two',function:{name:'local_device',arguments:'{}'}}]},{role:'tool',tool_call_id:'one',content:receipt},{role:'tool',tool_call_id:'two',content:receipt}];
 const frames=new Map([[receipt,image]]);
 const output=planBody('m',{messages} as any,[],frames).input;
 expect(output.find(x=>x.call_id==='one'&&x.type==='function_call_output').output).toEqual([{type:'input_text',text:receipt},{type:'input_image',image_url:image,detail:'auto'}]);
 expect(output.find(x=>x.call_id==='two'&&x.type==='function_call_output').output).toBe(receipt);
 expect(planBody('m',{messages} as any).input.find(x=>x.call_id==='one'&&x.type==='function_call_output').output).toBe(receipt);
 frames.clear();
 expect(planBody('m',{messages} as any,[],frames).input.find(x=>x.call_id==='one'&&x.type==='function_call_output').output).toBe(receipt);
});
