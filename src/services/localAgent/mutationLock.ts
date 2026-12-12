import AsyncStorage from '@react-native-async-storage/async-storage';
const PREFIX='LocalAgent.refusalLock.v1.';
const key=(id:string)=>PREFIX+encodeURIComponent(id);
const volatileLocks=new Set<string>();
export async function mutationLocked(id:string):Promise<boolean>{
  if(volatileLocks.has(id))return true;
  try{return (await AsyncStorage.getItem(key(id)))!==null;}catch{return true;}
}
export async function lockMutations(id:string){
  volatileLocks.add(id);
  await AsyncStorage.setItem(key(id),'1');
}
export async function unlockMutations(id:string){
  await AsyncStorage.removeItem(key(id));
  volatileLocks.delete(id);
}
