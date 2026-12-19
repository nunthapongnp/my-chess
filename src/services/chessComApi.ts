import type { ExternalGameSummary, GameResult } from '../types/chess';

interface ChessComArchivesResponse {
  archives?: string[];
}

interface ChessComPlayer {
  username: string;
  rating?: number;
  result?: string;
}

interface ChessComGame {
  url?: string;
  pgn?: string;
  time_class?: string;
  end_time?: number;
  white?: ChessComPlayer;
  black?: ChessComPlayer;
}

interface ChessComGamesResponse {
  games?: ChessComGame[];
}

function mapChessComResult(whiteResult?: string, blackResult?: string): GameResult {
  if (whiteResult === 'win') return '1-0';
  if (blackResult === 'win') return '0-1';
  if (
    whiteResult &&
    ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'].includes(
      whiteResult
    )
  ) {
    return '1/2-1/2';
  }
  return '*';
}

export async function fetchChessComGames(
  username: string,
  limit = 20
): Promise<ExternalGameSummary[]> {
  const cleanUser = username.trim().toLowerCase();
  if (!cleanUser) {
    throw new Error('Please enter a Chess.com username.');
  }

  const archivesRes = await fetch(
    `https://api.chess.com/pub/player/${encodeURIComponent(cleanUser)}/games/archives`
  );

  if (archivesRes.status === 404) {
    throw new Error(`Chess.com player "${username.trim()}" was not found.`);
  }
  if (!archivesRes.ok) {
    throw new Error(`Chess.com API returned status ${archivesRes.status}.`);
  }

  const archivesData = (await archivesRes.json()) as ChessComArchivesResponse;
  const archives = archivesData.archives ?? [];
  if (archives.length === 0) {
    return [];
  }

  // Pull from most recent archives (up to 2 months) until we reach limit
  const collected: ExternalGameSummary[] = [];
  for (let i = archives.length - 1; i >= Math.max(0, archives.length - 2); i--) {
    const monthRes = await fetch(archives[i]);
    if (!monthRes.ok) continue;
    const monthData = (await monthRes.json()) as ChessComGamesResponse;
    const games = (monthData.games ?? []).slice().reverse();

    for (const game of games) {
      if (!game.pgn || !game.white || !game.black) continue;
      const dateIso = game.end_time
        ? new Date(game.end_time * 1000).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);

      collected.push({
        id: game.url || `chesscom-${game.end_time}-${collected.length}`,
        source: 'chess.com',
        whitePlayer: game.white.username,
        whiteRating: game.white.rating,
        blackPlayer: game.black.username,
        blackRating: game.black.rating,
        result: mapChessComResult(game.white.result, game.black.result),
        date: dateIso,
        timeClass: game.time_class
          ? game.time_class.charAt(0).toUpperCase() + game.time_class.slice(1)
          : 'Standard',
        pgn: game.pgn,
        url: game.url,
      });

      if (collected.length >= limit) {
        return collected;
      }
    }
  }

  return collected;
}
