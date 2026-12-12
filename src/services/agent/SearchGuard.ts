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
const initials=(word:string)=>/^(?:\p{L}\.\s*){2,3}$/u.test(word);
const lexical=(terms:string[])=>terms.filter(w=>!initials(w));
const hintText=(s:string)=>s.match(/(?:^|[\s.!?])(?:подсказка|hint)\s*[:,—-]?\s*([\s\S]+)$/i)?.[1];
const stripClueLead=(s:string)=>s.replace(/^(?:(?:это|он|она)\s+)?(?:является\s+)?(?:автор(?:ом)?\s+)?(?:книг[аиу]|монографи[яию]|стать[яию])\s+/i,'');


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
  private readonly requiredSubject?:string;
  private readonly clueTerms:string[];
  private constructor(terms:string[], latest:string,subject?:string,clueTerms:string[]=[]){
    this.requiredSubject=subject;
    this.clueTerms=clueTerms;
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
    const prior=typeof previous?.content==='string'?words(previous.content).filter(w=>!removed.includes(norm(w))):[];
    const fresh=words(clue).filter(w=>!removed.includes(norm(w)));
    const subjectSource=prior.length?prior:fresh;
    // Keep a subject token separate from initials and from contextual terms.
    // For ordinary non-identity lookups retain the existing lexical heuristic.
    const subject=(lookup.test(typeof previous?.content==='string'?previous.content:latest)||
      subjectSource.some(initials))?lexical(subjectSource)[0]:undefined;
    const hint=previous?hintText(latest):undefined;
    const clueTerms=hint?unique(words(stripClueLead(hint)).filter(w=>!removed.includes(norm(w)))):[];
    const namedSubject=subject?[...subjectSource.filter(initials).slice(0,1),subject]:[];
    // A genuinely new clue changes the FIRST query, not only its retry.
    // Keep the original subject and prioritize the specific clue over the
    // earlier broad topic. Without a clue preserve all corrected terms.
    const terms=clueTerms.length&&subject
      ?unique([...namedSubject,...clueTerms])
      :unique([...prior,...fresh]);
    if(terms.length===0||terms.length>12||terms.join(' ').length>220)return undefined;
    return new SearchGuard(terms,latest,subject,clueTerms);
  }

  get unresolved(){return !this.relevant;}
  nextQuery():string|undefined {
    if(this.relevant||this.attempts>=2)return undefined;
    if(this.attempts===0)return this.query;
    // A different query, not repeated use of the same cached response.
    // Never truncate by taking the last N tokens: initials, surname and
    // identifying title words are independent anchors. On retry drop initials
    // (a source may use full given names) and quote the subject or first term.
    const terms=lexical(this.anchors);
    const subject=this.requiredSubject??terms[0];
    if(!subject)return undefined;
    return terms.map(word=>word===subject?'"'+word+'"':word).join(' ');
  }

  observe(outcome:AgentToolOutcome){
    if(outcome.toolName!=='web_search')return;
    this.attempts++;
    if(outcome.result.type!=='search')return;
    // Keep initials in the outbound query, but do not require literal initials
    // in the hit: a relevant source may spell out the given names.
    const terms=lexical(this.anchors);
    const anchors=terms.map(w=>norm(w).slice(0,Math.min(w.length,6)));
    if(anchors.length===0)return;
    // Lexical relevance is only a conservative screening heuristic; it is
    // neither proof of identity nor a factual verification of the answer.
    const required=anchors.length<=2?anchors.length:Math.ceil(anchors.length*0.67);
    this.relevant ||= outcome.result.results.some(hit=>{
      const text=norm(hit.title+' '+hit.snippet);
      const tokens=text.match(/[\p{L}\p{N}]+/gu)??[];
      const matches=(a:string)=>tokens.some(t=>t.startsWith(a));
      const prefix=(w:string)=>norm(w).slice(0,Math.min(w.length,6));
      if(this.requiredSubject&&!matches(prefix(this.requiredSubject)))return false;
      if(this.clueTerms.length&&this.requiredSubject){
        const clueAnchors=lexical(this.clueTerms).map(prefix);
        return clueAnchors.length>0&&clueAnchors.filter(matches).length>=Math.ceil(clueAnchors.length*2/3);
      }
      return anchors.filter(matches).length>=required;
    });
  }

  limitation():string {
    return this.russian
      ? 'Не удалось получить достаточно релевантные результаты нового поиска. Это не означает, что искомый человек, книга или факт не существует. Ответ пока не подтверждён источниками.'
      : 'The new search did not return sufficiently relevant results. This does not establish that the requested person, work or fact does not exist. The answer remains unverified.';
  }
}
