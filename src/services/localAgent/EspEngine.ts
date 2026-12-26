import NativeLocalTerminal from '../../specs/NativeLocalTerminal';
import type {TalentEngine,TalentExecuteContext,TalentResult,ToolDefinition} from '../talents/types';
import {wrapUntrustedTool} from '../talents/untrustedContent';
import {confirm} from './tools';
import {ESP_ACTIONS,espRequest,blinkSource} from './espRequest';

const error=(message:string,errorCode?:'user_declined'|'method_declined'|'external_unknown'):TalentResult=>({type:'error',summary:message,errorMessage:message,...(errorCode?{errorCode}:{})});
export class EspEngine implements TalentEngine {
  readonly name='local_esp';
  toToolDefinition():ToolDefinition{
    return {type:'function',function:{name:this.name,description:'ESP32-C3 native USB. Prefer one action blink (gpio optional default 8, period_ms default 1000, active_low default true; user confirms exact pin) or program (source: MicroPython code), which automatically selects a unique board, checks REPL, deploys main.py, verifies bytes, restarts and reads output. Omit device_id for auto-selection. status shows USB and cached firmware, NOT installed firmware. probe checks actual REPL. If program returns needs_runtime_check, do not claim firmware missing: ask for BOOT/RESET or inspect USB, then prepare_runtime (no args) and install_runtime only with approved SHA-256 and explicit firmware replacement consent. rom_info identifies chip/flash/security in ROM. deploy only writes, run restarts, monitor reads console. No Arduino C++ or arbitrary firmware/offset. Do not retry unknown writes. No Termux or root needed.',parameters:{type:'object',properties:{action:{type:'string',enum:[...ESP_ACTIONS]},device_id:{type:'integer',minimum:0},source:{type:'string',maxLength:6000},sha256:{type:'string',maxLength:64},gpio:{type:'integer',minimum:0,maximum:21},period_ms:{type:'integer',minimum:100,maximum:60000},active_low:{type:'boolean'}},required:['action'],additionalProperties:false}}};
  }
  async execute(value:Record<string,unknown>,ctx?:TalentExecuteContext):Promise<TalentResult>{
    let a;try{a=espRequest(value);}catch(e){return error(String(e));}
    const native=NativeLocalTerminal;
    if(!native?.espOp||!ctx?.signal)return error('Install the full ESP-enabled Android APK and run an agent task.');
    const signal=ctx.signal;
    if(signal.aborted)return error('Cancelled');
    const changed=['install_runtime','deploy','run','program','blink'].includes(a.action);
    let dispatched=false;
    const stop=()=>{void native.cancelEsp().catch(()=>{});};
    try{
      if(a.action!=='status'&&a.action!=='prepare_runtime'&&a.device_id===undefined){
        const status=JSON.parse(await native.espOp('status',-1,'{}'));
        if(!Array.isArray(status.devices)||status.devices.length!==1)return error('Connect exactly one ESP32-C3 via USB data cable or select device_id from status. Found '+(status.devices?.length??0));
        a={...a,device_id:status.devices[0].device_id};
      }
      if(a.action==='blink')a={...a,source:blinkSource(a)};
      if(a.action!=='status'){
        const detail=a.action==='install_runtime'
          ? 'ВНИМАНИЕ: запись официального MicroPython заменит существующую прошивку. Только запасная ESP32-C3 с >=4 МиБ flash, rev3+. Перед подтверждением войдите в ROM: удерживайте BOOT, нажмите RESET, отпустите BOOT. После записи потребуется RESET.\nUSB ID: '+a.device_id+'\nSHA-256: '+a.sha256
          : a.action==='blink'?'Подтвердите запасную ESP32-C3 и светодиод на GPIO '+(a.gpio??8)+' (активный '+(a.active_low===false?'HIGH':'LOW')+'). Период '+(a.period_ms??1000)+' мс. Записать main.py и запустить?\nUSB ID: '+a.device_id+'\n\n'+a.source
          : a.action==='program'||a.action==='deploy'?'Записать main.py на ESP32-C3? Текущая программа будет остановлена; прежний main.py сохранится в резервную копию. program также перезапустит плату.\nUSB ID: '+a.device_id+'\n\n'+a.source
          : a.action==='run'?'Остановить текущую программу и перезапустить MicroPython для запуска main.py? USB ID: '+a.device_id
          : a.action==='prepare_runtime'?'Скачать официальный фиксированный MicroPython v1.29.0 для ESP32-C3? На плату ничего не записывается.'
          : 'Операция '+a.action+'; USB ID: '+a.device_id+'. probe может остановить текущий код; rom_info требует режим BOOT.';
        await confirm('ESP32-C3',detail,signal,ctx.approval,a.action==='prepare_runtime'?'esp.download':undefined);
      }
      if(signal.aborted)return error('Cancelled');
      if(a.device_id!==undefined){
        const d=JSON.parse(await native.usbDetail(a.device_id));
        if(d.vid!==0x303a||d.pid!==0x1001)return error('Unsupported USB profile; only native ESP Serial/JTAG 303a:1001 in this alpha');
        if(!d.permission){
          const p=JSON.parse(await native.requestUsbPermission(a.device_id));
          if(p.status==='denied')return error('Android USB permission declined','method_declined');
          if(p.status!=='granted')return error('USB permission not confirmed; reconnect/check Android permission');
        }
      }
      if(signal.aborted)return error('Cancelled');
      signal.addEventListener('abort',stop,{once:true});
      dispatched=true;
      const result=JSON.parse(await native.espOp(a.action==='blink'?'program':a.action,a.device_id??-1,JSON.stringify(a)));
      if(signal.aborted)return error('Cancelled; inspect board before repeating',changed?'external_unknown':undefined);
      if(result.status==='needs_runtime_check')return {type:'error',summary:wrapUntrustedTool(JSON.stringify(result)),errorMessage:'USB REPL not verified; no firmware or main.py was written. Inspect/reset board; do not infer missing MicroPython.'};
      if((a.action==='deploy'||a.action==='install_runtime'||a.action==='program'||a.action==='blink')&&result.status!=='verified')return error('No verified write receipt; inspect board','external_unknown');
      return {type:'text',summary:wrapUntrustedTool(JSON.stringify(result))};
    }catch(e){
      const code=(e as {code?:unknown})?.code;
      if(code==='user_declined'||code==='method_declined')return error(String(e),code);
      return error(e instanceof Error?e.message:String(e),dispatched&&changed?'external_unknown':undefined);
    }finally{signal.removeEventListener('abort',stop);}
  }
}
