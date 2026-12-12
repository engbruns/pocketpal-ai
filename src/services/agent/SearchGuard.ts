import type {ApiCompletionParams} from '../../utils/completionTypes';
import type {AgentToolOutcome} from '../../utils/types';

type Messages = NonNullable<ApiCompletionParams['messages']>;
const explicit = /(?:найди|поищи|посмотри|проверь|поищите|найдите)\s+(?:\S+\s+){0,3}(?:интернет[еа]?|сети|вебе)|(?:search\s+(?:the\s+)?web|look\s+up|search\s+online)|(?:^|\s)(?:поищи|поищите)\s/i;
// In explicit web mode, a short "find who/what" request is also a search.
const lookup = /^(?:найди(?:те)?|поищи(?:те)?)\s+(?:мне\s+)?(?:кто\s+так(?:ой|ая|ие)|что\s+такое)\s|^(?:find|look up)\s+(?:who|what)\s/i;
const isSearch = (s:string) => explicit.test(s) || lookup.test(s);
const correction = /(?:^|\s)(?:это\s+не|не\s+.+?\s+а\s+|ещ[её]\s+раз|подсказка|not\s+that|try\s+again|hint:)/i;
const stop = new Set(('найди найдите поищи поищите посмотри проверь интернете интернет интернета сети вебе кто такой такая такие такой-то что такое чем известен известна известны известное мне пожалуйста это он она они является автором автор автором подсказка еще ещё раз снова наука не а о об в во по про для и или из с на к как the a an is are who what find search web online look up for in on of and please again hint not that author').split(' '));
const words = (value:string):string[] =>
  (value.match(/(?:\p{L}\.\s*){2,3}|[\p{L}\p{N}]+(?:[-][\p{L}\p{N}]+)*/gu) ?? [])
    .map(w => w.trim())
    .filter(w => !stop.has(w.toLowerCase()) && w.length >= 2);
const norm = (value:string) => value.toLowerCase().replace(/ё/g,'е');
const unique = (values:string[]) => values.filter((v,i)=>values.findIndex(x=>norm(x)===norm(v))===i);

/**
 * A deliberately small, deterministic search-only harness. It never grants
 * permissions or dispatches itself. Only explicit, short web requests and
 * clear corrections to recent explicit requests enter this path. All network
 * requests still go through AgentRunner's ordinary tool/approval policy.
 */
export class SearchGuard {
  private attempts=0;
  private relevant=false;
  private readonly anchors:string[];
  private readonly query:string;
  private readonly russian:boolean;
  private constructor(terms:string[], latest:string){
    this.anchors=terms;
    this.query=terms.join(' ');
    this.russian=/[А-Яа-яЁё]/.test(latest);
  }

  static from(messages:Messages):SearchGuard|undefined {
    const users=messages.filter(m=>m.role==='user');
    const latest=users[users.length-1]?.content;
    if(typeof latest!=='string'||latest.length>400)return undefined;
    // Do not turn arbitrary pasted content, URLs or mixed operational tasks
    // into an automatic search query.
    if(/https?:\/\/|[\r\n]|(?:создай|удали|запусти|отправь|напиши\s+файл|delete\s+|execute\s+|create\s+file)/i.test(latest))return undefined;
    const revise=correction.test(latest);
    const previous=revise?users.slice(-5,-1).reverse().find(m=>typeof m.content==='string'&&isSearch(m.content)):undefined;
    if(!isSearch(latest)&&!previous)return undefined;
    const rejected=latest.match(/(?:^|[.!?]\s*)не\s+(.+?)\s*,?\s+а\s+([^.!?]+)/i);
    const removed=rejected?words(rejected[1]).map(norm):[];
    const clue=rejected?rejected[2]:latest;
    const prior=typeof previous?.content==='string'?words(previous.content):[];
    const terms=unique([...prior,...words(clue)]).filter(w=>!removed.includes(norm(w)));
    if(terms.length===0||terms.length>12||terms.join(' ').length>220)return undefined;
    return new SearchGuard(terms,latest);
  }

  get unresolved(){return !this.relevant;}
  nextQuery():string|undefined {
    if(this.relevant||this.attempts>=2)return undefined;
    if(this.attempts===0)return this.query;
    // A different query, not repeated use of the same cached response.
    if(this.anchors.length>3)return [this.anchors[0],...this.anchors.slice(-3)].join(' ');
    return this.anchors.map((word,i)=>i===0?'"'+word+'"':word).join(' ');
  }

  observe(outcome:AgentToolOutcome){
    if(outcome.toolName!=='web_search')return;
    this.attempts++;
    if(outcome.result.type!=='search')return;
    // Keep initials in the outbound query, but do not require literal initials
    // in the hit: a relevant source may spell out the given names.
    const terms=this.anchors.filter(w=>! /^(?:\p{L}\.\s*){2,3}$/u.test(w));
    const anchors=terms.map(w=>norm(w).slice(0,Math.min(w.length,6)));
    if(anchors.length===0)return;
    // Lexical relevance is only a conservative screening heuristic; it is
    // neither proof of identity nor a factual verification of the answer.
    const required=anchors.length<=2?anchors.length:Math.ceil(anchors.length*0.67);
    this.relevant ||= outcome.result.results.some(hit=>{
      const text=norm(hit.title+' '+hit.snippet);
      const tokens=text.match(/[\p{L}\p{N}]+/gu)??[];
      return anchors.filter(a=>tokens.some(t=>t.startsWith(a))).length>=required;
    });
  }

  limitation():string {
    return this.russian
      ? 'Не удалось получить достаточно релевантные результаты нового поиска. Это не означает, что искомый человек, книга или факт не существует. Ответ пока не подтверждён источниками.'
      : 'The new search did not return sufficiently relevant results. This does not establish that the requested person, work or fact does not exist. The answer remains unverified.';
  }
}
