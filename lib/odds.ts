/**
 * Odds helpers for MeshBet Live.
 *
 * The Odds API defaults to decimal prices (e.g. 2.05, 1.74). Sample events in
 * this app already use American prices (e.g. -280, +230). Display always
 * converts to American odds so every pill reads like a US sportsbook.
 */

export function isDecimalOdds(price: number): boolean {
  if (!Number.isFinite(price) || price <= 1) return false;
  // American underdogs are typically >= 100. Decimal h2h prices from The Odds
  // API sit between just over 1.0 and well under 50 for almost every market.
  return price > 1 && price < 50;
}

export function decimalToAmerican(decimal: number): number {
  if (!Number.isFinite(decimal) || decimal <= 1) {
    return 0;
  }
  if (decimal >= 2) {
    return Math.round((decimal - 1) * 100);
  }
  return Math.round(-100 / (decimal - 1));
}

export function americanToDecimal(american: number): number {
  if (!Number.isFinite(american) || american === 0) return 2;
  if (american > 0) return 1 + american / 100;
  return 1 + 100 / Math.abs(american);
}

export function toAmericanOdds(price: number): number {
  if (!Number.isFinite(price) || price === 0) return 0;
  if (isDecimalOdds(price)) return decimalToAmerican(price);
  return Math.round(price);
}

export function formatAmericanOdds(price: number): string {
  const american = toAmericanOdds(price);
  if (!Number.isFinite(american) || american === 0) return '—';
  return american > 0 ? `+${american}` : `${american}`;
}

export function impliedProbability(price: number): number {
  const american = toAmericanOdds(price);
  if (!Number.isFinite(american) || american === 0) return 0;
  if (american > 0) return 100 / (american + 100);
  return Math.abs(american) / (Math.abs(american) + 100);
}

export function formatImpliedProbability(price: number): string {
  const probability = impliedProbability(price);
  if (probability <= 0) return '';
  return `${Math.round(probability * 100)}%`;
}

export function isUnderdogOdds(price: number): boolean {
  return toAmericanOdds(price) > 0;
}

export function decimalMultiplierFromPrice(price: number): number {
  if (!Number.isFinite(price) || price === 0) return 2;
  if (isDecimalOdds(price)) return price;
  return americanToDecimal(toAmericanOdds(price));
}
