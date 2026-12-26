export interface NativeMeshKitModule {
  start(nickname: string, meshId?: string | null): Promise<boolean>;
  stop(): Promise<boolean>;
  sendBroadcast(content: string, channel?: string | null): Promise<boolean>;
  sendPrivate(content: string, peerID: string): Promise<boolean>;
  getPeers(): Promise<Array<{ peerID: string; nickname: string; rssi?: number; fingerprint?: string }>>;
  getLocalIdentity(): Promise<{
    peerID: string;
    nickname: string;
    fingerprint?: string;
    noisePublicKey?: string;
    signingPublicKey?: string;
  }>;
  getBluetoothStatus?(): Promise<string>;
  addListener?(eventName: string, listener: (event: any) => void): { remove: () => void };
}

export function loadNativeMeshKit(): NativeMeshKitModule | null {
  return null;
}
