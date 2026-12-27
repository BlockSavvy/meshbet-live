import { hashString } from '../color';

export type LeagueId = 'NFL' | 'NBA' | 'NHL' | 'MLB' | 'MLS' | 'MMA' | 'EVENT';

export interface TeamBadgeSpec {
  name: string;
  monogram: string;
  primary: string;
  secondary: string;
  league: LeagueId;
  aliases?: string[];
}

const FALLBACK_PALETTE: Array<{ primary: string; secondary: string }> = [
  { primary: '#00FFFF', secondary: '#082F49' },
  { primary: '#FF00FF', secondary: '#3B0764' },
  { primary: '#22C55E', secondary: '#052E16' },
  { primary: '#EAB308', secondary: '#422006' },
  { primary: '#38BDF8', secondary: '#0C4A6E' },
  { primary: '#FB7185', secondary: '#4C0519' },
  { primary: '#A78BFA', secondary: '#2E1065' },
  { primary: '#F97316', secondary: '#431407' },
  { primary: '#F43F5E', secondary: '#1E1B4B' },
  { primary: '#14B8A6', secondary: '#042F2E' },
];

function team(
  name: string,
  monogram: string,
  primary: string,
  secondary: string,
  league: LeagueId,
  aliases: string[] = []
): TeamBadgeSpec {
  return { name, monogram, primary, secondary, league, aliases };
}

