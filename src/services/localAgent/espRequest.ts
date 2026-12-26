export const ESP_ACTIONS=['status','prepare_runtime','rom_info','install_runtime','probe','deploy','run','monitor','program','blink'] as const;
export type EspAction=typeof ESP_ACTIONS[number];
export type EspRequest={action:EspAction;device_id?:number;source?:string;sha256?:string;gpio?:number;period_ms?:number;active_low?:boolean};
const validId=(x:unknown)=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<=2147483647;
export function espRequest(value:Record<string,unknown>):EspRequest{
 const action=value.action as EspAction;
 if(!ESP_ACTIONS.includes(action))throw Error('Unknown ESP action: use status, probe, program, blink, prepare_runtime or install_runtime');
 const needsDevice=action!=='status'&&action!=='prepare_runtime';
 const source=action==='deploy'||action==='program';
 const allowed=['action',...(needsDevice?['device_id']:[]),...(source?['source']:[]),...(action==='install_runtime'?['sha256']:[]),...(action==='blink'?['gpio','period_ms','active_low']:[])];
 if(action==='prepare_runtime')allowed.push('device_id','sha256');
 if(Object.keys(value).some(k=>!allowed.includes(k)))throw Error('Wrong arguments for ESP '+action+'; permitted keys: '+allowed.join(', '));
 if(needsDevice&&value.device_id!==undefined&&!validId(value.device_id))throw Error('Invalid USB device_id; omit it for automatic selection of one connected candidate');
 if(source&&(typeof value.source!=='string'||!value.source.trim()||value.source.length>6000||value.source.includes('\0')))throw Error('Expected source: non-empty MicroPython program up to 6000 UTF-8 bytes');
 if(action==='install_runtime'&&(typeof value.sha256!=='string'||!/^[a-f0-9]{64}$/.test(value.sha256)))throw Error('Use staged firmware SHA-256 from prepare_runtime (not USB ID, not installed version)');
 if(action==='blink'){
  if(value.gpio!==undefined&&(typeof value.gpio!=='number'||!Number.isInteger(value.gpio)||value.gpio<0||value.gpio>21||[11,12,13,14,15,16,17,18,19].includes(value.gpio)))throw Error('Choose a known safe GPIO on this C3 (never USB/flash pins)');
  if(value.period_ms!==undefined&&(typeof value.period_ms!=='number'||!Number.isInteger(value.period_ms)||value.period_ms<100||value.period_ms>60000))throw Error('period_ms: integer 100–60000');
  if(value.active_low!==undefined&&typeof value.active_low!=='boolean')throw Error('active_low must be boolean');
 }
 if(action==='prepare_runtime')return {action};
 return value as EspRequest;
}
export function blinkSource(a:EspRequest):string{
 const gpio=a.gpio??8, period=a.period_ms??1000, on=a.active_low===false?1:0, off=1-on;
 return 'from machine import Pin\nfrom time import sleep_ms\nled = Pin('+gpio+', Pin.OUT, value='+off+')\nwhile True:\n    led.value('+on+')\n    print("PP_BLINK_OK GPIO'+gpio+'")\n    sleep_ms('+Math.floor(period/2)+')\n    led.value('+off+')\n    sleep_ms('+Math.ceil(period/2)+')\n';
}
