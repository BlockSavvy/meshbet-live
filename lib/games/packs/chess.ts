import type { GameDefinition, GameMove, GamePlayer } from '../types';

export type ChessColor = 'w' | 'b';
export type ChessPieceType = 'k' | 'q' | 'r' | 'b' | 'n' | 'p';
export interface ChessPiece {
  color: ChessColor;
  type: ChessPieceType;
}

export interface ChessState {
  board: Array<ChessPiece | null>;
  turn: ChessColor;
  players: { w: string; b: string };
  castling: { wK: boolean; wQ: boolean; bK: boolean; bQ: boolean };
  ep: number | null;
  halfmove: number;
  winner: ChessColor | 'draw' | null;
}

const FILES = 'abcdefgh';

function idx(file: number, rank: number): number {
  return rank * 8 + file;
}

function fileOf(square: number): number {
  return square % 8;
}

function rankOf(square: number): number {
  return Math.floor(square / 8);
}

function inBoard(file: number, rank: number): boolean {
  return file >= 0 && file < 8 && rank >= 0 && rank < 8;
}

function opponent(color: ChessColor): ChessColor {
  return color === 'w' ? 'b' : 'w';
}

function startBoard(): Array<ChessPiece | null> {
  const board: Array<ChessPiece | null> = Array(64).fill(null);
  const back: ChessPieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  for (let file = 0; file < 8; file += 1) {
    board[idx(file, 0)] = { color: 'w', type: back[file] };
    board[idx(file, 1)] = { color: 'w', type: 'p' };
    board[idx(file, 6)] = { color: 'b', type: 'p' };
    board[idx(file, 7)] = { color: 'b', type: back[file] };
  }
  return board;
}

function cloneState(state: ChessState): ChessState {
  return {
    ...state,
    board: state.board.map((piece) => (piece ? { ...piece } : null)),
    castling: { ...state.castling },
    players: { ...state.players },
  };
}

function findKing(board: Array<ChessPiece | null>, color: ChessColor): number {
  return board.findIndex((piece) => piece?.color === color && piece.type === 'k');
}

