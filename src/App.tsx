import { useCallback, useEffect, useState } from 'react';
import type { MoveAnalysis, SavedGame } from './types/chess';
import { Navbar, type ActiveRoute } from './components/layout/Navbar';
import { ImportModal } from './components/import/ImportModal';
import { PlayPage } from './pages/PlayPage';
import { AnalyzePage } from './pages/AnalyzePage';
import { HistoryPage } from './pages/HistoryPage';
import { deleteGame, getAllGames, saveGame } from './services/db';

export default function App() {
  const [activeRoute, setActiveRoute] = useState<ActiveRoute>('play');
  const [importOpen, setImportOpen] = useState<boolean>(false);
  const [games, setGames] = useState<SavedGame[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(true);
  const [selectedAnalysisGame, setSelectedAnalysisGame] =
    useState<SavedGame | null>(null);

  const refreshGames = useCallback(async () => {
    try {
      const list = await getAllGames();
      setGames(list);
      setSelectedAnalysisGame((prev) => {
        if (prev) {
          const updated = list.find((g) => g.id === prev.id);
          return updated ?? prev;
        }
        return list[0] ?? null;
      });
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshGames();
  }, [refreshGames]);

  const handleOpenInAnalyzer = useCallback((game: SavedGame) => {
    setSelectedAnalysisGame(game);
    setActiveRoute('analyze');
  }, []);

  const handleImportGame = useCallback(
    async (game: SavedGame) => {
      setSelectedAnalysisGame(game);
      setActiveRoute('analyze');
      try {
        await saveGame(game);
        await refreshGames();
      } catch {
        setGames((prev) => [game, ...prev]);
      }
    },
    [refreshGames]
  );

  const handleDeleteGame = useCallback(
    async (id: string) => {
      try {
        await deleteGame(id);
        setGames((prev) => prev.filter((g) => g.id !== id));
        setSelectedAnalysisGame((prev) => (prev?.id === id ? null : prev));
      } catch {
        // Ignore deletion error
      }
    },
    []
  );

  const handleAnalysisUpdated = useCallback(
    (gameId: string, analysis: MoveAnalysis[]) => {
      setGames((prev) =>
        prev.map((g) => (g.id === gameId ? { ...g, analysis } : g))
      );
      setSelectedAnalysisGame((prev) =>
        prev && prev.id === gameId ? { ...prev, analysis } : prev
      );
    },
    []
  );

  return (
    <div className="min-h-screen bg-[#161512] text-[#F4F1EA] flex flex-col">
      <Navbar
        activeRoute={activeRoute}
        onNavigate={setActiveRoute}
        onOpenImport={() => setImportOpen(true)}
      />

      <div className="flex-1">
        {activeRoute === 'play' && (
          <PlayPage
            onAnalyzeGame={handleOpenInAnalyzer}
            onGameSaved={() => void refreshGames()}
          />
        )}
        {activeRoute === 'analyze' && (
          <AnalyzePage
            game={selectedAnalysisGame}
            onAnalysisUpdated={handleAnalysisUpdated}
            onOpenImport={() => setImportOpen(true)}
          />
        )}
        {activeRoute === 'history' && (
          <HistoryPage
            games={games}
            loading={historyLoading}
            onAnalyzeGame={handleOpenInAnalyzer}
            onDeleteGame={(id) => void handleDeleteGame(id)}
            onStartPlay={() => setActiveRoute('play')}
            onOpenImport={() => setImportOpen(true)}
          />
        )}
      </div>

      <ImportModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onImportGame={(g) => void handleImportGame(g)}
      />
    </div>
  );
}
