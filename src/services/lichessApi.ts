import type { ExternalGameSummary, GameResult } from '../types/chess';

interface LichessPlayerSlot {
  user?: {
    name?: string;
    id?: string;
  };
  rating?: number;
  aiLevel?: number;
}

interface LichessNdjsonGame {
  id: string;
  speed?: string;
  createdAt?: number;
  winner?: 'white' | 'black';
  status?: string;
  pgn?: string;
  moves?: string;
  players?: {
    white?: LichessPlayerSlot;
    black?: LichessPlayerSlot;
  };
}

function mapLichessResult(winner?: 'white' | 'black', status?: string): GameResult {
  if (winner === 'white') return '1-0';
  if (winner === 'black') return '0-1';
  if (status && ['draw', 'stalemate', 'fiftyMoves', 'threefoldRepetition', 'insufficientMaterial'].includes(status)) {
    return '1/2-1/2';
  }
  return '*';
}

function buildFallbackPgn(game: LichessNdjsonGame, white: string, black: string, result: GameResult, date: string): string {
  if (game.pgn && game.pgn.trim()) return game.pgn.trim();
  const moves = (game.moves ?? '').trim().split(/\s+/).filter(Boolean);
  const formattedMoves: string[] = [];
  for (let i = 0; i < moves.length; i++) {
    if (i % 2 === 0) {
      formattedMoves.push(`${Math.floor(i / 2) + 1}. ${moves[i]}`);
    } else {
      formattedMoves.push(moves[i]);
    }
  }
  return [
    `[Event "Lichess ${game.speed ?? 'Game'}"]`,
    `[Site "https://lichess.org/${game.id}"]`,
    `[Date "${date.replace(/-/g, '.')}"]`,
    `[White "${white}"]`,
    `[Black "${black}"]`,
    `[Result "${result}"]`,
    '',
    `${formattedMoves.join(' ')} ${result}`,
  ].join('\n');
}

export async function fetchLichessGames(
  username: string,
  max = 20
): Promise<ExternalGameSummary[]> {
  const cleanUser = username.trim();
  if (!cleanUser) {
    throw new Error('Please enter a Lichess username.');
  }

  const res = await fetch(
    `https://lichess.org/api/games/user/${encodeURIComponent(cleanUser)}?max=${max}&pgnInJson=true&clocks=false&evals=false`,
    {
      headers: {
        Accept: 'application/x-ndjson',
      },
    }
  );

  if (res.status === 404) {
    throw new Error(`Lichess player "${cleanUser}" was not found.`);
  }
  if (!res.ok) {
    throw new Error(`Lichess API returned status ${res.status}.`);
  }

  const text = await res.text();
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const games: ExternalGameSummary[] = [];

  for (const line of lines) {
    try {
      const parsed = JSON.parse(line) as LichessNdjsonGame;
      const whiteName =
        parsed.players?.white?.user?.name ||
        (parsed.players?.white?.aiLevel ? `Stockfish AI Lvl ${parsed.players.white.aiLevel}` : 'Anonymous');
      const blackName =
        parsed.players?.black?.user?.name ||
        (parsed.players?.black?.aiLevel ? `Stockfish AI Lvl ${parsed.players.black.aiLevel}` : 'Anonymous');

      const result = mapLichessResult(parsed.winner, parsed.status);
      const date = parsed.createdAt
        ? new Date(parsed.createdAt).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);

      const pgn = buildFallbackPgn(parsed, whiteName, blackName, result, date);

      games.push({
        id: `lichess-${parsed.id}`,
        source: 'lichess',
        whitePlayer: whiteName,
        whiteRating: parsed.players?.white?.rating,
        blackPlayer: blackName,
        blackRating: parsed.players?.black?.rating,
        result,
        date,
        timeClass: parsed.speed
          ? parsed.speed.charAt(0).toUpperCase() + parsed.speed.slice(1)
          : 'Standard',
        pgn,
        url: `https://lichess.org/${parsed.id}`,
      });
    } catch {
      // Skip malformed ndjson line
    }
  }

  return games;
}
