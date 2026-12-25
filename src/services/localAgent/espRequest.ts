export const ESP_ACTIONS=['status','prepare_runtime','rom_info','install_runtime','probe','deploy','run','monitor'] as const;
export type EspAction=typeof ESP_ACTIONS[number];
export type EspRequest={action:EspAction;device_id?:number;source?:string;sha256?:string};
export function espRequest(value:Record<string,unknown>):EspRequest{
  const action=value.action as EspAction;
  if(!ESP_ACTIONS.includes(action))throw Error('Unknown ESP action');
  const needsDevice=action!=='status'&&action!=='prepare_runtime';
  const required=['action',...(needsDevice?['device_id']:[]),...(action==='deploy'?['source']:[]),...(action==='install_runtime'?['sha256']:[])];
  if(Object.keys(value).some(k=>!required.includes(k))||required.some(k=>!Object.prototype.hasOwnProperty.call(value,k)))throw Error('Wrong arguments for ESP '+action);
  if(needsDevice&&(typeof value.device_id!=='number'||!Number.isSafeInteger(value.device_id)||value.device_id<0||value.device_id>2147483647))throw Error('Use observed Android USB device_id');
  if(action==='deploy'&&(typeof value.source!=='string'||!value.source.trim()||value.source.length>6000||value.source.includes('\0')))throw Error('Expected non-empty MicroPython source, up to 6000 UTF-8 bytes');
  if(action==='install_runtime'&&(typeof value.sha256!=='string'||!/^[a-f0-9]{64}$/.test(value.sha256)))throw Error('Use staged firmware SHA-256 from prepare_runtime');
  return value as EspRequest;
}
