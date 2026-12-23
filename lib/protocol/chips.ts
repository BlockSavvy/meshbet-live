export const STARTING_PLAY_CHIPS = 1000;

export interface ChipBetView {
  amount: number;
  odds: number;
  status: string;
  outcome?: string;
  creatorWallet: string;
  opponentWallet?: string;
}

export interface ChipBalance {
  starting: number;
  available: number;
  locked: number;
  wins: number;
  losses: number;
  label: string;
}

export function computePlayChipBalance(
  bets: ChipBetView[],
  wallet?: string | null
): ChipBalance {
  let available = STARTING_PLAY_CHIPS;
  let locked = 0;
  let wins = 0;
  let losses = 0;

  if (!wallet) {
    return {
      starting: STARTING_PLAY_CHIPS,
      available,
      locked,
      wins,
      losses,
      label: 'Play chips',
    };
  }

  const normalized = wallet.toLowerCase();

  for (const bet of bets) {
    const isCreator = bet.creatorWallet.toLowerCase() === normalized;
    const isOpponent = !!bet.opponentWallet && bet.opponentWallet.toLowerCase() === normalized;
    if (!isCreator && !isOpponent) continue;

    if (bet.status === 'open' && isCreator) {
      locked += bet.amount;
      available -= bet.amount;
      continue;
    }

    if (bet.status === 'accepted' || bet.status === 'pending' || bet.status === 'disputed') {
      locked += bet.amount;
      available -= bet.amount;
      continue;
    }

    if (bet.status === 'settled') {
      const myOutcome = isCreator
        ? bet.outcome
        : bet.outcome === 'win'
          ? 'loss'
          : bet.outcome === 'loss'
            ? 'win'
            : bet.outcome;

      if (myOutcome === 'win') {
        wins += 1;
        available += bet.amount * (bet.odds - 1);
      } else if (myOutcome === 'loss') {
        losses += 1;
        available -= bet.amount;
      }
    }
  }

  return {
    starting: STARTING_PLAY_CHIPS,
    available: Math.max(0, Math.round(available)),
    locked: Math.max(0, Math.round(locked)),
    wins,
    losses,
    label: 'Play chips',
  };
}
