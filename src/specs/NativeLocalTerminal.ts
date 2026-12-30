import type {TurboModule} from 'react-native';
import {Platform, TurboModuleRegistry} from 'react-native';
export interface Spec extends TurboModule {
  runtimeInfo(): Promise<string>;
  preparePlanImage(uri:string):Promise<string>;
  pasteImage():Promise<string>;
  readTextAttachment(uri:string):Promise<string>;
  chatGptPlan(action:string,payload:string):Promise<string>;
  cancelChatGptPlan():Promise<string>;
  execute(command: string): Promise<string>;
  listWorkspaces(): Promise<string>;
  pickWorkspace(): Promise<string>;
  revokeWorkspace(id: string): Promise<string>;
  workspaceOp(id: string, action: string, path: string, content: string): Promise<string>;
  cancelWorkspace(): Promise<string>;
  deviceInventory(kind: string, filter: string): Promise<string>;
  launchApp(packageName: string): Promise<string>;
  termuxStatus(): Promise<string>;
  requestTermuxPermission(): Promise<string>;
  runTermux(language: string, source: string): Promise<string>;
  runAutoPie(command: string, input: string): Promise<string>;
  screenStatus(): Promise<string>;
  screenImage(): Promise<string>;
  armScreen(packageName: string): Promise<string>;
  armScreenSession(packageName:string,mode:string):Promise<string>;
  awaitScreenSetup():Promise<string>;
  disarmScreen(): Promise<string>;
  screenOp(action: string, snapshot: string, node: string, value: string): Promise<string>;
  openAccessibilitySettings(): Promise<string>;
  startAgentTask(id: string): Promise<string>;
  agentTaskStatus(id: string): Promise<string>;
  finishAgentTask(id: string): Promise<string>;
  espOp(action: string, deviceId: number, payload: string): Promise<string>;
  cancelEsp(): Promise<string>;
  usbDetail(deviceId: number): Promise<string>;
  requestUsbPermission(deviceId: number): Promise<string>;
  runTermuxJob(language: string, source: string, timeoutSeconds: number): Promise<string>;
}
export default Platform.OS === 'android'
  ? TurboModuleRegistry.get<Spec>('LocalTerminalModule')
  : null;
