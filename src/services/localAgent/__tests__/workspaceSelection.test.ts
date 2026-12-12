import {effectiveWorkspace,sharedRoot,normalizeWorkspace} from '../workspaceSelection';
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