export const TEAM_BADGES: TeamBadgeSpec[] = [
  // NFL
  team('Arizona Cardinals', 'ARI', '#97233F', '#000000', 'NFL'),
  team('Atlanta Falcons', 'ATL', '#A71930', '#000000', 'NFL'),
  team('Baltimore Ravens', 'BAL', '#241773', '#9E7C0C', 'NFL'),
  team('Buffalo Bills', 'BUF', '#00338D', '#C60C30', 'NFL'),
  team('Carolina Panthers', 'CAR', '#0085CA', '#101820', 'NFL'),
  team('Chicago Bears', 'CHI', '#0B162A', '#C83803', 'NFL'),
  team('Cincinnati Bengals', 'CIN', '#FB4F14', '#000000', 'NFL'),
  team('Cleveland Browns', 'CLE', '#311D00', '#FF3C00', 'NFL'),
  team('Dallas Cowboys', 'DAL', '#003594', '#869397', 'NFL'),
  team('Denver Broncos', 'DEN', '#FB4F14', '#002244', 'NFL'),
  team('Detroit Lions', 'DET', '#0076B6', '#B0B7BC', 'NFL'),
  team('Green Bay Packers', 'GB', '#203731', '#FFB612', 'NFL', ['GNB']),
  team('Houston Texans', 'HOU', '#03202F', '#A71930', 'NFL'),
  team('Indianapolis Colts', 'IND', '#002C5F', '#A2AAAD', 'NFL'),
  team('Jacksonville Jaguars', 'JAX', '#006778', '#D7A22A', 'NFL', ['JAC']),
  team('Kansas City Chiefs', 'KC', '#E31837', '#FFB81C', 'NFL'),
  team('Las Vegas Raiders', 'LV', '#000000', '#A5ACAF', 'NFL', ['Oakland Raiders', 'LVR']),
  team('Los Angeles Chargers', 'LAC', '#0080C6', '#FFC20E', 'NFL', ['LA Chargers']),
  team('Los Angeles Rams', 'LAR', '#003594', '#FFA300', 'NFL', ['LA Rams']),
  team('Miami Dolphins', 'MIA', '#008E97', '#FC4C02', 'NFL'),
  team('Minnesota Vikings', 'MIN', '#4F2683', '#FFC62F', 'NFL'),
  team('New England Patriots', 'NE', '#002244', '#C60C30', 'NFL', ['NEP']),
  team('New Orleans Saints', 'NO', '#D3BC8D', '#101820', 'NFL', ['NOS']),
  team('New York Giants', 'NYG', '#0B2265', '#A71930', 'NFL'),
  team('New York Jets', 'NYJ', '#125740', '#000000', 'NFL'),
  team('Philadelphia Eagles', 'PHI', '#004C54', '#A5ACAF', 'NFL'),
  team('Pittsburgh Steelers', 'PIT', '#FFB612', '#101820', 'NFL'),
  team('San Francisco 49ers', 'SF', '#AA0000', '#B3995D', 'NFL', ['San Francisco Forty Niners']),
  team('Seattle Seahawks', 'SEA', '#002244', '#69BE28', 'NFL'),
  team('Tampa Bay Buccaneers', 'TB', '#D50A0A', '#FF7900', 'NFL', ['TAM']),
  team('Tennessee Titans', 'TEN', '#0C2340', '#4B92DB', 'NFL'),
  team('Washington Commanders', 'WAS', '#5A1414', '#FFB612', 'NFL', ['Washington Football Team', 'WSH']),

  // NBA
  team('Atlanta Hawks', 'ATL', '#E03A3E', '#C1D32F', 'NBA'),
  team('Boston Celtics', 'BOS', '#007A33', '#BA9653', 'NBA'),
  team('Brooklyn Nets', 'BKN', '#000000', '#FFFFFF', 'NBA', ['BRK']),
  team('Charlotte Hornets', 'CHA', '#1D1160', '#00788C', 'NBA', ['CHO']),
  team('Chicago Bulls', 'CHI', '#CE1141', '#000000', 'NBA'),
  team('Cleveland Cavaliers', 'CLE', '#860038', '#041E42', 'NBA'),
  team('Dallas Mavericks', 'DAL', '#00538C', '#002B5E', 'NBA'),
  team('Denver Nuggets', 'DEN', '#0E2240', '#FEC524', 'NBA'),
  team('Detroit Pistons', 'DET', '#C8102E', '#1D42BA', 'NBA'),
  team('Golden State Warriors', 'GSW', '#1D428A', '#FFC72C', 'NBA', ['GS Warriors']),
  team('Houston Rockets', 'HOU', '#CE1141', '#000000', 'NBA'),
  team('Indiana Pacers', 'IND', '#002D62', '#FDBB30', 'NBA'),
  team('Los Angeles Clippers', 'LAC', '#C8102E', '#1D428A', 'NBA', ['LA Clippers']),
  team('Los Angeles Lakers', 'LAL', '#552583', '#FDB927', 'NBA', ['LA Lakers']),
  team('Memphis Grizzlies', 'MEM', '#5D76A9', '#12173F', 'NBA'),
  team('Miami Heat', 'MIA', '#98002E', '#F9A01B', 'NBA'),
  team('Milwaukee Bucks', 'MIL', '#00471B', '#EEE1C6', 'NBA'),
  team('Minnesota Timberwolves', 'MIN', '#0C2340', '#236192', 'NBA'),
  team('New Orleans Pelicans', 'NOP', '#0C2340', '#C8102E', 'NBA', ['NO Pelicans']),
  team('New York Knicks', 'NYK', '#006BB6', '#F58426', 'NBA'),
  team('Oklahoma City Thunder', 'OKC', '#007AC1', '#EF3B24', 'NBA'),
  team('Orlando Magic', 'ORL', '#0077C0', '#C4CED4', 'NBA'),
  team('Philadelphia 76ers', 'PHI', '#006BB6', '#ED174C', 'NBA', ['Philadelphia Sixers']),
  team('Phoenix Suns', 'PHX', '#1D1160', '#E56020', 'NBA', ['PHO']),
  team('Portland Trail Blazers', 'POR', '#E03A3E', '#000000', 'NBA'),
  team('Sacramento Kings', 'SAC', '#5A2D81', '#63727A', 'NBA'),
  team('San Antonio Spurs', 'SAS', '#C4CED4', '#000000', 'NBA', ['SA Spurs']),
  team('Toronto Raptors', 'TOR', '#CE1141', '#000000', 'NBA'),
  team('Utah Jazz', 'UTA', '#002B5C', '#00471B', 'NBA'),
  team('Washington Wizards', 'WAS', '#002B5C', '#E31837', 'NBA', ['WSH']),

  // NHL
  team('Anaheim Ducks', 'ANA', '#F47A38', '#B9975B', 'NHL'),
  team('Boston Bruins', 'BOS', '#FFB81C', '#000000', 'NHL'),
  team('Buffalo Sabres', 'BUF', '#002654', '#FCB514', 'NHL'),
  team('Calgary Flames', 'CGY', '#C8102E', '#F1BE48', 'NHL'),
  team('Carolina Hurricanes', 'CAR', '#CC0000', '#000000', 'NHL'),
  team('Chicago Blackhawks', 'CHI', '#CF0A2C', '#000000', 'NHL'),
  team('Colorado Avalanche', 'COL', '#6F263D', '#236192', 'NHL'),
  team('Columbus Blue Jackets', 'CBJ', '#002654', '#CE1126', 'NHL'),
  team('Dallas Stars', 'DAL', '#006847', '#8F8F8C', 'NHL'),
  team('Detroit Red Wings', 'DET', '#CE1126', '#FFFFFF', 'NHL'),
  team('Edmonton Oilers', 'EDM', '#041E42', '#FF4C00', 'NHL'),
  team('Florida Panthers', 'FLA', '#041E42', '#C8102E', 'NHL'),
  team('Los Angeles Kings', 'LAK', '#111111', '#A2AAAD', 'NHL', ['LA Kings']),
  team('Minnesota Wild', 'MIN', '#154734', '#A6192E', 'NHL'),
  team('Montreal Canadiens', 'MTL', '#AF1E2D', '#192168', 'NHL', ['Montréal Canadiens']),
  team('Nashville Predators', 'NSH', '#FFB81C', '#041E42', 'NHL'),
  team('New Jersey Devils', 'NJD', '#CE1126', '#000000', 'NHL'),
  team('New York Islanders', 'NYI', '#00539B', '#F47D30', 'NHL'),
  team('New York Rangers', 'NYR', '#0038A8', '#CE1126', 'NHL'),
  team('Ottawa Senators', 'OTT', '#C52032', '#C2912C', 'NHL'),
  team('Philadelphia Flyers', 'PHI', '#F74902', '#000000', 'NHL'),
  team('Pittsburgh Penguins', 'PIT', '#FCB514', '#000000', 'NHL'),
  team('San Jose Sharks', 'SJS', '#006D75', '#EA7200', 'NHL'),
  team('Seattle Kraken', 'SEA', '#001628', '#99D9D9', 'NHL'),
  team('St. Louis Blues', 'STL', '#002F87', '#FCB514', 'NHL', ['St Louis Blues']),
  team('Tampa Bay Lightning', 'TBL', '#002868', '#FFFFFF', 'NHL'),
  team('Toronto Maple Leafs', 'TOR', '#00205B', '#FFFFFF', 'NHL'),
  team('Utah Hockey Club', 'UTA', '#6CACE4', '#010101', 'NHL', ['Utah Mammoth', 'Arizona Coyotes']),
  team('Vancouver Canucks', 'VAN', '#00205B', '#00843D', 'NHL'),
  team('Vegas Golden Knights', 'VGK', '#B4975A', '#333F42', 'NHL', ['Las Vegas Golden Knights']),
  team('Washington Capitals', 'WSH', '#041E42', '#C8102E', 'NHL', ['WAS']),
  team('Winnipeg Jets', 'WPG', '#041E42', '#004C97', 'NHL'),

  // MLB
  team('Arizona Diamondbacks', 'ARI', '#A71930', '#E3D4AD', 'MLB', ['Arizona D-backs']),
  team('Atlanta Braves', 'ATL', '#CE1141', '#13274F', 'MLB'),
  team('Baltimore Orioles', 'BAL', '#DF4601', '#000000', 'MLB'),
  team('Boston Red Sox', 'BOS', '#BD3039', '#0C2340', 'MLB'),
  team('Chicago Cubs', 'CHC', '#0E3386', '#CC3433', 'MLB'),
  team('Chicago White Sox', 'CWS', '#27251F', '#C4CED4', 'MLB', ['CHW']),
  team('Cincinnati Reds', 'CIN', '#C6011F', '#000000', 'MLB'),
  team('Cleveland Guardians', 'CLE', '#00385D', '#E50022', 'MLB'),
  team('Colorado Rockies', 'COL', '#33006F', '#C4CED4', 'MLB'),
  team('Detroit Tigers', 'DET', '#0C2340', '#FA4616', 'MLB'),
  team('Houston Astros', 'HOU', '#002D62', '#EB6E1F', 'MLB'),
  team('Kansas City Royals', 'KC', '#004687', '#BD9B60', 'MLB', ['KCR']),
  team('Los Angeles Angels', 'LAA', '#BA0021', '#003263', 'MLB', ['LA Angels', 'Anaheim Angels']),
  team('Los Angeles Dodgers', 'LAD', '#005A9C', '#EF3E42', 'MLB', ['LA Dodgers']),
  team('Miami Marlins', 'MIA', '#00A3E0', '#EF3340', 'MLB'),
  team('Milwaukee Brewers', 'MIL', '#12284B', '#FFC52F', 'MLB'),
  team('Minnesota Twins', 'MIN', '#002B5C', '#D31145', 'MLB'),
  team('New York Mets', 'NYM', '#002D72', '#FF5910', 'MLB'),
  team('New York Yankees', 'NYY', '#003087', '#E4002C', 'MLB'),
  team('Athletics', 'ATH', '#003831', '#EFB21E', 'MLB', ['Oakland Athletics', 'Sacramento Athletics', 'OAK']),
  team('Philadelphia Phillies', 'PHI', '#E81828', '#002D72', 'MLB'),
  team('Pittsburgh Pirates', 'PIT', '#FDB827', '#27251F', 'MLB'),
  team('San Diego Padres', 'SD', '#2F241D', '#FFC425', 'MLB', ['SDP']),
  team('San Francisco Giants', 'SF', '#FD5A1E', '#27251F', 'MLB', ['SF Giants']),
  team('Seattle Mariners', 'SEA', '#0C2C56', '#005C5C', 'MLB'),
  team('St. Louis Cardinals', 'STL', '#C41E3A', '#0C2340', 'MLB', ['St Louis Cardinals']),
  team('Tampa Bay Rays', 'TB', '#092C5C', '#8FBCE6', 'MLB', ['TBR']),
  team('Texas Rangers', 'TEX', '#003278', '#C0111F', 'MLB'),
  team('Toronto Blue Jays', 'TOR', '#134A8E', '#1D2D5C', 'MLB'),
  team('Washington Nationals', 'WSH', '#AB0003', '#14225A', 'MLB', ['WAS']),

  // MLS
  team('Atlanta United FC', 'ATL', '#80000A', '#221F1F', 'MLS', ['Atlanta United']),
  team('Austin FC', 'ATX', '#00B140', '#000000', 'MLS'),
  team('Charlotte FC', 'CLT', '#1A85C8', '#000000', 'MLS'),
  team('Chicago Fire FC', 'CHI', '#FF0000', '#0A1E2B', 'MLS', ['Chicago Fire']),
  team('FC Cincinnati', 'CIN', '#F05323', '#263B80', 'MLS'),
  team('Colorado Rapids', 'COL', '#862633', '#8BB8E8', 'MLS'),
  team('Columbus Crew', 'CLB', '#FEDD00', '#000000', 'MLS'),
  team('D.C. United', 'DC', '#EF3E42', '#000000', 'MLS', ['DC United']),
  team('FC Dallas', 'DAL', '#E81F3E', '#001F5B', 'MLS'),
  team('Houston Dynamo FC', 'HOU', '#F68712', '#101820', 'MLS', ['Houston Dynamo']),
  team('Sporting Kansas City', 'SKC', '#93B1D7', '#002B5C', 'MLS', ['Sporting KC']),
  team('LA Galaxy', 'LAG', '#00245D', '#FFD200', 'MLS', ['Los Angeles Galaxy']),
  team('Los Angeles FC', 'LAFC', '#C39E6D', '#000000', 'MLS', ['LAFC']),
  team('Inter Miami CF', 'MIA', '#F7B5CD', '#231F20', 'MLS', ['Inter Miami']),
  team('Minnesota United FC', 'MIN', '#8CD2F4', '#231F20', 'MLS', ['Minnesota United']),
  team('CF Montréal', 'MTL', '#0033A1', '#000000', 'MLS', ['CF Montreal', 'Montreal Impact']),
  team('Nashville SC', 'NSH', '#ECE83A', '#1F1646', 'MLS'),
  team('New England Revolution', 'NE', '#0A2240', '#CE0E2D', 'MLS'),
  team('New York City FC', 'NYC', '#6CACE4', '#041E42', 'MLS', ['NYCFC']),
  team('New York Red Bulls', 'RBNY', '#ED1E36', '#23326A', 'MLS', ['NY Red Bulls']),
  team('Orlando City SC', 'ORL', '#633492', '#FDE192', 'MLS', ['Orlando City']),
  team('Philadelphia Union', 'PHI', '#071B2C', '#B19B69', 'MLS'),
  team('Portland Timbers', 'POR', '#004812', '#EBE72B', 'MLS'),
  team('Real Salt Lake', 'RSL', '#B30838', '#013A81', 'MLS'),
  team('San Jose Earthquakes', 'SJ', '#0067B1', '#000000', 'MLS'),
  team('Seattle Sounders FC', 'SEA', '#5D9741', '#005695', 'MLS', ['Seattle Sounders']),
  team('St. Louis City SC', 'STL', '#D22630', '#001544', 'MLS', ['St. Louis CITY SC', 'St Louis City']),
  team('Toronto FC', 'TOR', '#E31937', '#455560', 'MLS'),
  team('Vancouver Whitecaps FC', 'VAN', '#00245E', '#9DC2EA', 'MLS', ['Vancouver Whitecaps']),
  team('San Diego FC', 'SD', '#041E42', '#C4A35A', 'MLS'),
];

