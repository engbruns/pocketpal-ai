export const CAPABILITIES={
 files:'Рабочие файлы / SAF',termux:'Команды Termux',python:'Python в Termux',apps:'Приложения Android / AutoPie / экран',usb:'USB и последовательный интерфейс',esp:'Программирование ESP32',network:'Интернет и сетевые инструменты',delegate:'Делегирование / консультации моделей',external:'Внешние инструменты / MCP',
} as const;
export type Capability=keyof typeof CAPABILITIES;
export type Capabilities=Record<Capability,boolean>;
export function normalizeCapabilities(value:unknown):Capabilities{
 const input=value&&typeof value==='object'?value as Record<string,unknown>:{};
 return Object.fromEntries(Object.keys(CAPABILITIES).map(k=>[k,input[k]!==false])) as Capabilities;
}
export function toolEnabled(name:string,c:Capabilities):boolean{
 switch(name){
 case 'local_workspace':case 'local_shared_workspace':case 'local_terminal':return c.files;
 case 'local_termux':return c.termux||c.python||c.external;
 case 'local_android':return c.apps||c.usb||c.external;
 case 'local_screen':case 'local_autopie':return c.apps;
 case 'local_esp':return c.usb&&c.esp;
 case 'web_search':case 'read_url':return c.network;
 case 'local_delegate':case 'local_consult':return c.delegate;
 case 'local_mcp':return c.external&&c.network;
 default:return true;
 }
}
// Combined adapters must also check individual operations before dispatch.
export function operationEnabled(name:string,args:Record<string,unknown>,c:Capabilities):boolean{
 if(!toolEnabled(name,c))return false;
 if(name==='local_device'&&args.action==='settings')return c.apps;
 if(name==='local_termux'){
  if(args.action==='direct_python'||args.action==='run_python')return c.python;
  if(args.action==='direct_probe'||args.action==='direct_status'||args.action==='status')return c.external||c.termux||c.python;
  return c.termux;
 }
 if(name==='local_android'){
  if(['usb','usb_details','usb_permission'].includes(String(args.action)))return c.usb;
  if(args.action==='apps')return c.apps||c.external;
  return c.apps;
 }
 if(name==='local_esp'&&args.action==='prepare_runtime')return c.network;
 return true;
}
