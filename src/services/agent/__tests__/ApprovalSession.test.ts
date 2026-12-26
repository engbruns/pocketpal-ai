import {ApprovalSession,normalizeApprovalMode} from '../ApprovalSession';
describe('ApprovalSession',()=>{
  it('manual grants only the explicitly selected scope and never shares grants across runs',()=>{
    const a=new ApprovalSession('manual');expect(a.allows('workspace.create')).toBe(false);
    a.grant('workspace.create');expect(a.allows('workspace.create')).toBe(true);
    expect(a.allows('workspace.replace')).toBe(false);
    expect(new ApprovalSession('manual').allows('workspace.create')).toBe(false);
  });
  it('auto allows new workspace files and directories but not overwrites or external work',()=>{
    const a=new ApprovalSession('auto');expect(a.allows('workspace.create')).toBe(true);
    expect(a.allows('workspace.mkdir')).toBe(true);expect(a.allows('workspace.replace')).toBe(false);
    expect(a.allows('web.search')).toBe(false);expect(a.allows('external.python')).toBe(false);
  });
  it('full is scoped to the private workspace and never restores silently',()=>{
    const a=new ApprovalSession('full');expect(a.allows('workspace.replace')).toBe(true);
    expect(a.allows('external.write')).toBe(false);expect(a.allows('device.settings')).toBe(false);
    expect(()=>a.grant('external.python')).toThrow();expect(normalizeApprovalMode('full')).toBe('manual');
    a.grant('web.search');expect(a.allows('web.search')).toBe(true);expect(a.allows('web.read')).toBe(false);
  });
});

it('remembers only safe scopes between tasks and never restores dangerous grants',()=>{
 const persist=jest.fn();const a=new ApprovalSession('manual',[],persist);a.remember('workspace.create');
 expect(persist).toHaveBeenCalledWith('workspace.create');expect(new ApprovalSession('manual',['workspace.create']).allows('workspace.create')).toBe(true);
 expect(()=>a.remember('external.command')).toThrow();expect(new ApprovalSession('auto').allows('external.command')).toBe(false);
 expect(new ApprovalSession('inspect',['workspace.create']).allows('workspace.create')).toBe(false);
});
