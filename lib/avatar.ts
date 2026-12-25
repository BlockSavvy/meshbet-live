const AVATAR_COLORS = [
  '#00ffff',
  '#ff00ff',
  '#22c55e',
  '#eab308',
  '#38bdf8',
  '#fb7185',
  '#a78bfa',
  '#f97316',
] as const;

export function getAvatarInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) return '?';
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function getAvatarColor(name: string): string {
  const seed = name.trim() || 'anonymous';
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}
