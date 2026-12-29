import AsyncStorage from '@react-native-async-storage/async-storage';
import { formatEventStart } from '../eventTime';
import { normalizeSportLabel } from '../sportLabels';

const ODDS_API_BASE = 'https://api.the-odds-api.com/v4';
const CACHE_KEY = 'meshbet_sports_cache';
const CACHE_DURATION = 5 * 60 * 1000;

export interface SportEvent {
  id: string;
  sport: string;
  sportTitle: string;
  homeTeam: string;
  awayTeam: string;
  commenceTime: string;
  homeScore?: number | null;
  awayScore?: number | null;
  completed?: boolean;
  isSample?: boolean;
}

export interface CachedData {
  events: SportEvent[];
  timestamp: number;
}

class SportsDataService {
  private apiKey: string | null = null;
  private cache: Map<string, CachedData> = new Map();

  setApiKey(key: string) {
    this.apiKey = key?.trim() ? key.trim() : null;
  }

  loadApiKeyFromEnv(): string | null {
    const key = process.env.EXPO_PUBLIC_ODDS_API_KEY || process.env.ODDS_API_KEY || '';
    this.setApiKey(key);
    return this.apiKey;
  }

  hasApiKey(): boolean {
    return !!this.apiKey;
  }

  usingSampleData(): boolean {
    return !this.apiKey;
  }

  private readonly SUPPORTED_SPORTS = [
    'americanfootball_nfl',
    'basketball_nba',
    'mma_mixed_martial_arts',
    'baseball_mlb',
    'icehockey_nhl',
    'soccer_usa_mls',
  ];

  async getUpcomingEvents(sport: string = 'upcoming'): Promise<SportEvent[]> {
    const cacheKey = `events_${sport}`;
    const cached = this.cache.get(cacheKey);

    if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
      return cached.events;
    }

    if (!this.apiKey) {
      this.loadApiKeyFromEnv();
    }

    if (!this.apiKey) {
      console.log('[SportsData] No API key set, returning labeled sample events');
      return this.getMockEvents();
    }

