export const PRIVATE_WORKSPACE='private';
export const isSharedRoot=(id:unknown):id is string=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
export function normalizeWorkspace(id:unknown):string{
  return isSharedRoot(id)?id:PRIVATE_WORKSPACE;
}
/** Select once per run. Only the settings UI can change the stored default.
 * A revoked default is not silently replaced by private storage. */
export function effectiveWorkspace(defaultRoot:string,requested:unknown):string{
  if(requested===undefined||requested==='default')return defaultRoot;
  if(requested===PRIVATE_WORKSPACE)return PRIVATE_WORKSPACE;
  throw Error('Use workspace default or private; for other roots use local_shared_workspace');
}
export function sharedRoot(defaultRoot:string,requested:unknown):string{
  const id=requested===undefined||requested==='default'?defaultRoot:requested;
  if(!isSharedRoot(id))throw Error('Choose a connected folder in settings or a root id returned by roots');
  return id;
}
