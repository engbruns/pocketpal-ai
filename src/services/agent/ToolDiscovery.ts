import type {ApiCompletionParams} from '../../utils/completionTypes';
import type {TalentEngine, TalentResult, ToolDefinition} from '../talents/types';
import {wrapUntrusted} from '../talents/untrustedContent';

const tags:Record<string,string>={
  local_esp:'esp32 esp32-c3 supermini микроконтроллер прошивка прошить светодиод мигание мигать моргать blink led micropython python usb serial flash firmware deploy',
  local_workspace:'файл файлы папка папки директория рабочая основная записать создать прочитать найти текст workspace file folder',
  local_shared_workspace:'saf документы подключенная дополнительные директории папка папки рабочая фото фотографии хранилище shared external folder roots',
  local_device:'аккумулятор батарея заряд память устройство телефон android battery device storage',
  local_android:'открыть приложение приложения package usb оборудование периферия контроллер launch apps hardware device',
  local_screen:'экран интерфейс калькулятор нажать кнопка поле прокрутить accessibility screen ui tap calculator',
  local_terminal:'терминал команда ядро linux uname shell terminal',
  local_termux:'termux python bash cli shell скрипт питон программа код компиляция установка пакет обнаружить executable package install command probe execute',
  local_autopie:'autopie сценарий рецепт автоматизация workflow recipe',
  web_search:'интернет поиск найти документация web search online',
  read_url:'интернет страница сайт ссылка url read page',
  local_memory:'память архив история memory archive',
  local_skills:'скилл инструкция навыки методика skill instructions procedure',
  local_evidence:'проверка доказательства результат хеш verify evidence receipt hash',
  local_consult:'планировщик рецензент субагент консультация planner reviewer consult second opinion',
  local_mcp:'mcp сервер подключаемый внешний инструмент connector server remote tool',
};
const words=(s:string)=>(s.toLowerCase().replace(/ё/g,'е').match(/[\p{L}\p{N}_]+/gu)??[]).filter(w=>w.length>=2);
const similarity=(a:string,b:string)=>a===b?3:(a.length>=4&&b.length>=4&&a.slice(0,4)===b.slice(0,4)?1:0);

/** Run-local catalogue. It filters the already-authorized schemas; it never
 * discovers a new permission, provider or native capability. */
export class ToolDiscovery implements TalentEngine {
  readonly name='local_find_tools';
  private active=new Set<string>();
  private selected:string[]=[];
  private readonly catalog:ToolDefinition[];
  private readonly task:string;
  constructor(definitions:ToolDefinition[],allowed:string[],messages:NonNullable<ApiCompletionParams['messages']>){
    this.catalog=definitions.filter(d=>allowed.includes(d.function.name)&&d.function.name!==this.name);
    this.active=new Set(allowed);
    const latest=[...messages].reverse().find(m=>m.role==='user')?.content;
    this.task=typeof latest==='string'?latest:'';
  }
  setActive(names:string[]){this.active=new Set(names);}
  private rank(query:string){
    const tokens=words(query);
    return this.catalog.filter(d=>this.active.has(d.function.name)).map(d=>{
      const name=d.function.name;
      const nameTokens=words(name.replace(/_/g,' '));
      const tagTokens=words(tags[name]??'');
      const description=words(d.function.description??'');
      const score=tokens.reduce((sum,t)=>sum+Math.max(0,...nameTokens.map(n=>similarity(t,n)*4),...tagTokens.map(n=>similarity(t,n)*2),...description.map(n=>similarity(t,n))),0);
      return {d,score};
    }).sort((a,b)=>b.score-a.score||a.d.function.name.localeCompare(b.d.function.name));
  }
  visible():ToolDefinition[]{
    const definitions=new Map(this.catalog.filter(d=>this.active.has(d.function.name)).map(d=>[d.function.name,d]));
    const espTask=/(esp32|supermini|micropython|светодиод|мигать|blink|прошив)/iu.test(this.task);
    const pinned=[...(espTask?['local_esp']:[]),'local_memory','web_search','read_url'].filter(n=>definitions.has(n));
    const ranked=this.rank(this.task).filter(x=>x.score>0).map(x=>x.d.function.name);
    const names=[...new Set([...pinned,...this.selected,...ranked,'local_workspace','local_device','local_terminal',...definitions.keys()])].filter(n=>definitions.has(n)).slice(0,5);
    const visible=names.map(n=>definitions.get(n)!);
    if(this.active.has(this.name)&&definitions.size>visible.length)visible.push(this.toToolDefinition());
    return visible;
  }
  toToolDefinition():ToolDefinition{
    return {type:'function',function:{name:this.name,description:'Find permitted tools not currently in your short tool list by name, task or capability. Use before declaring a capability unavailable. Matching schemas appear on the next step; unknown program names may lead to general app/CLI discovery adapters, not proof of installation. This does not execute them or grant permissions.',parameters:{type:'object',properties:{query:{type:'string',description:'What capability is needed, e.g. Android apps or Termux Python'}},required:['query'],additionalProperties:false}}};
  }
  async execute(args:Record<string,unknown>):Promise<TalentResult>{
    if(typeof args.query!=='string'||!args.query.trim()||args.query.length>200){
      const errorMessage='Expected a short capability query';
      return {type:'error',summary:errorMessage,errorMessage};
    }
    const limit=Math.max(1,5-['local_memory','web_search','read_url'].filter(n=>this.active.has(n)).length);
    const ranked=this.rank(args.query).filter(x=>x.score>0);
    const fallback=['local_android','local_termux','local_autopie','local_mcp','local_screen'].flatMap(name=>this.catalog.filter(d=>d.function.name===name&&this.active.has(name)).map(d=>({d,score:0})));
    const matches=(ranked.length?ranked:fallback).slice(0,limit);
    this.selected=matches.map(x=>x.d.function.name);
    return {type:'text',summary:wrapUntrusted(JSON.stringify({matches:matches.map(x=>({name:x.d.function.name,description:x.d.function.description.slice(0,200)})),note:'Only enabled adapters are listed. Discover actual programs and capabilities through them; a match does not establish installation or compatibility. Schemas appear in the next model step; normal permission checks still apply.'}))};
  }
}
