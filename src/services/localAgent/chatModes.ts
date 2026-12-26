import type {Pal} from '../../types/pal';
import {normalizeCapabilities,toolEnabled,type Capabilities} from './capabilities';
export type Modes={agent:boolean;web:boolean};
export const LOCAL_NAMES=['local_workspace','local_device','local_terminal','local_termux','local_shared_workspace','local_android','local_autopie','local_screen','local_esp'];
export const WEB_NAMES=['web_search','read_url'];
export function defaults(_pal?:Pal|null):Modes{return {agent:true,web:true};}
export const CLOUD_DEVICE_NAMES=[...LOCAL_NAMES];
export function allowedTools(pal:Pal|null|undefined,modes:Modes,local:boolean,cloudDeviceEnabled=false,capabilities:Capabilities=normalizeCapabilities(undefined)):string[]{
 const ordinary=(pal?.pact?.talents??[]).map(t=>t.name).filter(n=>!LOCAL_NAMES.includes(n)&&!WEB_NAMES.includes(n));
 const names=!local&&modes.agent&&cloudDeviceEnabled?[...CLOUD_DEVICE_NAMES,...(modes.web?WEB_NAMES:[])]:[...ordinary,...(modes.agent&&local?LOCAL_NAMES:[]),...(modes.web?WEB_NAMES:[])];
 return [...new Set(names)].filter(n=>toolEnabled(n,capabilities));
}
export const RUNTIME_VERSION='0.6.1-alpha';
export const clampTurns=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)?Math.max(3,Math.min(20,Math.round(n))):8;
