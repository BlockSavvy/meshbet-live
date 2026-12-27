const SPORT_LABELS: Record<string, string> = {
  all: 'ALL',
  upcoming: 'ALL',
  americanfootball_nfl: 'NFL',
  basketball_nba: 'NBA',
  baseball_mlb: 'MLB',
  icehockey_nhl: 'NHL',
  soccer_usa_mls: 'MLS',
  soccer: 'MLS',
  mma_mixed_martial_arts: 'MMA',
  mma: 'MMA',
};

const TITLE_LABELS: Record<string, string> = {
  all: 'ALL',
  nfl: 'NFL',
  nba: 'NBA',
  mlb: 'MLB',
  nhl: 'NHL',
  mls: 'MLS',
  mma: 'MMA',
  'mixed martial arts': 'MMA',
  'american football': 'NFL',
  basketball: 'NBA',
  baseball: 'MLB',
  'ice hockey': 'NHL',
  hockey: 'NHL',
  soccer: 'MLS',
};

export function normalizeSportLabel(sportKey?: string | null, sportTitle?: string | null): string {
  const key = (sportKey ?? '').trim().toLowerCase();
  if (key && SPORT_LABELS[key]) {
    return SPORT_LABELS[key];
  }

  const title = (sportTitle ?? '').trim().toLowerCase();
  if (title && TITLE_LABELS[title]) {
    return TITLE_LABELS[title];
  }

  if (key.includes('mma') || key.includes('martial')) return 'MMA';
  if (key.includes('nfl') || key.includes('americanfootball')) return 'NFL';
  if (key.includes('nba') || key.includes('basketball')) return 'NBA';
  if (key.includes('mlb') || key.includes('baseball')) return 'MLB';
  if (key.includes('nhl') || key.includes('hockey')) return 'NHL';
  if (key.includes('mls') || key.includes('soccer')) return 'MLS';

  if (title.includes('martial')) return 'MMA';
  if (title.includes('football') && !title.includes('soccer')) return 'NFL';
  if (title.includes('basketball')) return 'NBA';
  if (title.includes('baseball')) return 'MLB';
  if (title.includes('hockey')) return 'NHL';
  if (title.includes('soccer') || title.includes('mls')) return 'MLS';

  const fallback = (sportTitle || sportKey || 'EVENT').trim();
  if (!fallback) return 'EVENT';
  if (fallback.length <= 4) return fallback.toUpperCase();
  return fallback
    .split(/[\s_]+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 3)
    .toUpperCase();
}

export const FILTER_SPORT_ORDER = ['all', 'nhl', 'nba', 'nfl', 'mma', 'mlb', 'mls'] as const;

export function sportFilterSortValue(sportKey: string): number {
  const label = normalizeSportLabel(sportKey).toLowerCase();
  const index = FILTER_SPORT_ORDER.indexOf(label as (typeof FILTER_SPORT_ORDER)[number]);
  return index === -1 ? FILTER_SPORT_ORDER.length : index;
}
