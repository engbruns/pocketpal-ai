import type {AgentToolCall} from '../../utils/types';

/** Narrow recognition of explicit inspection-only requests; not a general
 * natural-language permission classifier. The persistent refusal lock is
 * independent of language and applies even to ambiguous follow-ups. */
export function explicitReadOnly(text:string):boolean{
  let s=text.trim().toLowerCase();
  // Protect existing files without accidentally blocking new test artifacts.
  // Explicit read-only requests and persistent refusal locks remain independent.
  const newArtifacts=/(?:создай|создать|создание|запиши|записать)\s+(?:и\s+изменение\s+)?(?:нов[а-яё]+|тестов[а-яё]+|отдельн[а-яё]+)\s+(?:тестов[а-яё]+\s+)?(?:файл[а-яё]*|папк[а-яё]*|директори[а-яё]*)|(?:create|write)\s+(?:a\s+)?(?:new|test|separate)\s+(?:test\s+)?(?:file|folder|directory)/iu.test(s);
  if(newArtifacts){
    s=s.replace(/не\s+(?:изменяй|меняй|перезаписывай|удаляй)\s+(?:существующие|исходные)\s+(?:пользовательские\s+)?файлы/giu,'protected-existing-files');
    s=s.replace(/do not\s+(?:modify|change|overwrite|delete)\s+(?:any\s+)?(?:existing|original)\s+(?:user\s+)?files/giu,'protected-existing-files');
  }
  if(/(?:не\s+(?:изменяй|меняй|перезаписывай|записывай|удаляй|создавай)|только\s+(?:чтение|прочитай)|без\s+изменений|read.only|do not (?:modify|write|change|delete))/iu.test(s))return true;
  const startsRead=/^(?:пожалуйста[,\s]+)?(?:попробуй\s+|try to\s+)?(?:прочитай|прочитать|прочт[иь]|read\b|inspect\b|hash\b)/iu.test(s);
  const fileCheck=/^(?:пожалуйста[,\s]+)?(?:покажи|вычисли|проверь|show\b|verify\b)/iu.test(s)&&/(?:хеш|sha-?256|hash\b|checksum\b)/iu.test(s);
  if(/(?:esp32|micropython|repl|usb|termux|прошив|микроконтроллер)/iu.test(s))return false;
  if(!startsRead&&!fileCheck)return false;
  // Mixed requests are handled by ordinary approval unless explicitly read-only.
  return !/(?:создай|запиши|замени|перезапиши|измени|удали|переименуй|перемести|скопируй|установи|запусти|сохрани|create|write|replace|modify|delete|rename|move|copy|install|execute|save)/iu.test(s);
}
const readActions:Record<string,string[]>={
  local_workspace:['location','list','find','read','hash'],
  local_shared_workspace:['roots','location','list','stat','read','hash','batch_plan','batch_preview'],
  local_device:['battery','storage','info'],
  local_android:['apps','usb','usb_details'],
  local_screen:['status','snapshot','observe','return'],
  local_termux:['status','list','find','read','direct_status','direct_probe'],
  local_autopie:['status'],
  local_esp:['status'],
};
/** Fail closed for unknown tools and actions during inspection/refusal lock.
 * External code, recipes, MCP, UI changes and arbitrary commands cannot be
 * treated as read-only merely because the model calls them a check. */
export function inspectionCall(call:AgentToolCall):boolean{
  try{
    const name=call.function.name;
    const a=JSON.parse(call.function.arguments||'{}');
    if(name==='local_find_tools'||name==='local_evidence')return true;
    if(name==='web_search'||name==='read_url')return true; // existing web consent still applies
    if(name==='local_terminal'){
      const c=typeof a.command==='string'?a.command.trim():'';
      return /^(?:help|pwd|date|uname(?: -r)?|id|getprop ro\.(?:product\.model|build\.version\.release|product\.cpu\.abi)|ls(?: [^\r\n]+)?|cat [^\r\n]+|find [^\r\n]+)$/.test(c);
    }
    if(name==='local_screen'&&a.action==='request_scope')return a.mode==='read';
    return readActions[name]?.includes(a.action)===true;
  }catch{return false;}
}