function isAttacked(board: Array<ChessPiece | null>, square: number, by: ChessColor): boolean {
  const file = fileOf(square);
  const rank = rankOf(square);

  const pawnDir = by === 'w' ? 1 : -1;
  for (const df of [-1, 1]) {
    const f = file + df;
    const r = rank - pawnDir;
    if (inBoard(f, r)) {
      const piece = board[idx(f, r)];
      if (piece?.color === by && piece.type === 'p') return true;
    }
  }

  const knight = [
    [1, 2], [1, -2], [-1, 2], [-1, -2], [2, 1], [2, -1], [-2, 1], [-2, -1],
  ];
  for (const [df, dr] of knight) {
    const f = file + df;
    const r = rank + dr;
    if (!inBoard(f, r)) continue;
    const piece = board[idx(f, r)];
    if (piece?.color === by && piece.type === 'n') return true;
  }

  const kingDeltas = [
    [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
  ];
  for (const [df, dr] of kingDeltas) {
    const f = file + df;
    const r = rank + dr;
    if (!inBoard(f, r)) continue;
    const piece = board[idx(f, r)];
    if (piece?.color === by && piece.type === 'k') return true;
  }

  const rays: Array<[number, number, ChessPieceType[]]> = [
    [1, 0, ['r', 'q']],
    [-1, 0, ['r', 'q']],
    [0, 1, ['r', 'q']],
    [0, -1, ['r', 'q']],
    [1, 1, ['b', 'q']],
    [1, -1, ['b', 'q']],
    [-1, 1, ['b', 'q']],
    [-1, -1, ['b', 'q']],
  ];
  for (const [df, dr, types] of rays) {
    let f = file + df;
    let r = rank + dr;
    while (inBoard(f, r)) {
      const piece = board[idx(f, r)];
      if (piece) {
        if (piece.color === by && types.includes(piece.type)) return true;
        break;
      }
      f += df;
      r += dr;
    }
  }
  return false;
}

function inCheck(board: Array<ChessPiece | null>, color: ChessColor): boolean {
  const king = findKing(board, color);
  return king >= 0 && isAttacked(board, king, opponent(color));
}

function pushSlide(
  board: Array<ChessPiece | null>,
  from: number,
  df: number,
  dr: number,
  color: ChessColor,
  out: Array<{ from: number; to: number }>
) {
  let f = fileOf(from) + df;
  let r = rankOf(from) + dr;
  while (inBoard(f, r)) {
    const to = idx(f, r);
    const target = board[to];
    if (!target) {
      out.push({ from, to });
    } else {
      if (target.color !== color) out.push({ from, to });
      break;
    }
    f += df;
    r += dr;
  }
}

function pseudoMoves(state: ChessState, from: number): Array<{ from: number; to: number; promotion?: ChessPieceType; castle?: 'K' | 'Q'; ep?: boolean }> {
  const piece = state.board[from];
  if (!piece) return [];
  const moves: Array<{ from: number; to: number; promotion?: ChessPieceType; castle?: 'K' | 'Q'; ep?: boolean }> = [];
  const file = fileOf(from);
  const rank = rankOf(from);

  if (piece.type === 'p') {
    const dir = piece.color === 'w' ? 1 : -1;
    const startRank = piece.color === 'w' ? 1 : 6;
    const promoRank = piece.color === 'w' ? 7 : 0;
    const one = rank + dir;
    if (inBoard(file, one) && !state.board[idx(file, one)]) {
      const to = idx(file, one);
      if (one === promoRank) {
        for (const promotion of ['q', 'r', 'b', 'n'] as ChessPieceType[]) moves.push({ from, to, promotion });
      } else {
        moves.push({ from, to });
        const two = rank + dir * 2;
        if (rank === startRank && !state.board[idx(file, two)]) moves.push({ from, to: idx(file, two) });
      }
    }
    for (const df of [-1, 1]) {
      const f = file + df;
      const r = rank + dir;
      if (!inBoard(f, r)) continue;
      const to = idx(f, r);
      const target = state.board[to];
      if (target && target.color !== piece.color) {
        if (r === promoRank) {
          for (const promotion of ['q', 'r', 'b', 'n'] as ChessPieceType[]) moves.push({ from, to, promotion });
        } else {
          moves.push({ from, to });
        }
      } else if (state.ep === to) {
        moves.push({ from, to, ep: true });
      }
    }
  }

  if (piece.type === 'n') {
    for (const [df, dr] of [[1, 2], [1, -2], [-1, 2], [-1, -2], [2, 1], [2, -1], [-2, 1], [-2, -1]]) {
      const f = file + df;
      const r = rank + dr;
      if (!inBoard(f, r)) continue;
      const to = idx(f, r);
      const target = state.board[to];
      if (!target || target.color !== piece.color) moves.push({ from, to });
    }
  }

  if (piece.type === 'k') {
    for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const f = file + df;
      const r = rank + dr;
      if (!inBoard(f, r)) continue;
      const to = idx(f, r);
      const target = state.board[to];
      if (!target || target.color !== piece.color) moves.push({ from, to });
    }
    const home = piece.color === 'w' ? 0 : 7;
    if (rank === home && file === 4 && !inCheck(state.board, piece.color)) {
      const kingside = piece.color === 'w' ? state.castling.wK : state.castling.bK;
      const queenside = piece.color === 'w' ? state.castling.wQ : state.castling.bQ;
      if (
        kingside &&
        !state.board[idx(5, home)] &&
        !state.board[idx(6, home)] &&
        !isAttacked(state.board, idx(5, home), opponent(piece.color)) &&
        !isAttacked(state.board, idx(6, home), opponent(piece.color))
      ) {
        moves.push({ from, to: idx(6, home), castle: 'K' });
      }
      if (
        queenside &&
        !state.board[idx(3, home)] &&
        !state.board[idx(2, home)] &&
        !state.board[idx(1, home)] &&
        !isAttacked(state.board, idx(3, home), opponent(piece.color)) &&
        !isAttacked(state.board, idx(2, home), opponent(piece.color))
      ) {
        moves.push({ from, to: idx(2, home), castle: 'Q' });
      }
    }
  }

  if (piece.type === 'r' || piece.type === 'q') {
    for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) pushSlide(state.board, from, df, dr, piece.color, moves);
  }
  if (piece.type === 'b' || piece.type === 'q') {
    for (const [df, dr] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) pushSlide(state.board, from, df, dr, piece.color, moves);
  }

  return moves;
}