export function normalizeTeamName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

const LOOKUP = new Map<string, TeamBadgeSpec>();
for (const spec of TEAM_BADGES) {
  LOOKUP.set(normalizeTeamName(spec.name), spec);
  LOOKUP.set(normalizeTeamName(spec.monogram + ' ' + spec.league), spec);
  for (const alias of spec.aliases ?? []) {
    LOOKUP.set(normalizeTeamName(alias), spec);
  }
}

export function fallbackMonogram(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9\s]/g, ' ').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 3).toUpperCase();
  if (parts.length === 2) {
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  }
  return parts
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 3)
    .toUpperCase();
}

export function fallbackTeamBadge(name: string, league: LeagueId = 'EVENT'): TeamBadgeSpec {
  const palette = FALLBACK_PALETTE[hashString(name.trim() || 'event') % FALLBACK_PALETTE.length];
  return {
    name: name.trim() || 'Event',
    monogram: fallbackMonogram(name),
    primary: palette.primary,
    secondary: palette.secondary,
    league,
  };
}

export function lookupTeamBadge(name: string, leagueHint?: string | null): TeamBadgeSpec {
  const normalized = normalizeTeamName(name);
  const exact = LOOKUP.get(normalized);
  if (exact) {
    if (!leagueHint) return exact;
    const hinted = TEAM_BADGES.find(
      (spec) =>
        spec.league === leagueHint &&
        (normalizeTeamName(spec.name) === normalized ||
          (spec.aliases ?? []).some((alias) => normalizeTeamName(alias) === normalized))
    );
    return hinted ?? exact;
  }

  if (leagueHint) {
    const leagueMatch = TEAM_BADGES.find((spec) => {
      if (spec.league !== leagueHint) return false;
      const specName = normalizeTeamName(spec.name);
      return specName.includes(normalized) || normalized.includes(specName);
    });
    if (leagueMatch) return leagueMatch;
  }

  const partial = TEAM_BADGES.find((spec) => {
    const specName = normalizeTeamName(spec.name);
    return specName === normalized || specName.endsWith(` ${normalized}`) || normalized.endsWith(` ${specName}`);
  });
  if (partial) return partial;

  const league = (leagueHint as LeagueId) || 'EVENT';
  return fallbackTeamBadge(name, league === 'NFL' || league === 'NBA' || league === 'NHL' || league === 'MLB' || league === 'MLS' || league === 'MMA' ? league : 'EVENT');
}

export function leagueTeamCount(league: LeagueId): number {
  return TEAM_BADGES.filter((spec) => spec.league === league).length;
}
