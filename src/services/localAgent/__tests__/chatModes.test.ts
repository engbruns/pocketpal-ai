import {allowedTools,defaults,clampTurns} from '../chatModes';
describe('chat mode policy',()=>{
 it('starts an ordinary chat without device or web tools',()=>expect(allowedTools(null,defaults(null),true)).toEqual([]));
 it('exposes local tools only when explicitly enabled and local',()=>{
   expect(allowedTools(null,{agent:true,web:false},true)).toHaveLength(8);
   expect(allowedTools(null,{agent:true,web:false},false)).toEqual([]);
 });
 it('allows independent web and agent modes',()=>{
   expect(allowedTools(null,{agent:false,web:true},true)).toEqual(['web_search','read_url']);
   expect(allowedTools(null,{agent:true,web:true},true)).toHaveLength(10);
 });
 it('bounds iteration count',()=>{expect(clampTurns(100)).toBe(20);expect(clampTurns(0)).toBe(3);expect(clampTurns(NaN)).toBe(8);});
});
