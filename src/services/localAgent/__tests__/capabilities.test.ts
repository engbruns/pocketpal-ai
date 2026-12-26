import {normalizeCapabilities,operationEnabled,toolEnabled} from '../capabilities';
import {ExecutionPolicy} from '../../agent/ExecutionPolicy';
import type {AgentToolCall,AgentToolOutcome} from '../../../utils/types';
it('defaults to all capabilities, independently disables individual operations',()=>{
 const all=normalizeCapabilities(undefined);expect(Object.values(all).every(Boolean)).toBe(true);
 const c=normalizeCapabilities({usb:false,python:false,network:false});
 expect(toolEnabled('local_esp',c)).toBe(false);
 expect(operationEnabled('local_android',{action:'usb'},c)).toBe(false);
 expect(operationEnabled('local_android',{action:'apps'},c)).toBe(true);
 expect(operationEnabled('local_termux',{action:'direct_python'},c)).toBe(false);
 expect(operationEnabled('local_termux',{action:'direct_bash'},c)).toBe(true);
 expect(toolEnabled('web_search',c)).toBe(false);
});
it('declining firmware method does not disable unrelated ESP observation; explicit stop ends this task only',()=>{
 const c=(action:string):AgentToolCall=>({id:'c',type:'function',function:{name:'local_esp',arguments:JSON.stringify({action})}});
 const p=new ExecutionPolicy();
 const denied:AgentToolOutcome={callId:'c',toolName:'local_esp',result:{type:'error',summary:'denied',errorMessage:'denied',errorCode:'method_declined'},responseContent:'denied'};
 p.observe(c('install_runtime'),denied);expect(p.before(c('install_runtime'))).toBeDefined();expect(p.before(c('status'))).toBeUndefined();
 expect(new ExecutionPolicy().before(c('probe'))).toBeUndefined();
});
