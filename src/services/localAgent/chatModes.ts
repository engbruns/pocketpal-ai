import type {Pal} from '../../types/pal';
export type Modes = {agent:boolean; web:boolean};
export const LOCAL_NAMES = ['local_workspace','local_device','local_terminal','local_termux','local_shared_workspace','local_android','local_autopie','local_screen'];
export const WEB_NAMES = ['web_search','read_url'];
export function defaults(pal?: Pal|null): Modes {
  return {agent:pal?.parameters?.localAgentMode==='agent',
    web:pal?.parameters?.localAgentMode==='web'||!!pal?.pact?.talents?.some(t=>WEB_NAMES.includes(t.name))};
}
export function allowedTools(pal:Pal|null|undefined,modes:Modes,local:boolean): string[] {
  const ordinary=(pal?.pact?.talents??[]).map(t=>t.name).filter(n=>!LOCAL_NAMES.includes(n)&&!WEB_NAMES.includes(n));
  return [...new Set([...ordinary,...(modes.agent&&local?LOCAL_NAMES:[]),...(modes.web?WEB_NAMES:[])])];
}
export const RUNTIME_VERSION='0.5.0-alpha.dev1';
export const clampTurns=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)?Math.max(3,Math.min(20,Math.round(n))):8;
