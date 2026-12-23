import { LoopbackMeshTransport } from './transport/LoopbackMeshTransport';
import { NativeMeshTransport } from './transport/NativeMeshTransport';
import { WebMeshTransport } from './transport/WebMeshTransport';
import type { MeshTransport } from './transport/MeshTransport';
import { loadNativeMeshKit } from './native/MeshKitModule';

export function createDefaultTransport(platform: string): MeshTransport {
  if (platform === 'web') {
    return new WebMeshTransport();
  }
  if (loadNativeMeshKit()) {
    return new NativeMeshTransport();
  }
  return new LoopbackMeshTransport();
}
