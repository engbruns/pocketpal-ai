import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Keychain from 'react-native-keychain';
import {validateMcpUrl,type McpConfig} from '../agent/McpSession';
const STORE='LocalAgent.mcp.v1',SERVICE='local_agent_mcp_bearer';
export async function getMcpConfig():Promise<McpConfig|undefined>{
  const raw=await AsyncStorage.getItem(STORE);if(!raw)return undefined;
  const c=JSON.parse(raw);
  if(typeof c.url!=='string'||typeof c.enabled!=='boolean')throw Error('Invalid stored MCP config');
  return {url:validateMcpUrl(c.url),enabled:c.enabled};
}
export async function saveMcpConfig(url:string,token:string,enabled:boolean){
  const normalized=validateMcpUrl(url);
  if(token.length>4000||/[\r\n]/.test(token))throw Error('Invalid bearer token');
  const prior=await getMcpConfig();
  // Disable persisted config before updating credentials. A failure cannot
  // silently reuse a different server's token.
  await AsyncStorage.setItem(STORE,JSON.stringify({url:normalized,enabled:false}));
  if(prior?.url!==normalized||token){
    await Keychain.resetGenericPassword({service:SERVICE});
    if(token&&!await Keychain.setGenericPassword('mcp',token,{service:SERVICE}))throw Error('Could not save credential');
  }
  await AsyncStorage.setItem(STORE,JSON.stringify({url:normalized,enabled}));
}
export async function getMcpToken(expectedUrl:string){
  const current=await getMcpConfig();
  if(!current?.enabled||current.url!==expectedUrl)throw Error('MCP configuration changed');
  const credential=await Keychain.getGenericPassword({service:SERVICE});
  return credential?credential.password:undefined;
}
export async function removeMcpConfig(){
  await AsyncStorage.removeItem(STORE);await Keychain.resetGenericPassword({service:SERVICE});
}
