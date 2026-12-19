export type MoveClassification =
  | 'best'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export interface MoveAnalysis {
  ply: number;
  fen: string;
  moveSan: string;
  moveUci: string;
  evalScore: number | null; // Centipawns from White's perspective (+ = White better)
  mateIn: number | null; // Positive = White mates in N, Negative = Black mates in N
  bestMoveUci: string;
  classification?: MoveClassification;
}

export type GameSource = 'bot' | 'pgn' | 'chess.com' | 'lichess';
export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

export interface SavedGame {
  id: string;
  source: GameSource;
  whitePlayer: string;
  blackPlayer: string;
  result: GameResult;
  pgn: string;
  date: string;
  initialFen?: string;
  timeControl?: string;
  skillLevel?: number;
  analysis?: MoveAnalysis[];
}

export interface EngineEval {
  depth: number;
  evalScore: number | null; // White perspective centipawns
  mateIn: number | null; // White perspective mate in N
  bestMoveUci: string;
  pv: string[];
}

export interface ParsedPly {
  ply: number;
  fen: string;
  moveSan: string;
  moveUci: string;
  from: string;
  to: string;
  color: 'w' | 'b';
  moveNumber: number;
}

export type PlayerSideChoice = 'white' | 'black' | 'random';

export interface TimeControlOption {
  id: string;
  label: string;
  initialSeconds: number; // 0 = unlimited
  incrementSeconds: number;
}

export interface GameOverInfo {
  result: GameResult;
  winner: 'w' | 'b' | 'draw';
  reason: string;
  playerOutcome: 'win' | 'loss' | 'draw';
}

export interface ExternalGameSummary {
  id: string;
  source: 'chess.com' | 'lichess';
  whitePlayer: string;
  whiteRating?: number;
  blackPlayer: string;
  blackRating?: number;
  result: GameResult;
  date: string;
  timeClass: string;
  pgn: string;
  url?: string;
}

export interface AppSettings {
  soundEnabled: boolean;
  defaultSkillLevel: number;
  defaultTimeControlId: string;
  defaultSide: PlayerSideChoice;
}

export interface ClassificationCounts {
  best: number;
  good: number;
  inaccuracy: number;
  mistake: number;
  blunder: number;
}

export interface SideAccuracySummary {
  accuracy: number;
  counts: ClassificationCounts;
}
