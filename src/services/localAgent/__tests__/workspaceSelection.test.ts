import {effectiveWorkspace,sharedRoot,normalizeWorkspace,workspaceInventory} from '../workspaceSelection';
const a='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
describe('user-selected default workspace',()=>{
  it('keeps private default for existing installs and explicitly routes selected roots',()=>{
    expect(normalizeWorkspace(undefined)).toBe('private');
    expect(effectiveWorkspace(a,undefined)).toBe(a);
    expect(effectiveWorkspace(a,'private')).toBe('private');
    expect(sharedRoot(a,undefined)).toBe(a);
    expect(sharedRoot(a,b)).toBe(b);
  });
  it('never silently substitutes a different workspace',()=>{
    expect(()=>effectiveWorkspace(a,b)).toThrow();
    expect(()=>sharedRoot('private',undefined)).toThrow();
    expect(()=>sharedRoot(a,'/sdcard/Download')).toThrow();
  });
});

describe('R02 workspace inventory',()=>{
  const roots=[{id:a,name:'First',available:true,write:true},{id:b,name:'Second',available:true,write:false}];
  it('reports both connected folders even when the primary is private',()=>{
    const i=workspaceInventory('private','private','/app/LocalAgent',roots);
    expect(i.default_location.absolute_path).toBe('/app/LocalAgent');
    expect(i.connected_folders).toEqual(roots.map(r=>({...r,primary:false})));
  });
  it('distinguishes explicit private access from a shared primary and does not invent an absolute path',()=>{
    const i=workspaceInventory(b,'private','/app/LocalAgent',roots);
    expect(i.default_location).toMatchObject({root_id:b,root_name:'Second',absolute_path:null,available:true});
    expect(i.connected_folders?.[1].primary).toBe(true);
    expect(i.absolute_path).toBe('/app/LocalAgent');
  });
  it('distinguishes failed inventory and revoked root from an empty list',()=>{
    expect(workspaceInventory(a,a,'/app',null)).toMatchObject({available:null,connected_folders:null,connected_folders_status:'unknown'});
    expect(workspaceInventory(a,a,'/app',[])).toMatchObject({available:false,connected_folders:[],connected_folders_status:'enumerated'});
  });
});
