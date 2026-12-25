import type {Pal} from '../../types/pal';
export type Modes = {agent:boolean; web:boolean};
export const LOCAL_NAMES = ['local_workspace','local_device','local_terminal','local_termux','local_shared_workspace','local_android','local_autopie','local_screen','local_esp'];
export const WEB_NAMES = ['web_search','read_url'];
export function defaults(pal?: Pal|null): Modes {
  return {agent:pal?.parameters?.localAgentMode==='agent',
    web:pal?.parameters?.localAgentMode==='web'||!!pal?.pact?.talents?.some(t=>WEB_NAMES.includes(t.name))};
}
// First cloud/device POC: no screen control, AutoPie, arbitrary Pal talents or external MCP.
export const CLOUD_DEVICE_NAMES=['local_workspace','local_shared_workspace','local_device','local_terminal','local_termux','local_android','local_esp'];
export function allowedTools(pal:Pal|null|undefined,modes:Modes,local:boolean,cloudDeviceEnabled=false): string[] {
  if(!local&&modes.agent&&cloudDeviceEnabled)return [...CLOUD_DEVICE_NAMES,...(modes.web?WEB_NAMES:[])];
  const ordinary=(pal?.pact?.talents??[]).map(t=>t.name).filter(n=>!LOCAL_NAMES.includes(n)&&!WEB_NAMES.includes(n));
  return [...new Set([...ordinary,...(modes.agent&&local?LOCAL_NAMES:[]),...(modes.web?WEB_NAMES:[])])];
}
export const RUNTIME_VERSION='0.6.0-alpha';
export const clampTurns=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)?Math.max(3,Math.min(20,Math.round(n))):8;
