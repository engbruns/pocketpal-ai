import AsyncStorage from '@react-native-async-storage/async-storage';
import {makeAutoObservable,runInAction} from 'mobx';
import type {Pal} from '../../types/pal';
import {defaults,clampTurns,type Modes} from './chatModes';
const KEY='LocalAgent.chatModes.v1';
class ModeStore {
  sessions:Record<string,Modes>={};
  draft:Modes|undefined=undefined;
  maxTurns=8;
  ready=false;
  initialized:Promise<void>;
  constructor(){
    this.initialized=this.load();
    makeAutoObservable(this,{initialized:false});
  }
  async load(){
    try{
      const data=JSON.parse(await AsyncStorage.getItem(KEY)||'{}');
      runInAction(()=>{
        if(data.sessions&&typeof data.sessions==='object'){
          for(const [id,m] of Object.entries(data.sessions)){
            if(m&&typeof m==='object'&&'agent' in m&&'web' in m&&typeof m.agent==='boolean'&&typeof m.web==='boolean') this.sessions[id]={agent:m.agent,web:m.web};
          }
        }
        this.maxTurns=clampTurns(data.maxTurns);
      });
    }catch{}finally{runInAction(()=>{this.ready=true;});}
  }
  getModes(id:string|null|undefined,pal?:Pal|null):Modes {
    return (id?this.sessions[id]:this.draft)??defaults(pal);
  }
  setModes(id:string|null|undefined,modes:Modes){
    if(!this.ready)return;
    if(id){this.sessions[id]={...modes};void this.save();}
    else this.draft={...modes};
  }
  adoptDraft(id:string){if(this.draft){this.sessions[id]={...this.draft};this.draft=undefined;void this.save();}}
  resetDraft(){this.draft=undefined;}
  setMaxTurns(n:number){if(this.ready){this.maxTurns=clampTurns(n);void this.save();}}
  async save(){try{await AsyncStorage.setItem(KEY,JSON.stringify({sessions:this.sessions,maxTurns:this.maxTurns}));}catch(e){console.warn('Agent preferences not persisted',e);}}
}
export const agentModeStore=new ModeStore();
