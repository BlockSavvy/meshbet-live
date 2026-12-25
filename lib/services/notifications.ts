import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEYS = {
  NOTIFICATIONS_ENABLED: 'meshbet_notifications_enabled',
};

export type NotificationType = 
  | 'bet_received'
  | 'bet_accepted'
  | 'bet_settled'
  | 'bet_cancelled'
  | 'peer_joined'
  | 'stream_started';

export interface NotificationPayload {
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, any>;
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

class NotificationService {
  private notificationListener: any = null;
  private responseListener: any = null;
  private notificationCallbacks: ((notification: Notifications.Notification) => void)[] = [];
  private responseCallbacks: ((response: Notifications.NotificationResponse) => void)[] = [];

  async initialize(): Promise<boolean> {
    // v1 does not use push notifications. Do not prompt at launch or fetch an Expo push token.
    this.setupListeners();
    return true;
  }

  async hasPermission(): Promise<boolean> {
    if (Platform.OS === 'web') {
      return false;
    }

    const { status } = await Notifications.getPermissionsAsync();
    return status === 'granted';
  }

  private setupListeners(): void {
    this.notificationListener = Notifications.addNotificationReceivedListener(
      (notification) => {
        this.notificationCallbacks.forEach(cb => cb(notification));
      }
    );

    this.responseListener = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        this.responseCallbacks.forEach(cb => cb(response));
      }
    );
  }

  async sendLocalNotification(payload: NotificationPayload): Promise<string | null> {
    try {
      if (!(await this.hasPermission())) {
        return null;
      }

      const notificationId = await Notifications.scheduleNotificationAsync({
        content: {
          title: payload.title,
          body: payload.body,
          data: { type: payload.type, ...payload.data },
          sound: true,
          priority: Notifications.AndroidNotificationPriority.HIGH,
        },
        trigger: null,
      });

      return notificationId;
    } catch (error) {
      console.error('[Notifications] Failed to send notification:', error);
      return null;
    }
  }

  async notifyBetReceived(fromUser: string, amount: number, eventName: string): Promise<void> {
    await this.sendLocalNotification({
      type: 'bet_received',
      title: 'New Play-Chip Prediction',
      body: `${fromUser} proposed ${amount} play chips on ${eventName}`,
      data: { fromUser, amount, eventName },
    });
  }

  async notifyBetAccepted(byUser: string, amount: number, eventName: string): Promise<void> {
    await this.sendLocalNotification({
      type: 'bet_accepted',
      title: 'Prediction Accepted',
      body: `${byUser} accepted your ${amount} play-chip prediction on ${eventName}`,
      data: { byUser, amount, eventName },
    });
  }

  async notifyBetSettled(won: boolean, amount: number, eventName: string): Promise<void> {
    await this.sendLocalNotification({
      type: 'bet_settled',
      title: won ? 'Prediction Won' : 'Prediction Settled',
      body: won 
        ? `You won ${amount} play chips on ${eventName}`
        : `Your ${amount} play-chip prediction on ${eventName} was settled`,
      data: { won, amount, eventName },
    });
  }

  async notifyBetCancelled(reason: string): Promise<void> {
    await this.sendLocalNotification({
      type: 'bet_cancelled',
      title: 'Prediction Cancelled',
      body: reason,
    });
  }

  async notifyPeerJoined(peerName: string, eventName?: string): Promise<void> {
    await this.sendLocalNotification({
      type: 'peer_joined',
      title: 'New Peer Connected',
      body: eventName 
        ? `${peerName} joined the ${eventName} viewing party`
        : `${peerName} connected to your mesh network`,
      data: { peerName, eventName },
    });
  }

  async notifyStreamStarted(hostName: string, streamTitle: string): Promise<void> {
    await this.sendLocalNotification({
      type: 'stream_started',
      title: 'Live Stream Started',
      body: `${hostName} is now streaming: ${streamTitle}`,
      data: { hostName, streamTitle },
    });
  }

  onNotification(callback: (notification: Notifications.Notification) => void): () => void {
    this.notificationCallbacks.push(callback);
    return () => {
      const index = this.notificationCallbacks.indexOf(callback);
      if (index > -1) this.notificationCallbacks.splice(index, 1);
    };
  }

  onNotificationResponse(callback: (response: Notifications.NotificationResponse) => void): () => void {
    this.responseCallbacks.push(callback);
    return () => {
      const index = this.responseCallbacks.indexOf(callback);
      if (index > -1) this.responseCallbacks.splice(index, 1);
    };
  }

  async setEnabled(enabled: boolean): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.NOTIFICATIONS_ENABLED, enabled ? 'true' : 'false');
  }

  async isEnabled(): Promise<boolean> {
    const stored = await AsyncStorage.getItem(STORAGE_KEYS.NOTIFICATIONS_ENABLED);
    return stored !== 'false';
  }

  async getBadgeCount(): Promise<number> {
    return await Notifications.getBadgeCountAsync();
  }

  async setBadgeCount(count: number): Promise<void> {
    await Notifications.setBadgeCountAsync(count);
  }

  async clearAllNotifications(): Promise<void> {
    await Notifications.dismissAllNotificationsAsync();
    await this.setBadgeCount(0);
  }

  cleanup(): void {
    if (this.notificationListener) {
      this.notificationListener.remove();
    }
    if (this.responseListener) {
      this.responseListener.remove();
    }
  }
}

export const notificationService = new NotificationService();
