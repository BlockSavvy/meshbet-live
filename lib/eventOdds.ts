import type { Outcome, SportEvent } from './services/sportsData';

export function getH2hOutcomes(event: SportEvent): Outcome[] | null {
  if (!event.bookmakers || event.bookmakers.length === 0) return null;
  const market = event.bookmakers[0].markets.find((item) => item.key === 'h2h');
  if (!market || market.outcomes.length === 0) return null;
  return market.outcomes;
}

export function oddsForTeam(event: SportEvent, teamName: string): number | null {
  const outcomes = getH2hOutcomes(event);
  if (!outcomes) return null;
  const match = outcomes.find((outcome) => outcome.name === teamName);
  return match ? match.price : null;
}