    try {
      let allEvents: SportEvent[] = [];

      if (sport === 'upcoming') {
        const sportPromises = this.SUPPORTED_SPORTS.map(async (sportKey) => {
          try {
            const [eventsResponse, scoresResponse] = await Promise.all([
              fetch(`${ODDS_API_BASE}/sports/${sportKey}/events?apiKey=${this.apiKey}`),
              fetch(`${ODDS_API_BASE}/sports/${sportKey}/scores/?apiKey=${this.apiKey}&daysFrom=1`),
            ]);
            const events = eventsResponse.ok ? await eventsResponse.json() : [];
            const scores = scoresResponse.ok ? await scoresResponse.json() : [];
            return this.mergeScores(events, scores);
          } catch {
            return [];
          }
        });

        const results = await Promise.all(sportPromises);
        allEvents = results.flat();
        allEvents.sort(
          (a, b) => new Date(a.commenceTime).getTime() - new Date(b.commenceTime).getTime()
        );
      } else {
        const [eventsResponse, scoresResponse] = await Promise.all([
          fetch(`${ODDS_API_BASE}/sports/${sport}/events?apiKey=${this.apiKey}`),
          fetch(`${ODDS_API_BASE}/sports/${sport}/scores/?apiKey=${this.apiKey}&daysFrom=1`),
        ]);

        if (!eventsResponse.ok) {
          throw new Error(`API error: ${eventsResponse.status}`);
        }

        const events = await eventsResponse.json();
        const scores = scoresResponse.ok ? await scoresResponse.json() : [];
        allEvents = this.mergeScores(events, scores);
      }

      console.log(`[SportsData] Fetched ${allEvents.length} events`);
      this.cache.set(cacheKey, { events: allEvents, timestamp: Date.now() });
      await this.persistCache();

      return allEvents.length > 0 ? allEvents : this.getMockEvents();
    } catch (error) {
      console.error('[SportsData] Failed to fetch events:', error);

      const storedCache = await this.loadCache();
      if (storedCache[cacheKey]) {
        return storedCache[cacheKey].events;
      }

      return this.getMockEvents();
    }
  }

  async getSports(): Promise<{ key: string; title: string; active: boolean }[]> {
    if (!this.apiKey) {
      return [
        { key: 'americanfootball_nfl', title: 'NFL', active: true },
        { key: 'basketball_nba', title: 'NBA', active: true },
        { key: 'mma_mixed_martial_arts', title: 'MMA', active: true },
        { key: 'soccer_usa_mls', title: 'MLS', active: true },
        { key: 'baseball_mlb', title: 'MLB', active: true },
        { key: 'icehockey_nhl', title: 'NHL', active: true },
      ];
    }

    try {
      const response = await fetch(`${ODDS_API_BASE}/sports/?apiKey=${this.apiKey}`);

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`);
      }

      const data = await response.json();
      return data.filter((sport: any) => sport.active).map((sport: any) => ({
        key: sport.key,
        title: normalizeSportLabel(sport.key, sport.title),
        active: sport.active,
      }));
    } catch (error) {
      console.error('[SportsData] Failed to fetch sports:', error);
      return [];
    }
  }

  private mergeScores(events: any[], scores: any[]): SportEvent[] {
    const scoreById = new Map<string, any>();
    for (const item of scores || []) {
      if (item?.id) scoreById.set(item.id, item);
    }

    return (events || []).map((event: any) => {
      const score = scoreById.get(event.id);
      const homeScore = this.readScore(score, event.home_team);
      const awayScore = this.readScore(score, event.away_team);
      return {
        id: event.id,
        sport: event.sport_key,
        sportTitle: normalizeSportLabel(event.sport_key, event.sport_title),
        homeTeam: event.home_team,
        awayTeam: event.away_team,
        commenceTime: event.commence_time,
        homeScore,
        awayScore,
        completed: !!score?.completed,
      };
    });
  }

  private readScore(scoreEvent: any, teamName: string): number | null {
    if (!scoreEvent?.scores || !Array.isArray(scoreEvent.scores)) return null;
    const match = scoreEvent.scores.find((item: any) => item.name === teamName);
    if (!match || match.score == null) return null;
    const value = Number(match.score);
    return Number.isFinite(value) ? value : null;
  }

  private getMockEvents(): SportEvent[] {
    const now = new Date();
    return [
      {
        id: 'mock_ufc_001',
        sport: 'mma_mixed_martial_arts',
        sportTitle: 'MMA',
        homeTeam: 'Jon Jones',
        awayTeam: 'Stipe Miocic',
        commenceTime: new Date(now.getTime() + 18 * 60 * 1000).toISOString(),
        isSample: true,
      },
      {
        id: 'mock_nfl_001',
        sport: 'americanfootball_nfl',
        sportTitle: 'NFL',
        homeTeam: 'Kansas City Chiefs',
        awayTeam: 'Buffalo Bills',
        commenceTime: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
        isSample: true,
      },
      {
        id: 'mock_nba_001',
        sport: 'basketball_nba',
        sportTitle: 'NBA',
        homeTeam: 'Los Angeles Lakers',
        awayTeam: 'Boston Celtics',
        commenceTime: new Date(now.getTime() + 90 * 60 * 1000).toISOString(),
        isSample: true,
      },
      {
        id: 'mock_mlb_001',
        sport: 'baseball_mlb',
        sportTitle: 'MLB',
        homeTeam: 'Los Angeles Dodgers',
        awayTeam: 'New York Yankees',
        commenceTime: new Date(now.getTime() - 25 * 60 * 1000).toISOString(),
        homeScore: 3,
        awayScore: 2,
        isSample: true,
      },
      {
        id: 'mock_nhl_001',
        sport: 'icehockey_nhl',
        sportTitle: 'NHL',
        homeTeam: 'Chicago Blackhawks',
        awayTeam: 'Philadelphia Flyers',
        commenceTime: new Date(now.getTime() + 5 * 60 * 60 * 1000).toISOString(),
        isSample: true,
      },
    ];
  }

  private async persistCache(): Promise<void> {
    try {
      const cacheObj: Record<string, CachedData> = {};
      this.cache.forEach((value, key) => {
        cacheObj[key] = value;
      });
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cacheObj));
    } catch (error) {
      console.error('[SportsData] Failed to persist cache:', error);
    }
  }

  private async loadCache(): Promise<Record<string, CachedData>> {
    try {
      const data = await AsyncStorage.getItem(CACHE_KEY);
      if (data) {
        return JSON.parse(data);
      }
    } catch (error) {
      console.error('[SportsData] Failed to load cache:', error);
    }
    return {};
  }

  formatTime(isoString: string): string {
    return formatEventStart(isoString).label;
  }
}

export const sportsDataService = new SportsDataService();
