import React, { useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import type { ExternalGameSummary, SavedGame } from '../../types/chess';
import { fetchChessComGames } from '../../services/chessComApi';
import { fetchLichessGames } from '../../services/lichessApi';
import { validateAndParseImport } from '../../utils/pgnParser';

type ImportTab = 'manual' | 'chesscom' | 'lichess';

const SAMPLE_OPERA_GAME_PGN = `[Event "Paris Opera"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

const SAMPLE_TACTIC_FEN =
  'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportGame: (game: SavedGame) => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  isOpen,
  onClose,
  onImportGame,
}) => {
  const [activeTab, setActiveTab] = useState<ImportTab>('manual');

  // Manual PGN / FEN state
  const [manualText, setManualText] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  // Chess.com state
  const [chessComUser, setChessComUser] = useState('');
  const [chessComGames, setChessComGames] = useState<ExternalGameSummary[]>([]);
  const [chessComLoading, setChessComLoading] = useState(false);
  const [chessComError, setChessComError] = useState<string | null>(null);
  const [chessComSearched, setChessComSearched] = useState(false);

  // Lichess state
  const [lichessUser, setLichessUser] = useState('');
  const [lichessGames, setLichessGames] = useState<ExternalGameSummary[]>([]);
  const [lichessLoading, setLichessLoading] = useState(false);
  const [lichessError, setLichessError] = useState<string | null>(null);
  const [lichessSearched, setLichessSearched] = useState(false);

  if (!isOpen) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const result = validateAndParseImport(manualText);
    if (!result.ok) {
      setManualError(result.error);
      return;
    }

    setManualError(null);
    const saved: SavedGame = {
      id: `pgn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      source: 'pgn',
      whitePlayer: result.whitePlayer,
      blackPlayer: result.blackPlayer,
      result: result.result,
      pgn: result.pgn,
      initialFen: result.initialFen,
      date: result.date,
    };

    onImportGame(saved);
    setManualText('');
    onClose();
  };

  const handleFetchChessCom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chessComUser.trim()) {
      setChessComError('Please enter a Chess.com username.');
      return;
    }
    setChessComLoading(true);
    setChessComError(null);
    setChessComSearched(true);
    try {
      const games = await fetchChessComGames(chessComUser, 20);
      setChessComGames(games);
    } catch (err) {
      setChessComGames([]);
      setChessComError(
        err instanceof Error ? err.message : 'Failed to fetch Chess.com games.'
      );
    } finally {
      setChessComLoading(false);
    }
  };

  const handleFetchLichess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lichessUser.trim()) {
      setLichessError('Please enter a Lichess username.');
      return;
    }
    setLichessLoading(true);
    setLichessError(null);
    setLichessSearched(true);
    try {
      const games = await fetchLichessGames(lichessUser, 20);
      setLichessGames(games);
    } catch (err) {
      setLichessGames([]);
      setLichessError(
        err instanceof Error ? err.message : 'Failed to fetch Lichess games.'
      );
    } finally {
      setLichessLoading(false);
    }
  };

  const handleSelectExternalGame = (ext: ExternalGameSummary) => {
    const parsed = validateAndParseImport(ext.pgn);
    const saved: SavedGame = {
      id: `${ext.source}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      source: ext.source,
      whitePlayer: ext.whitePlayer,
      blackPlayer: ext.blackPlayer,
      result: ext.result,
      pgn: ext.pgn,
      initialFen: parsed.ok ? parsed.initialFen : undefined,
      date: ext.date,
      timeControl: ext.timeClass,
    };
    onImportGame(saved);
    onClose();
  };

  const renderExternalList = (
    games: ExternalGameSummary[],
    loading: boolean,
    error: string | null,
    searched: boolean,
    platformLabel: string
  ) => {
    if (loading) {
      return (
        <div className="py-10 flex flex-col items-center justify-center gap-2 text-sm text-[#A8A298]">
          <Loader2 className="w-5 h-5 animate-spin text-[#C89B3C]" aria-hidden="true" />
          <span>Fetching recent games from {platformLabel}…</span>
        </div>
      );
    }
    if (error) {
      return (
        <div
          role="alert"
          className="mt-3 rounded-md bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-sm text-rose-300"
        >
          {error}
        </div>
      );
    }
    if (searched && games.length === 0) {
      return (
        <p className="py-8 text-center text-sm text-[#8E887E]">
          No recent public games found for this username.
        </p>
      );
    }
    if (games.length === 0) {
      return (
        <p className="py-8 text-center text-xs text-[#8E887E]">
          Enter a public {platformLabel} username to fetch up to 20 recent games and open them directly in Analyze mode.
        </p>
      );
    }

    return (
      <div className="mt-4 max-h-[300px] overflow-y-auto divide-y divide-white/[0.06] border border-white/[0.08] rounded-md bg-[#181613]">
        {games.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => handleSelectExternalGame(g)}
            className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.05] transition-colors"
          >
            <div className="min-w-0">
              <div className="text-sm font-medium text-[#F4F1EA] truncate">
                {g.whitePlayer}
                {g.whiteRating ? ` (${g.whiteRating})` : ''}{' '}
                <span className="text-[#7C766C]">vs</span> {g.blackPlayer}
                {g.blackRating ? ` (${g.blackRating})` : ''}
              </div>
              <div className="flex items-center gap-2 text-xs text-[#8E887E] mt-0.5">
                <span>{g.timeClass}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{g.date}</span>
              </div>
            </div>
            <div className="shrink-0 flex items-center gap-3">
              <span className="font-mono text-xs font-semibold tabular-nums text-[#E2B75B]">
                {g.result}
              </span>
              <span className="text-xs font-medium text-[#D6D0C4] underline underline-offset-4">
                Analyze
              </span>
            </div>
          </button>
        ))}
      </div>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-xl rounded-lg bg-[#211F1C] border border-white/10 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <h2
            id="import-modal-title"
            className="font-display text-lg font-semibold text-[#F4F1EA]"
          >
            Import Game or Position
          </h2>
          <button
            type="button"
            aria-label="Close import dialog"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#A8A298] hover:text-[#F4F1EA] hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Selector */}
        <div className="px-5 pt-4">
          <div
            role="tablist"
            aria-label="Import source"
            className="grid grid-cols-3 gap-1 p-1 rounded-md bg-[#161512] border border-white/[0.06]"
          >
            {(
              [
                { id: 'manual', label: 'PGN / FEN' },
                { id: 'chesscom', label: 'Chess.com' },
                { id: 'lichess', label: 'Lichess' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`py-2 px-3 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'bg-[#2B2824] text-[#F4F1EA]'
                    : 'text-[#A8A298] hover:text-[#F4F1EA]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="p-5">
          {activeTab === 'manual' && (
            <form onSubmit={handleManualSubmit} noValidate>
              <label
                htmlFor="manual-pgn-input"
                className="block text-xs font-medium text-[#D6D0C4] mb-2"
              >
                Paste PGN game notation or a FEN board string
              </label>
              <textarea
                id="manual-pgn-input"
                rows={7}
                value={manualText}
                onChange={(e) => {
                  setManualText(e.target.value);
                  if (manualError) setManualError(null);
                }}
                placeholder='e.g. 1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 ... or rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
                className="w-full rounded-md bg-[#161512] border border-white/10 px-3.5 py-2.5 font-mono text-xs text-[#F4F1EA] placeholder:text-[#6E685F] focus:outline-none focus:border-[#C89B3C]"
              />

              {manualError && (
                <p
                  role="alert"
                  className="mt-2 text-xs text-rose-400"
                >
                  {manualError}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 text-xs text-[#A8A298]">
                  <span>Try sample:</span>
                  <button
                    type="button"
                    onClick={() => {
                      setManualText(SAMPLE_OPERA_GAME_PGN);
                      setManualError(null);
                    }}
                    className="text-[#E2B75B] hover:underline whitespace-nowrap"
                  >
                    Opera Game PGN
                  </button>
                  <span aria-hidden="true" className="text-[#5C564D]">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setManualText(SAMPLE_TACTIC_FEN);
                      setManualError(null);
                    }}
                    className="text-[#E2B75B] hover:underline whitespace-nowrap"
                  >
                    Tactical FEN
                  </button>
                </div>

                <button
                  type="submit"
                  className="px-4 py-2 rounded-md bg-[#C89B3C] hover:bg-[#D9AC4C] text-[#161512] text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  Import &amp; Analyze
                </button>
              </div>
            </form>
          )}

          {activeTab === 'chesscom' && (
            <div>
              <form onSubmit={handleFetchChessCom} className="flex gap-2">
                <label htmlFor="chesscom-username" className="sr-only">
                  Chess.com Username
                </label>
                <input
                  id="chesscom-username"
                  type="text"
                  value={chessComUser}
                  onChange={(e) => setChessComUser(e.target.value)}
                  placeholder="Chess.com username (e.g. Hikaru)"
                  className="flex-1 rounded-md bg-[#161512] border border-white/10 px-3.5 py-2 text-sm text-[#F4F1EA] placeholder:text-[#6E685F] focus:outline-none focus:border-[#C89B3C]"
                />
                <button
                  type="submit"
                  disabled={chessComLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#C89B3C] hover:bg-[#D9AC4C] disabled:opacity-50 text-[#161512] text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <Search className="w-4 h-4" aria-hidden="true" />
                  <span>Fetch Games</span>
                </button>
              </form>
              {renderExternalList(
                chessComGames,
                chessComLoading,
                chessComError,
                chessComSearched,
                'Chess.com'
              )}
            </div>
          )}

          {activeTab === 'lichess' && (
            <div>
              <form onSubmit={handleFetchLichess} className="flex gap-2">
                <label htmlFor="lichess-username" className="sr-only">
                  Lichess Username
                </label>
                <input
                  id="lichess-username"
                  type="text"
                  value={lichessUser}
                  onChange={(e) => setLichessUser(e.target.value)}
                  placeholder="Lichess username (e.g. DrNykterstein)"
                  className="flex-1 rounded-md bg-[#161512] border border-white/10 px-3.5 py-2 text-sm text-[#F4F1EA] placeholder:text-[#6E685F] focus:outline-none focus:border-[#C89B3C]"
                />
                <button
                  type="submit"
                  disabled={lichessLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#C89B3C] hover:bg-[#D9AC4C] disabled:opacity-50 text-[#161512] text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <Search className="w-4 h-4" aria-hidden="true" />
                  <span>Fetch Games</span>
                </button>
              </form>
              {renderExternalList(
                lichessGames,
                lichessLoading,
                lichessError,
                lichessSearched,
                'Lichess'
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
