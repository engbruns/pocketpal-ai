import type {TurboModule} from 'react-native';
import {Platform, TurboModuleRegistry} from 'react-native';
export interface Spec extends TurboModule {
  open(): void;
  markHealthy(): void;
  record(event: string): void;
}
export default Platform.OS === 'android' ? TurboModuleRegistry.get<Spec>('DevCenterModule') : null;
