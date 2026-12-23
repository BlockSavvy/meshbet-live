import { requireOptionalNativeModule } from 'expo-modules-core';
import type { NativeMeshKitModule } from './MeshKitModule';

export type { NativeMeshKitModule };

export function loadNativeMeshKit(): NativeMeshKitModule | null {
  return requireOptionalNativeModule<NativeMeshKitModule>('MeshKit');
}
