import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import 'react-native-get-random-values';
import {
  generateDeviceKeyPair,
  publicKeyFromSecret,
  signWithDeviceKey,
  verifyDeviceSignature,
} from '../crypto/deviceKeys';

const isWeb = Platform.OS === 'web';

const storage = {
  async getItem(key: string): Promise<string | null> {
    if (isWeb) {
      return AsyncStorage.getItem(key);
    }
    return SecureStore.getItemAsync(key);
  },
  async setItem(key: string, value: string): Promise<void> {
    if (isWeb) {
      await AsyncStorage.setItem(key, value);
    } else {
      await SecureStore.setItemAsync(key, value);
    }
  },
  async deleteItem(key: string): Promise<void> {
    if (isWeb) {
      await AsyncStorage.removeItem(key);
    } else {
      await SecureStore.deleteItemAsync(key);
    }
  },
};

const STORAGE_KEYS = {
  SECRET: 'meshbet_device_secret',
  PUBLIC: 'meshbet_device_public',
};

class DeviceKeyService {
  private secretKeyHex: string | null = null;
  private publicKeyHex: string | null = null;

  async initialize(): Promise<boolean> {
    await this.ensureKey();
    return !!this.publicKeyHex;
  }

  async ensureKey(): Promise<string | null> {
    if (this.publicKeyHex && this.secretKeyHex) {
      return this.publicKeyHex;
    }

    const storedSecret = await storage.getItem(STORAGE_KEYS.SECRET);
    const storedPublic = await storage.getItem(STORAGE_KEYS.PUBLIC);
    if (storedSecret && storedPublic) {
      this.secretKeyHex = storedSecret;
      this.publicKeyHex = storedPublic;
      return this.publicKeyHex;
    }

    const generated = generateDeviceKeyPair();
    this.secretKeyHex = generated.secretKeyHex;
    this.publicKeyHex = generated.publicKeyHex;
    await storage.setItem(STORAGE_KEYS.SECRET, generated.secretKeyHex);
    await storage.setItem(STORAGE_KEYS.PUBLIC, generated.publicKeyHex);
    return this.publicKeyHex;
  }

  getIdentity(): string | null {
    return this.publicKeyHex;
  }

  async signMessage(message: string): Promise<string | null> {
    const secret = this.secretKeyHex ?? (await storage.getItem(STORAGE_KEYS.SECRET));
    if (!secret) {
      await this.ensureKey();
    }
    if (!this.secretKeyHex) return null;
    try {
      return await signWithDeviceKey(message, this.secretKeyHex);
    } catch (error) {
      console.error('[DeviceKey] Failed to sign message:', error);
      return null;
    }
  }

  async verifyMessage(message: string, signature: string, publicKeyHex: string): Promise<boolean> {
    return verifyDeviceSignature(message, signature, publicKeyHex);
  }

  async deleteKey(): Promise<void> {
    await storage.deleteItem(STORAGE_KEYS.SECRET);
    await storage.deleteItem(STORAGE_KEYS.PUBLIC);
    this.secretKeyHex = null;
    this.publicKeyHex = null;
  }

  hydrateFromSecret(secretKeyHex: string): void {
    this.secretKeyHex = secretKeyHex;
    this.publicKeyHex = publicKeyFromSecret(secretKeyHex);
  }
}

export const deviceKeyService = new DeviceKeyService();
