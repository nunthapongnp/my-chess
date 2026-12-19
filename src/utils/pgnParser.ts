import { Chess } from 'chess.js';
import type { GameResult, ParsedPly } from '../types/chess';

export interface ParsedImportResult {
  ok: true;
  kind: 'pgn' | 'fen';
  pgn: string;
  initialFen: string;
  whitePlayer: string;
  blackPlayer: string;
  result: GameResult;
  date: string;
  plies: ParsedPly[];
}

export interface ParsedImportError {
  ok: false;
  error: string;
}

export const STARTING_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/**
 * Detects whether a trimmed string looks like a FEN position.
 */
export function looksLikeFen(input: string): boolean {
  const trimmed = input.trim();
  if (trimmed.includes('\n')) return false;
  const parts = trimmed.split(/\s+/);
  if (parts.length < 4 || parts.length > 6) return false;
  const ranks = parts[0].split('/');
  return ranks.length === 8 && (parts[1] === 'w' || parts[1] === 'b');
}

/**
 * Extracts a complete move-by-move timeline (ply 0 = initial position) from a PGN or FEN.
 */
export function extractGameTimeline(
  pgn: string,
  initialFen?: string
): {
  initialFen: string;
  plies: ParsedPly[];
  headers: Record<string, string>;
} {
  const loader = new Chess();
  const trimmedPgn = pgn.trim();

  if (trimmedPgn) {
    loader.loadPgn(trimmedPgn);
  } else if (initialFen) {
    loader.load(initialFen);
  }

  const rawHeaders = loader.header();
  const headers: Record<string, string> = {};
  for (const [key, val] of Object.entries(rawHeaders)) {
    if (typeof val === 'string') {
      headers[key] = val;
    }
  }

  const startFen = headers.FEN || initialFen || STARTING_FEN;
  const history = loader.history({ verbose: true });

  const replay = new Chess();
  if (startFen !== STARTING_FEN) {
    replay.load(startFen);
  }

  const plies: ParsedPly[] = [
    {
      ply: 0,
      fen: replay.fen(),
      moveSan: 'Start',
      moveUci: '',
      from: '',
      to: '',
      color: replay.turn(),
      moveNumber: 0,
    },
  ];

  history.forEach((move, idx) => {
    replay.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion,
    });
    const ply = idx + 1;
    const moveNumber = Math.floor(idx / 2) + 1;
    plies.push({
      ply,
      fen: replay.fen(),
      moveSan: move.san,
      moveUci: `${move.from}${move.to}${move.promotion ?? ''}`,
      from: move.from,
      to: move.to,
      color: move.color,
      moveNumber,
    });
  });

  return { initialFen: startFen, plies, headers };
}

/**
 * Strictly validates and parses user-pasted PGN or FEN input.
 */
export function validateAndParseImport(
  rawInput: string
): ParsedImportResult | ParsedImportError {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Please enter a valid PGN game or FEN position string.',
    };
  }

  // Try FEN first if it matches FEN shape
  if (looksLikeFen(trimmed)) {
    try {
      const chess = new Chess();
      chess.load(trimmed);
      const normalizedFen = chess.fen();
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
      const pgn = buildGamePgn([], {
        Event: 'FEN Analysis',
        Site: 'My Chess',
        Date: today,
        White: 'White',
        Black: 'Black',
        Result: '*',
        SetUp: '1',
        FEN: normalizedFen,
      });

      return {
        ok: true,
        kind: 'fen',
        pgn,
        initialFen: normalizedFen,
        whitePlayer: 'White',
        blackPlayer: 'Black',
        result: '*',
        date: new Date().toISOString().slice(0, 10),
        plies: [
          {
            ply: 0,
            fen: normalizedFen,
            moveSan: 'Start',
            moveUci: '',
            from: '',
            to: '',
            color: chess.turn(),
            moveNumber: 0,
          },
        ],
      };
    } catch {
      return {
        ok: false,
        error: 'Invalid FEN string. Check piece placement, side to move, and castling fields.',
      };
    }
  }

  // Try parsing as PGN
  try {
    const chess = new Chess();
    chess.loadPgn(trimmed);
    const history = chess.history();
    const rawHeaders = chess.header();

    // Reject arbitrary non-chess text that parsed with 0 moves and no FEN header
    if (history.length === 0 && !rawHeaders.FEN) {
      return {
        ok: false,
        error: 'Could not find valid chess moves or a FEN position in your input.',
      };
    }

    const { initialFen, plies, headers } = extractGameTimeline(trimmed);
    const resultCandidate = headers.Result;
    let result: GameResult =
      resultCandidate === '1-0' ||
      resultCandidate === '0-1' ||
      resultCandidate === '1/2-1/2' ||
      resultCandidate === '*'
        ? resultCandidate
        : '*';

    if (result === '*') {
      if (chess.isCheckmate()) {
        result = chess.turn() === 'w' ? '0-1' : '1-0';
      } else if (chess.isDraw()) {
        result = '1/2-1/2';
      }
    }

    const cleanPlayer = (val: string | undefined, fallback: string): string => {
      const s = val?.trim();
      if (!s || s === '?' || s === '??') return fallback;
      return s;
    };

    const dateRaw = headers.Date || headers.UTCDate || '';
    const normalizedDate = /^\d{4}\.\d{2}\.\d{2}$/.test(dateRaw)
      ? dateRaw.replace(/\./g, '-')
      : new Date().toISOString().slice(0, 10);

    return {
      ok: true,
      kind: 'pgn',
      pgn: trimmed,
      initialFen,
      whitePlayer: cleanPlayer(headers.White, 'White'),
      blackPlayer: cleanPlayer(headers.Black, 'Black'),
      result,
      date: normalizedDate,
      plies,
    };
  } catch (err) {
    const msg =
      err instanceof Error && err.message
        ? err.message
        : 'Malformed PGN notation.';
    return {
      ok: false,
      error: `Invalid PGN: ${msg}`,
    };
  }
}

