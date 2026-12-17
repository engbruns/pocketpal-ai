import {makeAutoObservable} from 'mobx';
export class PlanUsageStore {
  responses=0;
  input=0;
  output=0;
  withoutUsage=0;
  constructor(){makeAutoObservable(this);}
  record(usage:unknown){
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
