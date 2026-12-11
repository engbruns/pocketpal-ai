import type {TurboModule} from 'react-native';
import {Platform, TurboModuleRegistry} from 'react-native';
export interface Spec extends TurboModule {
  execute(command: string): Promise<string>;
}
export default Platform.OS === 'android'
  ? TurboModuleRegistry.get<Spec>('LocalTerminalModule')
  : null;
