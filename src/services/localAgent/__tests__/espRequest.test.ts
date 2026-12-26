import {espRequest,blinkSource} from '../espRequest';
import {inspectionCall} from '../../agent/MutationGuard';
it('requires actual USB ID, staged digest and source for corresponding operations',()=>{
 expect(espRequest({action:'status'})).toEqual({action:'status'});
 expect(espRequest({action:'deploy',device_id:3,source:'print(1)'}).source).toBe('print(1)');
 for(const args of [{action:'deploy',device_id:3},{action:'install_runtime',device_id:3,sha256:'bad'},{action:'rom_info',device_id:-1},{action:'status',source:'print(1)'},{action:'install_runtime',device_id:3,sha256:'a'.repeat(64),offset:4096}])expect(()=>espRequest(args)).toThrow();
 expect(espRequest({action:'install_runtime',device_id:3,sha256:'a'.repeat(64)}).sha256).toBe('a'.repeat(64));
});
it('does not allow ESP effects or delegated effects during inspection lock',()=>{
 const call=(name:string,action:string)=>({id:'c',type:'function',function:{name,arguments:JSON.stringify({action})}} as const);
 expect(inspectionCall(call('local_esp','status'))).toBe(true);
 for(const a of ['probe','deploy','run','install_runtime','monitor','rom_info','prepare_runtime'])expect(inspectionCall(call('local_esp',a))).toBe(false);
 expect(inspectionCall(call('local_delegate','run'))).toBe(false);
});

it('normalizes redundant staging arguments and allows safe unique-board discovery',()=>{
 expect(espRequest({action:'prepare_runtime',device_id:1002,sha256:'irrelevant'})).toEqual({action:'prepare_runtime'});
 expect(espRequest({action:'probe'})).toEqual({action:'probe'});
 const a=espRequest({action:'blink'});expect(blinkSource(a)).toContain('Pin(8');expect(blinkSource(a)).toContain('PP_BLINK_OK');
 expect(()=>espRequest({action:'blink',gpio:18})).toThrow();
 expect(()=>espRequest({action:'program'})).toThrow();
 expect(espRequest({action:'program',source:'print(1)'}).source).toBe('print(1)');
});