function applyPseudo(state: ChessState, move: { from: number; to: number; promotion?: ChessPieceType; castle?: 'K' | 'Q'; ep?: boolean }): ChessState {
  const next = cloneState(state);
  const piece = next.board[move.from]!;
  next.board[move.from] = null;
  if (move.ep) {
    const captureRank = piece.color === 'w' ? rankOf(move.to) - 1 : rankOf(move.to) + 1;
    next.board[idx(fileOf(move.to), captureRank)] = null;
  }
  next.board[move.to] = move.promotion ? { color: piece.color, type: move.promotion } : piece;
  if (move.castle === 'K') {
    const rank = piece.color === 'w' ? 0 : 7;
    next.board[idx(5, rank)] = next.board[idx(7, rank)];
    next.board[idx(7, rank)] = null;
  }
  if (move.castle === 'Q') {
    const rank = piece.color === 'w' ? 0 : 7;
    next.board[idx(3, rank)] = next.board[idx(0, rank)];
    next.board[idx(0, rank)] = null;
  }

  if (piece.type === 'k') {
    if (piece.color === 'w') {
      next.castling.wK = false;
      next.castling.wQ = false;
    } else {
      next.castling.bK = false;
      next.castling.bQ = false;
    }
  }
  if (piece.type === 'r') {
    if (move.from === 0) next.castling.wQ = false;
    if (move.from === 7) next.castling.wK = false;
    if (move.from === 56) next.castling.bQ = false;
    if (move.from === 63) next.castling.bK = false;
  }
  if (move.to === 0) next.castling.wQ = false;
  if (move.to === 7) next.castling.wK = false;
  if (move.to === 56) next.castling.bQ = false;
  if (move.to === 63) next.castling.bK = false;

  next.ep = piece.type === 'p' && Math.abs(rankOf(move.to) - rankOf(move.from)) === 2
    ? idx(fileOf(move.from), (rankOf(move.from) + rankOf(move.to)) / 2)
    : null;
  next.turn = opponent(state.turn);
  return next;
}

export function legalMoves(state: ChessState, from?: number): Array<{ from: number; to: number; promotion?: ChessPieceType }> {
  const squares = from == null ? state.board.map((_, index) => index) : [from];
  const legal: Array<{ from: number; to: number; promotion?: ChessPieceType }> = [];
  for (const square of squares) {
    const piece = state.board[square];
    if (!piece || piece.color !== state.turn) continue;
    for (const move of pseudoMoves(state, square)) {
      const next = applyPseudo(state, move);
      if (!inCheck(next.board, piece.color)) {
        legal.push({ from: move.from, to: move.to, promotion: move.promotion });
      }
    }
  }
  return legal;
}

function evaluateTerminal(state: ChessState): ChessState {
  const moves = legalMoves(state);
  if (moves.length > 0) {
    state.winner = null;
    return state;
  }
  state.winner = inCheck(state.board, state.turn) ? opponent(state.turn) : 'draw';
  return state;
}

export function squareName(square: number): string {
  return `${FILES[fileOf(square)]}${rankOf(square) + 1}`;
}

export function parseSquare(name: string): number {
  const file = FILES.indexOf(name[0]);
  const rank = Number(name[1]) - 1;
  return idx(file, rank);
}

export const chessGame: GameDefinition<ChessState> = {
  id: 'chess',
  name: 'Chess',
  blurb: 'Classic chess with legal-move checks, castling, and promotion.',
  minPlayers: 2,
  maxPlayers: 2,
  createState(players: GamePlayer[]) {
    return {
      board: startBoard(),
      turn: 'w',
      players: { w: players[0].id, b: players[1].id },
      castling: { wK: true, wQ: true, bK: true, bQ: true },
      ep: null,
      halfmove: 0,
      winner: null,
    };
  },
  currentPlayerId(state) {
    if (state.winner) return null;
    return state.players[state.turn];
  },
  isLegalMove(state, move) {
    if (move.type !== 'chess.move') return false;
    const from = Number(move.payload.from);
    const to = Number(move.payload.to);
    const promotion = move.payload.promotion as ChessPieceType | undefined;
    return legalMoves(state).some((item) => {
      if (item.from !== from || item.to !== to) return false;
      if (!item.promotion && !promotion) return true;
      return (item.promotion ?? 'q') === (promotion ?? 'q');
    });
  },
  applyMove(state, move) {
    const from = Number(move.payload.from);
    const to = Number(move.payload.to);
    const promotion = (move.payload.promotion as ChessPieceType | undefined) ?? undefined;
    const match = pseudoMoves(state, from).find((item) => item.to === to && (item.promotion ?? undefined) === (promotion ?? item.promotion));
    if (!match) return state;
    return evaluateTerminal(applyPseudo(state, match));
  },
  isTerminal(state) {
    return state.winner != null;
  },
  winnerIds(state) {
    if (!state.winner || state.winner === 'draw') return [];
    return [state.players[state.winner]];
  },
  botMove(state, botId) {
    if (state.players[state.turn] !== botId) return null;
    const moves = legalMoves(state);
    if (moves.length === 0) return null;
    const captures = moves.filter((move) => state.board[move.to]);
    const choice = captures[0] ?? moves[Math.floor(Math.random() * moves.length)];
    return {
      playerId: botId,
      type: 'chess.move',
      payload: { from: choice.from, to: choice.to, promotion: choice.promotion },
    };
  },
};
