import AsyncStorage from '@react-native-async-storage/async-storage';
import {decodeSkills,parseSkill,type StoredSkill} from '../agent/Skills';
const KEY='LocalAgent.reviewedSkills.v1';
export async function listSkills(){return decodeSkills(await AsyncStorage.getItem(KEY));}
async function save(items:StoredSkill[]){
  const data=JSON.stringify(items.map(s=>({source:s.manifest.source,enabled:s.enabled})));
  await AsyncStorage.setItem(KEY,data);
  if(await AsyncStorage.getItem(KEY)!==data)throw Error('Skill storage read-back failed');
}
export async function importSkill(source:string){
  const manifest=parseSkill(source),items=await listSkills();
  if(items.some(s=>s.manifest.name===manifest.name))throw Error('Skill already exists; remove it before replacing');
  if(items.length>=20)throw Error('Catalogue limit reached');
  // Import is not activation: user must review and explicitly enable.
  await save([...items,{manifest,enabled:false}]);
}
export async function setSkillEnabled(name:string,enabled:boolean){
  const items=await listSkills();
  if(!items.some(s=>s.manifest.name===name))throw Error('Unknown skill');
  await save(items.map(s=>s.manifest.name===name?{...s,enabled}:s));
}
export async function removeSkill(name:string){
  await save((await listSkills()).filter(s=>s.manifest.name!==name));
}
