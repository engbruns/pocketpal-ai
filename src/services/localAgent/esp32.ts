import NativeLocalTerminal from '../../specs/NativeLocalTerminal';
import type {TalentEngine,TalentExecuteContext,TalentResult,ToolDefinition} from '../talents/types';
import {wrapUntrusted} from '../talents/untrustedContent';
import {confirm,externalWait} from './tools';
import {compilePlan,parseArtifacts,handoffPayload,PROBE_SCRIPT,type FirmwareArtifact} from '../agent/Esp32Plan';

/** Run-local ESP32 orchestration. No inferred board, built-in compiler or
 * generic serial/flash driver. An external recipe owns actual programming. */
export class Esp32Session implements TalentEngine {
  readonly name='local_esp32';
  private builds=new Map<string,{id:string;fqbn:string;directory:string;artifacts:FirmwareArtifact[]}>();
  toToolDefinition():ToolDefinition{
    return {type:'function',function:{name:this.name,description:'Probe installed Termux ESP32 tools; compile an existing Arduino project using explicit ESP32 FQBN; list verified build artifact hashes; hand off an exact artifact and connected device to an existing user-approved AutoPie programmer recipe. No generic USB driver or inferred flash offsets. Every external action is confirmed.',parameters:{type:'object',properties:{action:{type:'string',enum:['probe','compile','builds','flash_recipe']},root:{type:'string',enum:['termux_home','shared_documents']},project:{type:'string'},fqbn:{type:'string'},build_id:{type:'string'},artifact:{type:'string'},device_id:{type:'integer'},recipe_id:{type:'string'}},required:['action'],additionalProperties:false}}};
  }
  async execute(args:Record<string,unknown>,ctx?:TalentExecuteContext):Promise<TalentResult>{
    const ok=(data:unknown):TalentResult=>({type:'text',summary:wrapUntrusted(JSON.stringify(data))});
    const error=(message:string,code?:'user_declined'|'method_declined'|'external_unknown'):TalentResult=>({type:'error',summary:message,errorMessage:message,...(code?{errorCode:code}:{})});
    if(!NativeLocalTerminal)return error('Native executor unavailable');
    if(args.action==='builds')return ok([...this.builds.values()]);
    let dispatched=false;
    try{
      if(ctx?.signal.aborted)return error('Cancelled');
      if(args.action==='probe'||args.action==='compile'){
        const id=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
        const plan=args.action==='compile'?compilePlan(args.root,args.project,args.fqbn,id):undefined;
        const script=plan?.script??PROBE_SCRIPT;
        await confirm(plan?'Собрать прошивку ESP32 через Termux?':'Проверить установленные инструменты ESP32?',script+'\nВыполняется с разрешениями Termux. Установка пакетов автоматически не выполняется.',ctx?.signal,ctx?.approval,'external.command');
        if(ctx?.signal.aborted)return error('Cancelled');
        dispatched=true;
        const result=JSON.parse(await externalWait(NativeLocalTerminal.runTermuxJob('bash',script,plan?600:45),ctx?.signal));
        if(result.status==='unknown')return error('Termux job outcome unknown; inspect before retrying','external_unknown');
        if(result.status!=='ok'||result.exit_code!==0)return {type:'error',summary:wrapUntrusted(JSON.stringify(result)),errorMessage:'Compiler/probe failed; see actual executor output'};
        if(!plan)return ok(result);
        if(result.truncated===true)return error('Build returned but artifact receipt was truncated; inspect output directory','external_unknown');
        const receipt=parseArtifacts(String(result.stdout??''),plan.id);
        const build={id:plan.id,fqbn:plan.fqbn,...receipt};
        this.builds.set(plan.id,build);
        return ok({...build,compiler_exit:0,artifact_hashes_observed:true,flashed:false});
      }
      if(args.action==='flash_recipe'){
        const build=typeof args.build_id==='string'?this.builds.get(args.build_id):undefined;
        if(!build||typeof args.artifact!=='string'||typeof args.device_id!=='number'||!Number.isSafeInteger(args.device_id)||
          typeof args.recipe_id!=='string'||!args.recipe_id.trim()||args.recipe_id.length>200)return error('Choose verified build artifact, connected USB device and configured programmer recipe');
        const device=JSON.parse(await NativeLocalTerminal.usbDetail(args.device_id));
        const payload=handoffPayload(build,args.artifact,{device_id:device.device_id,vid:device.vid,pid:device.pid});
        const data=JSON.stringify(payload);
        await confirm('Передать прошивку внешнему программатору?',args.recipe_id+'\n'+data+'\nПроверьте плату, тип загрузчика, схему адресов и содержимое прошивки. AutoPie покажет собственный диалог. Подтверждение этой операции не гарантирует, что рецепт умеет прошивать.',ctx?.signal,ctx?.approval,'external.recipe');
        if(ctx?.signal.aborted)return error('Cancelled');
        const current=JSON.parse(await NativeLocalTerminal.usbDetail(args.device_id));
        if(current.vid!==device.vid||current.pid!==device.pid||current.device_id!==device.device_id)return error('USB target changed; reselect device');
        if(ctx?.signal.aborted)return error('Cancelled');
        dispatched=true;
        const result=JSON.parse(await externalWait(NativeLocalTerminal.runAutoPie(args.recipe_id,data),ctx?.signal));
        if(result.status!=='ok')return {type:'error',summary:wrapUntrusted(JSON.stringify(result)),errorMessage:'External programmer outcome not verified; inspect before retrying',errorCode:'external_unknown'};
        return ok({handoff:payload,recipe_reported_status:'ok',receipt:result,flash_verified:false,note:'External recipe reports completion; independent firmware readback/serial verification is still required.'});
      }
      return error('Unsupported ESP32 action');
    }catch(e){
      const code=(e as {code?:unknown})?.code;
      if(code==='user_declined'||code==='method_declined')return error('External operation declined',code);
      return error(dispatched?'External ESP32 operation outcome unknown; inspect before retrying':e instanceof Error?e.message:'ESP32 operation failed',dispatched?'external_unknown':undefined);
    }
  }
}