/**
 * Constructs a clean, standards-compliant PGN string from moves and headers.
 */
export function buildGamePgn(
  movesSan: string[],
  headers: Record<string, string>
): string {
  const headerLines = Object.entries(headers)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([key, value]) => `[${key} "${value.replace(/"/g, '\\"')}"]`);

  const moveTokens: string[] = [];
  for (let i = 0; i < movesSan.length; i++) {
    if (i % 2 === 0) {
      moveTokens.push(`${Math.floor(i / 2) + 1}. ${movesSan[i]}`);
    } else {
      moveTokens.push(movesSan[i]);
    }
  }

  const result = headers.Result || '*';
  const body =
    moveTokens.length > 0 ? `${moveTokens.join(' ')} ${result}` : result;

  return `${headerLines.join('\n')}\n\n${body}`;
}

export interface MaterialBalance {
  capturedByWhite: string[]; // black pieces captured by white (q, r, b, n, p)
  capturedByBlack: string[]; // white pieces captured by black (q, r, b, n, p)
  whiteAdvantage: number; // positive = white ahead, negative = black ahead
}

const STARTING_COUNTS: Record<string, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

const PIECE_VALUES: Record<string, number> = {
  q: 9,
  r: 5,
  b: 3,
  n: 3,
  p: 1,
};

const DISPLAY_ORDER = ['q', 'r', 'b', 'n', 'p'] as const;

/**
 * Computes captured pieces and material advantage from any FEN string.
 */
export function computeMaterialBalance(fen: string): MaterialBalance {
  const placement = fen.split(' ')[0] ?? '';
  const whiteOnBoard: Record<string, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  const blackOnBoard: Record<string, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };

  for (const ch of placement) {
    const lower = ch.toLowerCase();
    if (!(lower in STARTING_COUNTS)) continue;
    if (ch === ch.toUpperCase()) {
      whiteOnBoard[lower]++;
    } else {
      blackOnBoard[lower]++;
    }
  }

  const capturedByWhite: string[] = [];
  const capturedByBlack: string[] = [];
  let whiteScore = 0;
  let blackScore = 0;

  for (const piece of DISPLAY_ORDER) {
    whiteScore += whiteOnBoard[piece] * PIECE_VALUES[piece];
    blackScore += blackOnBoard[piece] * PIECE_VALUES[piece];

    const missingBlack = Math.max(0, STARTING_COUNTS[piece] - blackOnBoard[piece]);
    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(piece);

    const missingWhite = Math.max(0, STARTING_COUNTS[piece] - whiteOnBoard[piece]);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(piece);
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: whiteScore - blackScore,
  };
}

/**
 * Formats seconds into mm:ss (or m:ss.d under 10 seconds).
 */
export function formatClockTime(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  if (clamped < 10 && clamped > 0) {
    const totalTenths = Math.floor(clamped * 10 + 1e-6);
    const secs = Math.floor(totalTenths / 10);
    const tenths = totalTenths % 10;
    return `0:${secs.toString().padStart(2, '0')}.${tenths}`;
  }
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Triggers a client-side .pgn file download for the active session game.
 */
export function downloadPgnFile(game: {
  whitePlayer: string;
  blackPlayer: string;
  date: string;
  pgn: string;
}): void {
  const safeWhite = game.whitePlayer.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeBlack = game.blackPlayer.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const filename = `${safeWhite}_vs_${safeBlack}_${game.date}.pgn`;

  const blob = new Blob([game.pgn], {
    type: 'application/x-chess-pgn;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

