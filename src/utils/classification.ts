import type {
  ClassificationCounts,
  EngineEval,
  MoveAnalysis,
  MoveClassification,
  SideAccuracySummary,
} from '../types/chess';

export interface ClassificationMeta {
  key: MoveClassification;
  label: string;
  symbol: string;
  color: string;
  bgClass: string;
  textClass: string;
}

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  best: {
    key: 'best',
    label: 'Best',
    symbol: '★',
    color: '#34D399',
    bgClass: 'bg-emerald-500/20',
    textClass: 'text-emerald-400',
  },
  good: {
    key: 'good',
    label: 'Good',
    symbol: '✓',
    color: '#60A5FA',
    bgClass: 'bg-sky-500/20',
    textClass: 'text-sky-400',
  },
  inaccuracy: {
    key: 'inaccuracy',
    label: 'Inaccuracy',
    symbol: '?!',
    color: '#FBBF24',
    bgClass: 'bg-amber-400/20',
    textClass: 'text-amber-300',
  },
  mistake: {
    key: 'mistake',
    label: 'Mistake',
    symbol: '?',
    color: '#FB923C',
    bgClass: 'bg-orange-500/20',
    textClass: 'text-orange-400',
  },
  blunder: {
    key: 'blunder',
    label: 'Blunder',
    symbol: '??',
    color: '#F87171',
    bgClass: 'bg-rose-500/20',
    textClass: 'text-rose-400',
  },
};

/**
 * Converts centipawn evaluation (White perspective) to White's winning probability (0..100).
 * Uses the Lichess logistic calibration curve.
 */
