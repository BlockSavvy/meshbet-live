import AsyncStorage from '@react-native-async-storage/async-storage';

const NICKNAME_KEY = 'mesh_nickname';
const USERNAME_KEY = 'username';

function shortSuffix(): string {
  return Math.random().toString(36).slice(2, 6);
}

export async function getMeshNickname(): Promise<string> {
  const stored = await AsyncStorage.getItem(NICKNAME_KEY);
  if (stored) {
    return stored;
  }

  const username = (await AsyncStorage.getItem(USERNAME_KEY))?.trim();
  const nickname = username
    ? `${username.slice(0, 16)}_${shortSuffix()}`
    : `MeshBet_${shortSuffix()}`;

  await AsyncStorage.setItem(NICKNAME_KEY, nickname);
  return nickname;
}

export async function persistMeshNicknameFromUsername(username: string): Promise<string> {
  const existing = await AsyncStorage.getItem(NICKNAME_KEY);
  if (existing && existing.startsWith(`${username.slice(0, 16)}_`)) {
    return existing;
  }

  const nickname = `${username.trim().slice(0, 16)}_${shortSuffix()}`;
  await AsyncStorage.setItem(NICKNAME_KEY, nickname);
  return nickname;
}
