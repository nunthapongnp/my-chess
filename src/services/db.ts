import Dexie, { type Table } from 'dexie';
import type { AppSettings, MoveAnalysis, SavedGame } from '../types/chess';

const SETTINGS_STORAGE_KEY = 'my_chess_settings_v1';
const SEEDED_FLAG_KEY = 'my_chess_db_seeded_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  soundEnabled: true,
  defaultSkillLevel: 6,
  defaultTimeControlId: '10+0',
  defaultSide: 'white',
};

export const SAMPLE_OPERA_GAME_PGN = `[Event "Paris Opera"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

export const SAMPLE_TACTICAL_MINIATURE_PGN = `[Event "Italian Game Tactical Study"]
[Site "My Chess Library"]
[Date "2026.03.15"]
[White "Alexey"]
[Black "Stockfish Lvl 5"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2 Bxd2+ 8. Nbxd2 d5 9. exd5 Nxd5 10. Qb3 Nce7 11. O-O O-O 12. Rfe1 c6 13. Ne4 b6 14. Ne5 Bb7 15. Qh3 Nf4 16. Qg4 Nfd5 17. Ng5 1-0`;

class MyChessDatabase extends Dexie {
  games!: Table<SavedGame, string>;

  constructor() {
    super('MyChessDB');
    this.version(1).stores({
      games: 'id, source, date, whitePlayer, blackPlayer',
    });
  }
}

export const db = new MyChessDatabase();

export async function ensureSeededGames(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const alreadySeeded = window.localStorage.getItem(SEEDED_FLAG_KEY);
    if (alreadySeeded) return;

    const existingCount = await db.games.count();
    if (existingCount === 0) {
      await db.games.bulkPut([
        {
          id: 'seed-opera-1858',
          source: 'pgn',
          whitePlayer: 'Paul Morphy',
          blackPlayer: 'Duke Karl / Count Isouard',
          result: '1-0',
          pgn: SAMPLE_OPERA_GAME_PGN,
          date: '1858-11-02',
          timeControl: 'Classical',
        },
        {
          id: 'seed-italian-study',
          source: 'bot',
          whitePlayer: 'You',
          blackPlayer: 'Stockfish (Lvl 5)',
          result: '1-0',
          pgn: SAMPLE_TACTICAL_MINIATURE_PGN,
          date: '2026-03-15',
          timeControl: '10+0',
          skillLevel: 5,
        },
      ]);
    }
    window.localStorage.setItem(SEEDED_FLAG_KEY, 'true');
  } catch {
    // IndexedDB unavailable in restricted environments; continue gracefully
  }
}

export async function getAllGames(): Promise<SavedGame[]> {
  await ensureSeededGames();
  const games = await db.games.toArray();
  return games.sort((a, b) => b.date.localeCompare(a.date));
}

export async function getGameById(id: string): Promise<SavedGame | undefined> {
  return db.games.get(id);
}

export async function saveGame(game: SavedGame): Promise<string> {
  await db.games.put(game);
  return game.id;
}

export async function updateGameAnalysis(
  id: string,
  analysis: MoveAnalysis[]
): Promise<void> {
  await db.games.update(id, { analysis });
}

export async function deleteGame(id: string): Promise<void> {
  await db.games.delete(id);
}

export function getSettings(): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(partial: Partial<AppSettings>): AppSettings {
  const next = { ...getSettings(), ...partial };
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function downloadPgnFile(game: SavedGame): void {
  const safeWhite = game.whitePlayer.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeBlack = game.blackPlayer.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const filename = `${safeWhite}_vs_${safeBlack}_${game.date}.pgn`;

  const blob = new Blob([game.pgn], { type: 'application/x-chess-pgn;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
