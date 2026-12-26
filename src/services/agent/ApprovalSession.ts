export type ApprovalMode='inspect'|'manual'|'auto'|'full';
export type ApprovalScope='workspace.create'|'workspace.replace'|'workspace.mkdir'|'web.search'|'web.read'|'external.write'|'external.python'|'device.settings'|'device.launch'|'external.command'|'external.recipe'|'external.consult'|'external.mcp'|'device.usb'|'external.probe'|'esp.probe'|'esp.deploy'|'esp.run'|'esp.download'|'shared.create';
export const SAFE_GRANTS:ApprovalScope[]=['workspace.create','workspace.mkdir','external.probe','esp.probe','esp.download','device.usb'];
export function normalizeApprovalMode(value:unknown):ApprovalMode{return value==='inspect'||value==='auto'?value:'manual';}
export function normalizeGrants(value:unknown):ApprovalScope[]{return Array.isArray(value)?SAFE_GRANTS.filter(s=>value.includes(s)):[];}
export class ApprovalSession{
 private readonly grants=new Set<ApprovalScope>();
 constructor(readonly mode:ApprovalMode,private readonly saved:readonly ApprovalScope[]=[],private readonly persist?:(scope:ApprovalScope)=>void){}
 canGrant(scope:ApprovalScope):boolean{return SAFE_GRANTS.includes(scope)||scope.startsWith('web.');}
 canRemember(scope:ApprovalScope):boolean{return SAFE_GRANTS.includes(scope)&&!!this.persist;}
 remember(scope:ApprovalScope){if(!this.canRemember(scope))throw Error('This approval cannot be remembered');this.persist?.(scope);this.grants.add(scope);}
 allows(scope:ApprovalScope):boolean{
  if(this.mode==='inspect')return false;
  if(this.grants.has(scope)||SAFE_GRANTS.includes(scope)&&this.saved.includes(scope))return true;
  if(this.mode==='manual')return false;
  if(SAFE_GRANTS.includes(scope))return true;
  return this.mode==='full'&&scope==='workspace.replace';
 }
 grant(scope:ApprovalScope){if(!this.canGrant(scope))throw Error('This operation requires individual approval.');this.grants.add(scope);}
}