export function cpToWinProbability(cp: number): number {
  const clamped = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Converts evalScore / mateIn (White perspective) into White's winning probability (0..100).
 */
export function evalToWinProbability(
  evalScore: number | null,
  mateIn: number | null
): number {
  if (mateIn !== null) {
    if (mateIn > 0) return 100;
    if (mateIn < 0) return 0;
    return 50;
  }
  if (evalScore === null) return 50;
  return cpToWinProbability(evalScore);
}

/**
 * Computes White's percentage height/width for the Eval Bar (clamped 4..96 except forced mate).
 */
export function evalToBarPercent(
  evalScore: number | null,
  mateIn: number | null
): number {
  if (mateIn !== null) {
    if (mateIn > 0) return 100;
    if (mateIn < 0) return 0;
  }
  const winProb = evalToWinProbability(evalScore, mateIn);
  return Math.max(4, Math.min(96, winProb));
}

/**
 * Formats centipawn or mate score into compact chess notation (e.g. "+1.4", "-0.6", "M3", "-M2").
 */
export function formatEval(
  evalScore: number | null,
  mateIn: number | null
): string {
  if (mateIn !== null) {
    const absMate = Math.abs(mateIn);
    if (absMate === 0) return '0-1';
    return mateIn > 0 ? `M${absMate}` : `-M${absMate}`;
  }
  if (evalScore === null) return '0.0';
  const pawns = evalScore / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(1)}`;
}

/**
 * Classifies a played move based on win-probability drop from the mover's perspective.
 */
export function classifyMove(
  prevEval: { evalScore: number | null; mateIn: number | null },
  currEval: { evalScore: number | null; mateIn: number | null },
  moverColor: 'w' | 'b',
  playedUci: string,
  bestMoveUci: string
): MoveClassification {
  const normalizedPlayed = playedUci.trim().toLowerCase();
  const normalizedBest = bestMoveUci.trim().toLowerCase();

  if (normalizedBest && normalizedPlayed === normalizedBest) {
    return 'best';
  }

  const prevWhiteWin = evalToWinProbability(prevEval.evalScore, prevEval.mateIn);
  const currWhiteWin = evalToWinProbability(currEval.evalScore, currEval.mateIn);

  const prevMoverWin = moverColor === 'w' ? prevWhiteWin : 100 - prevWhiteWin;
  const currMoverWin = moverColor === 'w' ? currWhiteWin : 100 - currWhiteWin;

  const winDrop = Math.max(0, prevMoverWin - currMoverWin);

  if (winDrop <= 2.0) return 'best';
  if (winDrop <= 6.0) return 'good';
  if (winDrop <= 12.0) return 'inaccuracy';
  if (winDrop <= 22.0) return 'mistake';
  return 'blunder';
}

/**
 * Computes per-move accuracy (0..100) using Lichess exponential win-loss decay.
 */
export function moveAccuracyFromWinDrop(winDrop: number): number {
  const clampedDrop = Math.max(0, winDrop);
  const acc = 103.1668 * Math.exp(-0.04354 * clampedDrop) - 3.1669;
  return Math.max(0, Math.min(100, acc));
}

/**
 * Aggregates White and Black accuracy percentages and move classification counts.
 */
export function summarizeGameAnalysis(analyses: MoveAnalysis[]): {
  white: SideAccuracySummary;
  black: SideAccuracySummary;
} {
  const emptyCounts = (): ClassificationCounts => ({
    best: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  });

  const whiteCounts = emptyCounts();
  const blackCounts = emptyCounts();
  const whiteAccs: number[] = [];
  const blackAccs: number[] = [];

  for (let i = 1; i < analyses.length; i++) {
    const prev = analyses[i - 1];
    const curr = analyses[i];
    const moverColor: 'w' | 'b' = curr.ply % 2 === 1 ? 'w' : 'b';

    const prevW = evalToWinProbability(prev.evalScore, prev.mateIn);
    const currW = evalToWinProbability(curr.evalScore, curr.mateIn);
    const drop =
      moverColor === 'w'
        ? Math.max(0, prevW - currW)
        : Math.max(0, 100 - prevW - (100 - currW));

    const acc = moveAccuracyFromWinDrop(drop);
    const cls = curr.classification ?? 'good';

    if (moverColor === 'w') {
      whiteAccs.push(acc);
      whiteCounts[cls]++;
    } else {
      blackAccs.push(acc);
      blackCounts[cls]++;
    }
  }

  const avg = (arr: number[]): number =>
    arr.length === 0
      ? 0
      : Math.round((arr.reduce((sum, n) => sum + n, 0) / arr.length) * 10) / 10;

  return {
    white: { accuracy: avg(whiteAccs), counts: whiteCounts },
    black: { accuracy: avg(blackAccs), counts: blackCounts },
  };
}

/**
 * Maps Stockfish Skill Level (1..20) to an approximate Elo rating (800..3000).
 */
export function skillLevelToElo(level: number): number {
  const clamped = Math.max(1, Math.min(20, Math.round(level)));
  return Math.round(800 + ((clamped - 1) / 19) * 2200);
}

/**
 * Parses a UCI "info" output line into White-perspective EngineEval.
 * Returns null if the line does not carry a score.
 */
export function parseUciInfoLine(
  line: string,
  sideToMove: 'w' | 'b'
): EngineEval | null {
  if (!line.startsWith('info ') || !line.includes(' score ')) {
    return null;
  }

  // Ignore upperbound/lowerbound partial Aspiration Window scores if needed?
  // Keep them only if no exact score, or skip bound lines to prevent jumpy eval bar.
  if (line.includes(' lowerbound') || line.includes(' upperbound')) {
    return null;
  }

  const depthMatch = line.match(/\bdepth\s+(\d+)/);
  const cpMatch = line.match(/\bscore\s+cp\s+(-?\d+)/);
  const mateMatch = line.match(/\bscore\s+mate\s+(-?\d+)/);
  const pvMatch = line.match(/\bpv\s+([a-h][1-8][a-h][1-8][qrbn]?(?:\s+[a-h][1-8][a-h][1-8][qrbn]?)*)/);

  if (!cpMatch && !mateMatch) {
    return null;
  }

  const sign = sideToMove === 'w' ? 1 : -1;
  const depth = depthMatch ? parseInt(depthMatch[1], 10) : 0;
  const evalScore = cpMatch ? parseInt(cpMatch[1], 10) * sign : null;
  const mateIn = mateMatch ? parseInt(mateMatch[1], 10) * sign : null;
  const pv = pvMatch ? pvMatch[1].trim().split(/\s+/) : [];
  const bestMoveUci = pv[0] ?? '';

  return {
    depth,
    evalScore,
    mateIn,
    bestMoveUci,
    pv,
  };
}

/**
 * Clamps an eval score for smooth plotting on the Recharts evaluation graph (-10..+10 pawns).
 */
export function evalToGraphValue(
  evalScore: number | null,
  mateIn: number | null
): number {
  if (mateIn !== null) {
    return mateIn > 0 ? 10 : -10;
  }
  if (evalScore === null) return 0;
  const pawns = evalScore / 100;
  return Math.max(-10, Math.min(10, Math.round(pawns * 100) / 100));
}
