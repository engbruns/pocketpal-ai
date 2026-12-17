import {PlanUsageStore} from '../../../api/chatGptPlanUsage';
it('sums all completed response steps, without double-counting token details',()=>{
  const s=new PlanUsageStore();
  s.record({input_tokens:100,output_tokens:20,input_tokens_details:{cached_tokens:30},output_tokens_details:{reasoning_tokens:5}});
  s.record({input_tokens:200,output_tokens:40});
  s.record({input_tokens:10});
  s.record(undefined);
  expect([s.responses,s.input,s.output,s.withoutUsage]).toEqual([4,310,60,2]);
});
