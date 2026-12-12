import * as FS from '@dr.pogodin/react-native-fs';
import type {MemoryCheckpoint} from '../agent/AgentMemory';
export const MEMORY_ROOT=FS.DocumentDirectoryPath+'/AgentMemory';
export async function saveMemoryCheckpoint(messageId:string,checkpoint:MemoryCheckpoint):Promise<string>{
  const safe=messageId.replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,100);
  if(!safe)throw new Error('Invalid memory identifier.');
  const folder=MEMORY_ROOT+'/'+safe+'/checkpoint-'+checkpoint.stats.count+'-'+Date.now();
  await FS.mkdir(folder);
  for(const [name,content] of [['archive.json',checkpoint.archive],['AGENT_MEMORY.md',checkpoint.markdown]]){
    const path=folder+'/'+name;
    await FS.writeFile(path,content,'utf8');
    if(await FS.readFile(path,'utf8')!==content)throw new Error('Memory checkpoint verification failed.');
  }
  return folder;
}

export async function clearMemoryArchive():Promise<void>{
  if(await FS.exists(MEMORY_ROOT))await FS.unlink(MEMORY_ROOT);
}
