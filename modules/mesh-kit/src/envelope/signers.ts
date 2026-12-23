export interface MeshSigner {
  identity: string;
  algorithm: string;
  sign(canonicalPayload: string): Promise<string>;
}

export interface MeshVerifier {
  verify(canonicalPayload: string, signature: string, sender: string): Promise<boolean>;
}

export function createStaticSigner(params: {
  identity: string;
  algorithm?: string;
  sign: (canonicalPayload: string) => Promise<string> | string;
}): MeshSigner {
  return {
    identity: params.identity,
    algorithm: params.algorithm ?? 'custom',
    async sign(canonicalPayload: string) {
      return params.sign(canonicalPayload);
    },
  };
}

export function createStaticVerifier(
  verify: (canonicalPayload: string, signature: string, sender: string) => Promise<boolean> | boolean
): MeshVerifier {
  return {
    async verify(canonicalPayload, signature, sender) {
      return verify(canonicalPayload, signature, sender);
    },
  };
}
