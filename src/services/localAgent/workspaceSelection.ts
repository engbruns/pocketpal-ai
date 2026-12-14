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

export type WorkspaceRootInfo={id:string;name:string;available:boolean;write:boolean};
/** Inventory is observation, not permission or a substitute for revalidation
 * on dispatch. A failed enumeration is explicitly unknown, never empty. */
export function workspaceInventory(defaultRoot:string,requestedRoot:string,privatePath:string,roots:WorkspaceRootInfo[]|null){
  const describe=(id:string)=>id===PRIVATE_WORKSPACE
    ? {workspace:'private',absolute_path:privatePath,visible_in_file_manager:false,available:true}
    : {workspace:'shared',root_id:id,root_name:roots?.find(r=>r.id===id)?.name??null,provider:'SAF',absolute_path:null,available:roots===null?null:roots.some(r=>r.id===id&&r.available),location_note:'Use the selected folder name and relative path; not a shell path.'};
  return {...describe(requestedRoot),default_workspace:defaultRoot,default_location:describe(defaultRoot),
    connected_folders_status:roots===null?'unknown':'enumerated',
    connected_folders:roots===null?null:roots.map(r=>({...r,primary:r.id===defaultRoot})),
    note:'Private is one internal root, not an additional subdirectory. Only listed SAF roots are connected. This does not inspect Termux, installed programs or other app storage.'};
}
