import { useCallback, useState } from 'react';
import type { MoveAnalysis, SavedGame } from './types/chess';
import { Navbar, type ActiveRoute } from './components/layout/Navbar';
import { ImportModal } from './components/import/ImportModal';
import { PlayPage } from './pages/PlayPage';
import { AnalyzePage } from './pages/AnalyzePage';

export default function App() {
  const [activeRoute, setActiveRoute] = useState<ActiveRoute>('play');
  const [importOpen, setImportOpen] = useState<boolean>(false);
  const [selectedAnalysisGame, setSelectedAnalysisGame] =
    useState<SavedGame | null>(null);

  const handleOpenInAnalyzer = useCallback((game: SavedGame) => {
    setSelectedAnalysisGame(game);
    setActiveRoute('analyze');
  }, []);

  const handleImportGame = useCallback((game: SavedGame) => {
    setSelectedAnalysisGame(game);
    setActiveRoute('analyze');
  }, []);

  const handleAnalysisUpdated = useCallback(
    (gameId: string, analysis: MoveAnalysis[]) => {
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
          <PlayPage onAnalyzeGame={handleOpenInAnalyzer} />
        )}
        {activeRoute === 'analyze' && (
          <AnalyzePage
            game={selectedAnalysisGame}
            onAnalysisUpdated={handleAnalysisUpdated}
            onOpenImport={() => setImportOpen(true)}
          />
        )}
      </div>

      <ImportModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onImportGame={handleImportGame}
      />
    </div>
  );
}
