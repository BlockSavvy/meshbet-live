import { InMemoryMeshBus, InMemoryMeshTransport } from './InMemoryMeshBus';
import type { MeshLocalIdentity } from '../types';

/**
 * Single-process loopback: the local peer receives its own broadcasts.
 * Useful for UI previews and deterministic single-device tests.
 */
export class LoopbackMeshTransport extends InMemoryMeshTransport {
  readonly kind = 'loopback';

  constructor(identity?: Partial<MeshLocalIdentity>) {
    const bus = new InMemoryMeshBus();
    const resolved: MeshLocalIdentity = {
      peerID: identity?.peerID ?? 'loopback-local',
      nickname: identity?.nickname ?? 'loopback',
      fingerprint: identity?.fingerprint,
    };
    super(bus, resolved);
    this.busRef = bus;
  }

  private readonly busRef: InMemoryMeshBus;

  override async sendBroadcast(content: string, channel?: string): Promise<void> {
    await super.sendBroadcast(content, channel);
    const identity = await this.getLocalIdentity();
    this.receive({
      id: `loop_${Date.now().toString(36)}`,
      content,
      senderPeerID: identity.peerID,
      senderNickname: identity.nickname,
      isPrivate: false,
      isEncrypted: false,
      receivedAt: Date.now(),
      timestamp: Date.now(),
      hops: 0,
      ttl: 7,
      protocolVersion: 2,
      channel,
    });
  }

  getBus(): InMemoryMeshBus {
    return this.busRef;
  }
}
