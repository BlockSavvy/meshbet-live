import { walletService } from './wallet';
import type { MeshSigner, MeshVerifier } from '../../modules/mesh-kit';

export function createWalletSigner(): MeshSigner | undefined {
  const address = walletService.getAddress();
  if (!address) return undefined;
  return {
    identity: address.toLowerCase(),
    algorithm: 'eip191',
    async sign(canonicalPayload: string) {
      const signature = await walletService.signMessage(canonicalPayload);
      if (!signature) {
        throw new Error('Wallet is not available to sign mesh envelopes');
      }
      return signature;
    },
  };
}

export function createWalletVerifier(): MeshVerifier {
  return {
    async verify(canonicalPayload, signature, sender) {
      const recovered = await walletService.verifyMessage(canonicalPayload, signature);
      return !!recovered && recovered.toLowerCase() === sender.toLowerCase();
    },
  };
}
