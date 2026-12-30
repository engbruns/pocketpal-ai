import AsyncStorage from '@react-native-async-storage/async-storage';
import {makeAutoObservable,runInAction} from 'mobx';
import type {Pal} from '../../types/pal';
import {defaults,clampTurns,type Modes} from './chatModes';
import {normalizeCapabilities,type Capability} from './capabilities';
import {normalizeApprovalMode,normalizeGrants,type ApprovalScope,type ApprovalMode} from '../agent/ApprovalSession';
import {clampThreshold,type MemoryStats} from '../agent/AgentMemory';
import {normalizeWorkspace,PRIVATE_WORKSPACE} from './workspaceSelection';
const KEY='LocalAgent.chatModes.v1';
class ModeStore {
  sessions:Record<string,Modes>={};
  draft:Modes|undefined=undefined;
  maxTurns=8;
  approvalMode:ApprovalMode='manual';
  memoryEnabled=true;
  foregroundTasks=true;
  capabilities=normalizeCapabilities(undefined);
  savedApprovals:ApprovalScope[]=[];
  restoreCapabilityDefaults(){if(this.ready){this.capabilities=normalizeCapabilities(undefined);this.foregroundTasks=true;this.cloudDeviceEnabled=true;void this.save();}}
  setCapability(key:Capability,value:boolean){if(this.ready){this.capabilities[key]=value;void this.save();}}
  rememberApproval(scope:ApprovalScope){if(this.ready){this.savedApprovals=normalizeGrants([...this.savedApprovals,scope]);void this.save();}}
  clearApprovals(){this.savedApprovals=[];void this.save();}
  cloudDeviceEnabled=true;
  hybridEnabled=false;
  hybridWorkerModelId='';
  setHybridEnabled(value:boolean){if(this.ready)this.hybridEnabled=value&&!!this.hybridWorkerModelId;}
  setHybridWorkerModel(id:string){if(this.ready){this.hybridWorkerModelId=id;if(!id)this.hybridEnabled=false;void this.save();}}
  setCloudDeviceEnabled(value:boolean){if(this.ready){this.cloudDeviceEnabled=value;if(!value)this.hybridEnabled=false;void this.save();}}
  defaultWorkspace=PRIVATE_WORKSPACE;
  consultMode:'off'|'local'|'remote'='off';
  consultModel='';
  memoryThreshold=75;
  lastMemory:(MemoryStats&{folder:string;markdown:string})|undefined=undefined;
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
        this.capabilities=normalizeCapabilities(data.capabilities);
        this.savedApprovals=normalizeGrants(data.savedApprovals);
        this.cloudDeviceEnabled=data.cloudDeviceEnabled!==false;
        this.maxTurns=clampTurns(data.maxTurns);
        this.hybridWorkerModelId=typeof data.hybridWorkerModelId==='string'?data.hybridWorkerModelId:'';
        this.approvalMode=normalizeApprovalMode(data.approvalMode);
        this.memoryEnabled=data.memoryEnabled!==false;
        this.foregroundTasks=data.foregroundTasks!==false;
        this.defaultWorkspace=normalizeWorkspace(data.defaultWorkspace);
        this.consultMode=data.consultMode==='local'||data.consultMode==='remote'?data.consultMode:'off';
        this.consultModel=typeof data.consultModel==='string'?data.consultModel:'';
        this.memoryThreshold=clampThreshold(data.memoryThreshold);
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
  setApprovalMode(mode:ApprovalMode){if(this.ready){this.approvalMode=mode;void this.save();}}
  async setDefaultWorkspace(value:string){if(this.ready){runInAction(()=>{this.defaultWorkspace=normalizeWorkspace(value);});await this.save();}}
  setForegroundTasks(value:boolean){if(this.ready){this.foregroundTasks=value;void this.save();}}
  setConsult(mode:'off'|'local'|'remote',model=''){if(this.ready){this.consultMode=mode;this.consultModel=model;void this.save();}}
  setMemoryEnabled(value:boolean){if(this.ready){this.memoryEnabled=value;void this.save();}}
  setMemoryThreshold(value:number){if(this.ready){this.memoryThreshold=clampThreshold(value);void this.save();}}
  recordMemory(value:MemoryStats&{folder:string;markdown:string}){this.lastMemory=value;}
  clearMemoryPreview(){this.lastMemory=undefined;}
  async save(){try{await AsyncStorage.setItem(KEY,JSON.stringify({sessions:this.sessions,capabilities:this.capabilities,savedApprovals:this.savedApprovals,cloudDeviceEnabled:this.cloudDeviceEnabled,maxTurns:this.maxTurns,hybridWorkerModelId:this.hybridWorkerModelId,approvalMode:this.approvalMode==='full'?'manual':this.approvalMode,memoryEnabled:this.memoryEnabled,memoryThreshold:this.memoryThreshold,consultMode:this.consultMode,consultModel:this.consultModel,foregroundTasks:this.foregroundTasks,defaultWorkspace:this.defaultWorkspace}));}catch(e){console.warn('Agent preferences not persisted',e);}}
}
export const agentModeStore=new ModeStore();
