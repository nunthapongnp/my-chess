import React, { useMemo, useState } from 'react';
import { BarChart2, Download, Search, Trash2, Upload } from 'lucide-react';
import type { GameSource, SavedGame } from '../types/chess';
import { downloadPgnFile } from '../services/db';

interface HistoryPageProps {
  games: SavedGame[];
  loading: boolean;
  onAnalyzeGame: (game: SavedGame) => void;
  onDeleteGame: (id: string) => void;
  onStartPlay: () => void;
  onOpenImport: () => void;
}

type SourceFilter = 'all' | GameSource;

const SOURCE_LABELS: Record<GameSource, string> = {
  bot: 'Stockfish Bot',
  pgn: 'PGN / FEN',
  'chess.com': 'Chess.com',
  lichess: 'Lichess',
};

export const HistoryPage: React.FC<HistoryPageProps> = ({
  games,
  loading,
  onAnalyzeGame,
  onDeleteGame,
  onStartPlay,
  onOpenImport,
}) => {
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return games.filter((g) => {
      if (sourceFilter !== 'all' && g.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        g.whitePlayer.toLowerCase().includes(q) ||
        g.blackPlayer.toLowerCase().includes(q) ||
        g.date.toLowerCase().includes(q) ||
        g.source.toLowerCase().includes(q)
      );
    });
  }, [games, sourceFilter, query]);

  return (
    <main className="max-w-[1100px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-white/[0.08]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F1EA]">
            Game History
          </h1>
          <p className="text-sm text-[#A8A298] mt-1">
            Stored locally in your browser via IndexedDB · {games.length}{' '}
            {games.length === 1 ? 'saved game' : 'saved games'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onStartPlay}
            className="px-4 py-2 rounded-md bg-[#2B2824] hover:bg-[#36322C] text-xs sm:text-sm font-medium text-[#F4F1EA] border border-white/10 transition-colors whitespace-nowrap"
          >
            Play Bot
          </button>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#C89B3C] hover:bg-[#D9AC4C] text-xs sm:text-sm font-semibold text-[#161512] transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Import PGN</span>
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="mt-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter games by source"
          className="inline-flex items-center gap-1 p-1 rounded-md bg-[#211F1C] border border-white/[0.06] overflow-x-auto"
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'bot', label: 'Bot' },
              { id: 'pgn', label: 'PGN' },
              { id: 'chess.com', label: 'Chess.com' },
              { id: 'lichess', label: 'Lichess' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={sourceFilter === tab.id}
              onClick={() => setSourceFilter(tab.id)}
              className={`px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                sourceFilter === tab.id
                  ? 'bg-[#2E2A25] text-[#F4F1EA]'
                  : 'text-[#A8A298] hover:text-[#F4F1EA]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search
            className="w-4 h-4 text-[#7C766C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="history-search" className="sr-only">
            Search saved games
          </label>
          <input
            id="history-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search player or date…"
            className="w-full rounded-md bg-[#211F1C] border border-white/[0.08] pl-9 pr-3 py-2 text-sm text-[#F4F1EA] placeholder:text-[#7C766C] focus:outline-none focus:border-[#C89B3C]"
          />
        </div>
      </div>

      {/* Games List */}
      <div className="mt-5">
        {loading ? (
          <div className="py-16 text-center text-sm text-[#A8A298]">
            Loading saved games…
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 px-6 rounded-lg bg-[#211F1C] border border-white/[0.08] text-center">
            <p className="text-base font-medium text-[#F4F1EA]">
              {games.length === 0
                ? 'No saved games yet'
                : 'No games match your current filter'}
            </p>
            <p className="text-sm text-[#8E887E] mt-1">
              {games.length === 0
                ? 'Finish a match against Stockfish or import a game from PGN, Chess.com, or Lichess.'
                : 'Try clearing your search query or switching source filters.'}
            </p>
          </div>
        ) : (
          <div
            data-testid="history-list"
            className="rounded-lg bg-[#211F1C] border border-white/[0.08] divide-y divide-white/[0.06] overflow-hidden"
          >
            {filtered.map((g) => {
              const hasAnalysis = Boolean(g.analysis && g.analysis.length > 1);
              return (
                <div
                  key={g.id}
                  className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-semibold text-sm sm:text-base text-[#F4F1EA]">
                        {g.whitePlayer}{' '}
                        <span className="font-normal text-[#7C766C]">vs</span>{' '}
                        {g.blackPlayer}
                      </span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#E2B75B]">
                        {g.result}
                      </span>
                    </div>

                    <div className="flex items-center flex-wrap gap-2 text-xs text-[#8E887E] mt-1">
                      <span>{SOURCE_LABELS[g.source]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{g.date}</span>
                      {g.timeControl && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{g.timeControl}</span>
                        </>
                      )}
                      {hasAnalysis && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-400">Analyzed</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onAnalyzeGame(g)}
                      aria-label={`Analyze ${g.whitePlayer} vs ${g.blackPlayer}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#2B2824] hover:bg-[#38332D] text-xs font-medium text-[#F4F1EA] border border-white/[0.08] transition-colors whitespace-nowrap"
                    >
                      <BarChart2 className="w-3.5 h-3.5 text-[#E2B75B]" aria-hidden="true" />
                      <span>Analyze</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => downloadPgnFile(g)}
                      aria-label={`Export PGN for ${g.whitePlayer} vs ${g.blackPlayer}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#181613] hover:bg-[#2B2824] text-xs font-medium text-[#D6D0C4] border border-white/[0.06] transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>PGN</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteGame(g.id)}
                      aria-label={`Delete ${g.whitePlayer} vs ${g.blackPlayer}`}
                      className="p-2 rounded-md bg-[#181613] hover:bg-rose-500/20 text-[#A8A298] hover:text-rose-300 border border-white/[0.06] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
};
