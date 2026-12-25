import AsyncStorage from '@react-native-async-storage/async-storage';
import { SAFETY_CONTACT_EMAIL } from '../legal';

export { SAFETY_CONTACT_EMAIL };

const STORAGE_KEYS = {
  BLOCKED: 'meshbet_blocked_peers',
  MUTED: 'meshbet_muted_peers',
  REPORTS: 'meshbet_reports',
};

export interface SafetyReport {
  id: string;
  peerId: string;
  nickname?: string;
  messageId?: string;
  reason: string;
  createdAt: number;
}

class ModerationService {
  private blocked = new Set<string>();
  private muted = new Set<string>();
  private reports: SafetyReport[] = [];
  private loaded = false;

  async initialize(): Promise<void> {
    if (this.loaded) return;
    try {
      const [blocked, muted, reports] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEYS.BLOCKED),
        AsyncStorage.getItem(STORAGE_KEYS.MUTED),
        AsyncStorage.getItem(STORAGE_KEYS.REPORTS),
      ]);
      this.blocked = new Set(blocked ? JSON.parse(blocked) : []);
      this.muted = new Set(muted ? JSON.parse(muted) : []);
      this.reports = reports ? JSON.parse(reports) : [];
    } catch (error) {
      console.error('[Moderation] Failed to load:', error);
    }
    this.loaded = true;
  }

  isBlocked(peerId?: string | null): boolean {
    return !!peerId && this.blocked.has(peerId);
  }

  isMuted(peerId?: string | null): boolean {
    return !!peerId && this.muted.has(peerId);
  }

  shouldHide(peerId?: string | null): boolean {
    return this.isBlocked(peerId) || this.isMuted(peerId);
  }

  async blockPeer(peerId: string): Promise<void> {
    await this.initialize();
    this.blocked.add(peerId);
    await AsyncStorage.setItem(STORAGE_KEYS.BLOCKED, JSON.stringify([...this.blocked]));
  }

  async mutePeer(peerId: string): Promise<void> {
    await this.initialize();
    this.muted.add(peerId);
    await AsyncStorage.setItem(STORAGE_KEYS.MUTED, JSON.stringify([...this.muted]));
  }

  async unblockPeer(peerId: string): Promise<void> {
    await this.initialize();
    this.blocked.delete(peerId);
    await AsyncStorage.setItem(STORAGE_KEYS.BLOCKED, JSON.stringify([...this.blocked]));
  }

  async reportPeer(params: {
    peerId: string;
    nickname?: string;
    messageId?: string;
    reason: string;
  }): Promise<SafetyReport> {
    await this.initialize();
    const report: SafetyReport = {
      id: `report_${Date.now()}`,
      peerId: params.peerId,
      nickname: params.nickname,
      messageId: params.messageId,
      reason: params.reason,
      createdAt: Date.now(),
    };
    this.reports.unshift(report);
    await AsyncStorage.setItem(STORAGE_KEYS.REPORTS, JSON.stringify(this.reports.slice(0, 100)));
    return report;
  }

  getBlockedPeers(): string[] {
    return [...this.blocked];
  }

  getReports(): SafetyReport[] {
    return [...this.reports];
  }
}

export const moderationService = new ModerationService();
