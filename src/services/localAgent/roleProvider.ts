import {OpenAICompletionEngine} from '../../api/completionEngines';
import {profileFor} from '../../api/servers';
import {serverStore} from '../../store/ServerStore';
import {routerStore} from '../../store/RouterStore';
import {toServerType} from '../../utils/serverTypes';

/** Reuses PocketPal server configuration and Keychain. No duplicate key store,
 * model switching, silent local/cloud fallback, or credentials in tool data. */
export function configuredConsultProvider(modelKey:string){
  const selected=serverStore.userSelectedModels.find(m=>m.serverId+'/'+m.remoteModelId===modelKey);
  const server=selected&&serverStore.servers.find(s=>s.id===selected.serverId);
  if(!selected||!server)return undefined;
  const snapshot={id:server.id,url:server.url,name:server.name,serverType:toServerType(server.serverType),
    timeoutMs:Math.min(server.requestTimeoutMs??30000,60000),modelId:selected.remoteModelId};
  return {
    name:snapshot.name+' / '+snapshot.modelId,remote:true,
    getEngine:async()=>{
      const current=serverStore.servers.find(s=>s.id===snapshot.id);
      if(!current||current.url!==snapshot.url||toServerType(current.serverType)!==snapshot.serverType||
        !serverStore.userSelectedModels.some(m=>m.serverId===snapshot.id&&m.remoteModelId===snapshot.modelId))throw Error('Selected provider changed');
      const apiKey=await serverStore.getApiKey(snapshot.id);
      const endpoint={url:snapshot.url,remoteModelId:snapshot.modelId,serverType:snapshot.serverType,apiKey,timeoutMs:snapshot.timeoutMs};
      const binding={modelId:modelKey,serverId:snapshot.id,remoteModelId:snapshot.modelId,url:snapshot.url,serverType:snapshot.serverType};
      return profileFor(snapshot.serverType).hasRouter
        ?new OpenAICompletionEngine(endpoint,{ensureReady:(signal,options)=>routerStore.ensureReady(binding,signal,options)})
        :new OpenAICompletionEngine(endpoint);
    }
  };
}
