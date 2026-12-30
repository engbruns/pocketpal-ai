import {makeAutoObservable} from 'mobx';
export class PlanUsageStore {
  responses=0;
  input=0;
  output=0;
  withoutUsage=0;
  rateHeaders:Record<string,string>={};
  rateHeaderNames:string[]=[];
  observedAt:number|undefined=undefined;
  constructor(){makeAutoObservable(this);}
  record(usage:unknown,headers?:unknown,names?:unknown){
    this.observedAt=Date.now();
    const allowed=['x-ratelimit-limit-requests','x-ratelimit-remaining-requests','x-ratelimit-reset-requests','x-ratelimit-limit-tokens','x-ratelimit-remaining-tokens','x-ratelimit-reset-tokens','retry-after'];
    const h=headers&&typeof headers==='object'?headers as Record<string,unknown>:{};
    this.rateHeaders=Object.fromEntries(allowed.filter(k=>typeof h[k]==='string'&&(h[k] as string).length<=64).map(k=>[k,h[k] as string]));
    this.rateHeaderNames=Array.isArray(names)?names.filter((n):n is string=>typeof n==='string'&&/^[a-z0-9-]{1,80}$/.test(n)).slice(0,30):[];
    this.responses++;
    const u=usage&&typeof usage==='object'?usage as Record<string,unknown>:{};
    const valid=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
    const i=u.input_tokens;const o=u.output_tokens;
    if(valid(i))this.input+=i;
    if(valid(o))this.output+=o;
    if(!valid(i)||!valid(o))this.withoutUsage++;
  }
}
export const planUsageStore=new PlanUsageStore();
