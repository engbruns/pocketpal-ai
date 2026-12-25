import NativeLocalTerminal from '../../specs/NativeLocalTerminal';
import type {TalentEngine,TalentExecuteContext,TalentResult,ToolDefinition} from '../talents/types';
import {wrapUntrustedTool} from '../talents/untrustedContent';
import {confirm} from './tools';
import {ESP_ACTIONS,espRequest} from './espRequest';

const error=(message:string,errorCode?:'user_declined'|'method_declined'|'external_unknown'):TalentResult=>({type:'error',summary:message,errorMessage:message,...(errorCode?{errorCode}:{})});
export class EspEngine implements TalentEngine {
  readonly name='local_esp';
  toToolDefinition():ToolDefinition{
    return {type:'function',function:{name:this.name,description:'Native USB ESP32-C3 SuperMini demonstration. status lists supported USB candidates and cached official runtime. Use exact observed device_id. prepare_runtime downloads pinned MicroPython for C3, returns SHA-256; install_runtime writes it at offset 0 (overwrites firmware, spare board only, manual BOOT+RESET first, then manual RESET; needs prepared sha256). rom_info identifies chip/flash/security in ROM mode without flashing. For a board running MicroPython, probe interrupts existing code and checks REPL identity; deploy stages, syntax-checks and byte-verifies persistent main.py (backs up previous main.py), but does not start it. run interrupts then requests soft reboot and captures initial serial output; monitor captures serial output. Use deploy with actual MicroPython source (not Arduino C++). Confirm exact board/pin before hardware actions, use explicit user-approved operations. USB permission belongs to PocketPal; no Termux or root. A verified file/flash is not physical behavior. Do not retry unknown writes. If ROM or REPL unavailable, tell user how to switch mode, do not claim success.',parameters:{type:'object',properties:{action:{type:'string',enum:[...ESP_ACTIONS]},device_id:{type:'integer',minimum:0},source:{type:'string',maxLength:6000},sha256:{type:'string',maxLength:64}},required:['action'],additionalProperties:false}}};
  }
  async execute(value:Record<string,unknown>,ctx?:TalentExecuteContext):Promise<TalentResult>{
    let a;try{a=espRequest(value);}catch(e){return error(String(e));}
    const native=NativeLocalTerminal;
    if(!native?.espOp||!ctx?.signal)return error('Install the full ESP-enabled Android APK and run an agent task.');
    const signal=ctx.signal;
    if(signal.aborted)return error('Cancelled');
    const changed=a.action==='install_runtime'||a.action==='deploy'||a.action==='run';
    let dispatched=false;
    const stop=()=>{void native.cancelEsp().catch(()=>{});};
    try{
      if(a.action!=='status'){
        const detail=a.action==='install_runtime'
          ? 'ВНИМАНИЕ: запись официального MicroPython заменит существующую прошивку. Только запасная ESP32-C3 с >=4 МиБ flash, rev3+. Перед подтверждением войдите в ROM: удерживайте BOOT, нажмите RESET, отпустите BOOT. После записи потребуется RESET.\nUSB ID: '+a.device_id+'\nSHA-256: '+a.sha256
          : a.action==='deploy'?'Записать main.py на ESP32-C3? Текущая программа будет остановлена; прежний main.py сохранится в резервную копию.\nUSB ID: '+a.device_id+'\n\n'+a.source
          : a.action==='run'?'Остановить текущую программу и перезапустить MicroPython для запуска main.py? USB ID: '+a.device_id
          : a.action==='prepare_runtime'?'Скачать официальный фиксированный MicroPython v1.29.0 для ESP32-C3? На плату ничего не записывается.'
          : 'Операция '+a.action+'; USB ID: '+a.device_id+'. probe может остановить текущий код; rom_info требует режим BOOT.';
        await confirm('ESP32-C3',detail,signal);
      }
      if(signal.aborted)return error('Cancelled');
      if(a.device_id!==undefined){
        const d=JSON.parse(await native.usbDetail(a.device_id));
        if(d.vid!==0x303a||d.pid!==0x1001)return error('Unsupported USB profile; only native ESP Serial/JTAG 303a:1001 in this alpha');
        if(!d.permission){
          const p=JSON.parse(await native.requestUsbPermission(a.device_id));
          if(p.status==='denied')return error('Android USB permission declined','user_declined');
          if(p.status!=='granted')return error('USB permission not confirmed; reconnect/check Android permission');
        }
      }
      if(signal.aborted)return error('Cancelled');
      signal.addEventListener('abort',stop,{once:true});
      dispatched=true;
      const result=JSON.parse(await native.espOp(a.action,a.device_id??-1,JSON.stringify(a)));
      if(signal.aborted)return error('Cancelled; inspect board before repeating',changed?'external_unknown':undefined);
      if((a.action==='deploy'||a.action==='install_runtime')&&result.status!=='verified')return error('No verified write receipt; inspect board','external_unknown');
      return {type:'text',summary:wrapUntrustedTool(JSON.stringify(result))};
    }catch(e){
      const code=(e as {code?:unknown})?.code;
      if(code==='user_declined'||code==='method_declined')return error(String(e),code);
      return error(e instanceof Error?e.message:String(e),dispatched&&changed?'external_unknown':undefined);
    }finally{signal.removeEventListener('abort',stop);}
  }
}
