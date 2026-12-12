export type ApprovalMode = 'manual' | 'auto' | 'full';
export type ApprovalScope = 'workspace.create' | 'workspace.replace' | 'workspace.mkdir' |
  'web.search' | 'web.read' | 'external.write' | 'external.python' | 'device.settings' | 'device.launch' | 'external.command' | 'external.recipe' | 'external.consult' | 'external.mcp' | 'device.usb';

export function normalizeApprovalMode(value:unknown):ApprovalMode {
  return value === 'auto' ? 'auto' : 'manual';
}

export class ApprovalSession {
  private readonly grants = new Set<ApprovalScope>();
  constructor(readonly mode:ApprovalMode) {}
  canGrant(scope:ApprovalScope):boolean {
    return scope.startsWith('workspace.') || scope.startsWith('web.');
  }
  allows(scope:ApprovalScope):boolean {
    if(this.grants.has(scope))return true;
    if(this.mode==='manual')return false;
    if(scope==='workspace.create'||scope==='workspace.mkdir')return true;
    return this.mode==='full' && scope==='workspace.replace';
  }
  grant(scope:ApprovalScope):void {
    if(!this.canGrant(scope))throw new Error('This operation requires individual approval.');
    this.grants.add(scope);
  }
}
