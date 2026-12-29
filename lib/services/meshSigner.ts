import { deviceKeyService } from './deviceKey';
import type { MeshSigner, MeshVerifier } from '../../modules/mesh-kit';

export function createDeviceSigner(): MeshSigner | undefined {
  const identity = deviceKeyService.getIdentity();
  if (!identity) return undefined;
  return {
    identity: identity.toLowerCase(),
    algorithm: 'secp256k1',
    async sign(canonicalPayload: string) {
      const signature = await deviceKeyService.signMessage(canonicalPayload);
      if (!signature) {
        throw new Error('Device key is not available to sign mesh envelopes');
      }
      return signature;
    },
  };
}

export function createDeviceVerifier(): MeshVerifier {
  return {
    async verify(canonicalPayload, signature, sender) {
      return deviceKeyService.verifyMessage(canonicalPayload, signature, sender);
    },
  };
}
