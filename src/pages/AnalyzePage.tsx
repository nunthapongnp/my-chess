import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  CornerUpLeft,
  Download,
  Eye,
  EyeOff,
  Loader2,
  RotateCw,
  Square as StopIcon,
  Zap,
} from 'lucide-react';
import type {
  EngineEval,
  MoveAnalysis,
  MoveClassification,
  ParsedPly,
  SavedGame,
} from '../types/chess';
import { ChessBoardWrapper } from '../components/board/ChessBoardWrapper';
import { EvalBar } from '../components/board/EvalBar';
import { PlayerBar } from '../components/board/PlayerBar';
import { EvalGraph } from '../components/analysis/EvalGraph';
import { MoveList } from '../components/analysis/MoveList';
import { sharedStockfish } from '../services/stockfishEngine';
import {
  downloadPgnFile,
  SAMPLE_OPERA_GAME_PGN,
  updateGameAnalysis,
} from '../services/db';
import {
  CLASSIFICATION_META,
  classifyMove,
  formatEval,
  summarizeGameAnalysis,
} from '../utils/classification';
import {
  computeMaterialBalance,
  extractGameTimeline,
  STARTING_FEN,
} from '../utils/pgnParser';
import { playCaptureSound, playCheckSound, playMoveSound } from '../utils/sound';

const FALLBACK_GAME: SavedGame = {
  id: 'seed-opera-1858',
  source: 'pgn',
  whitePlayer: 'Paul Morphy',
  blackPlayer: 'Duke Karl / Count Isouard',
  result: '1-0',
  pgn: SAMPLE_OPERA_GAME_PGN,
  date: '1858-11-02',
};

interface AnalyzePageProps {
  game: SavedGame | null;
  onAnalysisUpdated: (gameId: string, analysis: MoveAnalysis[]) => void;
  onOpenImport: () => void;
}

function uciToArrow(uci: string | undefined): { from: string; to: string } | null {
  if (!uci || uci.length < 4) return null;
  return { from: uci.slice(0, 2), to: uci.slice(2, 4) };
}

function uciToSan(fen: string, uci: string): string {
  if (!uci || uci.length < 4) return '';
  try {
    const c = new Chess();
    c.load(fen);
    const m = c.move({
      from: uci.slice(0, 2) as Square,
      to: uci.slice(2, 4) as Square,
      promotion: (uci[4] as 'q' | 'r' | 'b' | 'n') || undefined,
    });
    return m?.san ?? uci;
  } catch {
    return uci;
  }
}

export const AnalyzePage: React.FC<AnalyzePageProps> = ({
  game,
  onAnalysisUpdated,
  onOpenImport,
}) => {
  const activeGame = game ?? FALLBACK_GAME;

  const timeline = useMemo(() => {
    try {
      return extractGameTimeline(activeGame.pgn, activeGame.initialFen);
    } catch {
      return extractGameTimeline('', STARTING_FEN);
    }
  }, [activeGame.pgn, activeGame.initialFen]);

  const plies: ParsedPly[] = timeline.plies;

  const [currentPly, setCurrentPly] = useState<number>(0);
  const [orientation, setOrientation] = useState<'w' | 'b'>('w');
  const [showBestArrow, setShowBestArrow] = useState<boolean>(true);

  // Full game cached/computed analysis
  const [analyses, setAnalyses] = useState<MoveAnalysis[]>(
    activeGame.analysis ?? []
  );
  const [isBatchAnalyzing, setIsBatchAnalyzing] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<{
    done: number;
    total: number;
  }>({ done: 0, total: 0 });
  const cancelBatchRef = useRef<boolean>(false);

  // Live single-position engine eval (used for current ply or variation exploration)
  const [liveEval, setLiveEval] = useState<EngineEval | null>(null);
  const [isLiveEvaluating, setIsLiveEvaluating] = useState<boolean>(false);

  // Exploration / Variation state (moves played off main line)
  const [variationPlies, setVariationPlies] = useState<
    { fen: string; san: string; from: string; to: string }[]
  >([]);

  // Reset when active game changes
  useEffect(() => {
    cancelBatchRef.current = true;
    sharedStockfish.stop();
    setIsBatchAnalyzing(false);
    setBatchProgress({ done: 0, total: 0 });
    setCurrentPly(0);
    setVariationPlies([]);
    setAnalyses(activeGame.analysis ?? []);
    setLiveEval(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGame.id, activeGame.pgn]);

  const isInVariation = variationPlies.length > 0;
  const currentMainPly = plies[Math.min(currentPly, plies.length - 1)] ?? plies[0];
  const displayedFen = isInVariation
    ? variationPlies[variationPlies.length - 1].fen
    : currentMainPly?.fen ?? STARTING_FEN;

  const displayedLastMove = useMemo(() => {
    if (isInVariation) {
      const last = variationPlies[variationPlies.length - 1];
      return { from: last.from, to: last.to };
    }
    if (currentMainPly && currentMainPly.ply > 0) {
      return { from: currentMainPly.from, to: currentMainPly.to };
    }
    return null;
  }, [isInVariation, variationPlies, currentMainPly]);

  // Cached analysis for current main-line ply (if available)
  const cachedCurrentAnalysis = useMemo(() => {
    if (isInVariation || analyses.length === 0) return null;
    return analyses.find((a) => a.ply === currentPly) ?? null;
  }, [isInVariation, analyses, currentPly]);

  // Trigger real-time Stockfish evaluation whenever displayedFen changes (unless batch is running)
  useEffect(() => {
    if (isBatchAnalyzing) return;

    // If we already have a cached analysis for this main-line ply, populate immediately
    if (cachedCurrentAnalysis) {
      setLiveEval({
        depth: 12,
        evalScore: cachedCurrentAnalysis.evalScore,
        mateIn: cachedCurrentAnalysis.mateIn,
        bestMoveUci: cachedCurrentAnalysis.bestMoveUci,
        pv: cachedCurrentAnalysis.bestMoveUci
          ? [cachedCurrentAnalysis.bestMoveUci]
          : [],
      });
      setIsLiveEvaluating(false);
      return;
    }

    let cancelled = false;
    setIsLiveEvaluating(true);

    const timer = window.setTimeout(() => {
      void sharedStockfish
        .analyzePosition(
          displayedFen,
          12,
          (progressEv) => {
            if (!cancelled) {
              setLiveEval(progressEv);
            }
          },
          1300
        )
        .then((finalEv) => {
          if (!cancelled) {
            if (finalEv) setLiveEval(finalEv);
            setIsLiveEvaluating(false);
          }
        })
        .catch(() => {
          if (!cancelled) setIsLiveEvaluating(false);
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      sharedStockfish.stop();
    };
  }, [displayedFen, isBatchAnalyzing, cachedCurrentAnalysis]);

  // Full game batch analysis across all plies
  const handleRunFullAnalysis = useCallback(async () => {
    if (isBatchAnalyzing || plies.length === 0) return;

    cancelBatchRef.current = false;
    sharedStockfish.stop();
    setVariationPlies([]);
    setIsBatchAnalyzing(true);
    setBatchProgress({ done: 0, total: plies.length });

    const computed: MoveAnalysis[] = [];

    try {
      for (let i = 0; i < plies.length; i++) {
        if (cancelBatchRef.current) break;

        const p = plies[i];
        const chess = new Chess();
        chess.load(p.fen);

        let evalScore: number | null = 0;
        let mateIn: number | null = null;
        let bestMoveUci = '';

        if (chess.isCheckmate()) {
          // Side to move is checkmated -> opponent wins
          mateIn = chess.turn() === 'w' ? -1 : 1;
          evalScore = null;
        } else if (chess.isDraw() || chess.isStalemate()) {
          evalScore = 0;
          mateIn = null;
        } else {
          const ev = await sharedStockfish.analyzePosition(
            p.fen,
            12,
            undefined,
            650
          );
          if (cancelBatchRef.current) break;
          if (ev) {
            evalScore = ev.evalScore;
            mateIn = ev.mateIn;
            bestMoveUci = ev.bestMoveUci;
          }
        }

        let classification: MoveClassification | undefined;
        if (i > 0) {
          const prev = computed[i - 1];
          const moverColor: 'w' | 'b' = p.color;
          classification = classifyMove(
            { evalScore: prev.evalScore, mateIn: prev.mateIn },
            { evalScore, mateIn },
            moverColor,
            p.moveUci,
            prev.bestMoveUci
          );
        }

        computed.push({
          ply: p.ply,
          fen: p.fen,
          moveSan: p.moveSan,
          moveUci: p.moveUci,
          evalScore,
          mateIn,
          bestMoveUci,
          classification,
        });

        setBatchProgress({ done: i + 1, total: plies.length });
        // Stream progressive updates to graph & move list
        setAnalyses([...computed]);
      }

      if (!cancelBatchRef.current && computed.length === plies.length) {
        setAnalyses(computed);
        onAnalysisUpdated(activeGame.id, computed);
        try {
          await updateGameAnalysis(activeGame.id, computed);
        } catch {
          // Non-saved sample or storage issue; keep in state
        }
      }
    } finally {
      setIsBatchAnalyzing(false);
    }
  }, [isBatchAnalyzing, plies, activeGame.id, onAnalysisUpdated]);

  const handleCancelBatch = useCallback(() => {
    cancelBatchRef.current = true;
    sharedStockfish.stop();
    setIsBatchAnalyzing(false);
  }, []);

  // Navigation helpers
  const goToPly = useCallback(
    (target: number) => {
      const clamped = Math.max(0, Math.min(plies.length - 1, target));
      setVariationPlies([]);
      setCurrentPly(clamped);
    },
    [plies.length]
  );

  // Keyboard shortcuts (ArrowLeft, ArrowRight, Home, End, F)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (variationPlies.length > 0) {
          setVariationPlies((prev) => prev.slice(0, -1));
        } else {
          goToPly(currentPly - 1);
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (variationPlies.length === 0) {
          goToPly(currentPly + 1);
        }
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        goToPly(plies.length - 1);
      } else if (e.key === 'f' || e.key === 'F') {
        setOrientation((o) => (o === 'w' ? 'b' : 'w'));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentPly, plies.length, variationPlies.length, goToPly]);

  // Interactive exploration / variation move on Analyze board
  const handleExploreMove = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      if (isBatchAnalyzing) return false;
      const c = new Chess();
      try {
        c.load(displayedFen);
        const move = c.move({
          from: from as Square,
          to: to as Square,
          promotion: (promotion as 'q' | 'r' | 'b' | 'n') ?? 'q',
        });
        if (!move) return false;

        // If on main line and move matches the next main-line ply, simply advance main line!
        const nextMain = plies[currentPly + 1];
        const playedUci = `${move.from}${move.to}${move.promotion ?? ''}`;
        if (!isInVariation && nextMain && nextMain.moveUci === playedUci) {
          setCurrentPly(currentPly + 1);
        } else {
          setVariationPlies((prev) => [
            ...prev,
            { fen: c.fen(), san: move.san, from: move.from, to: move.to },
          ]);
        }

        if (c.inCheck()) playCheckSound();
        else if (move.captured) playCaptureSound();
        else playMoveSound();
        return true;
      } catch {
        return false;
      }
    },
    [isBatchAnalyzing, displayedFen, plies, currentPly, isInVariation]
  );

  // Determine active eval & best move arrow
  const activeEvalScore =
    liveEval?.evalScore ?? cachedCurrentAnalysis?.evalScore ?? 0;
  const activeMateIn =
    liveEval?.mateIn ?? cachedCurrentAnalysis?.mateIn ?? null;
  const activeBestMoveUci =
    liveEval?.bestMoveUci || cachedCurrentAnalysis?.bestMoveUci || '';

  const bestMoveArrow = useMemo(() => {
    if (!showBestArrow || !activeBestMoveUci) return null;
    return uciToArrow(activeBestMoveUci);
  }, [showBestArrow, activeBestMoveUci]);

  const activeMoveBadge = useMemo(() => {
    if (isInVariation || !cachedCurrentAnalysis?.classification || !currentMainPly?.to) {
      return null;
    }
    return {
      square: currentMainPly.to,
      classification: cachedCurrentAnalysis.classification,
    };
  }, [isInVariation, cachedCurrentAnalysis, currentMainPly]);

  const bestMoveSan = useMemo(
    () => (activeBestMoveUci ? uciToSan(displayedFen, activeBestMoveUci) : ''),
    [displayedFen, activeBestMoveUci]
  );

  const summary = useMemo(
    () => (analyses.length > 1 ? summarizeGameAnalysis(analyses) : null),
    [analyses]
  );

  const material = useMemo(() => computeMaterialBalance(displayedFen), [displayedFen]);
  const turn: 'w' | 'b' = displayedFen.split(' ')[1] === 'b' ? 'b' : 'w';
  const topColor: 'w' | 'b' = orientation === 'w' ? 'b' : 'w';
  const bottomColor: 'w' | 'b' = orientation;

  const progressPct =
    batchProgress.total > 0
      ? Math.round((batchProgress.done / batchProgress.total) * 100)
      : 0;

  return (
    <main className="max-w-[1360px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_410px] gap-6 items-start">
        {/* Left/Center: EvalBar + Chessboard Column */}
        <div className="w-full max-w-[640px] mx-auto flex flex-col gap-2.5">
          <div className="pl-9 sm:pl-10">
            <PlayerBar
              name={
                topColor === 'w'
                  ? activeGame.whitePlayer
                  : activeGame.blackPlayer
              }
              color={topColor}
              isTurn={turn === topColor}
              capturedPieces={
                topColor === 'w'
                  ? material.capturedByWhite
                  : material.capturedByBlack
              }
              materialAdvantage={
                topColor === 'w'
                  ? material.whiteAdvantage
                  : -material.whiteAdvantage
              }
            />
          </div>

          <div className="flex items-stretch gap-2">
            <div className="self-stretch flex">
              <EvalBar
                evalScore={activeEvalScore}
                mateIn={activeMateIn}
                orientation={orientation}
              />
            </div>

            <div className="flex-1 min-w-0">
              <ChessBoardWrapper
                fen={displayedFen}
                orientation={orientation}
                interactive={!isBatchAnalyzing}
                allowedColor="both"
                lastMove={displayedLastMove}
                bestMoveArrow={bestMoveArrow}
                moveBadge={activeMoveBadge}
                onMove={handleExploreMove}
              />
            </div>
          </div>

          <div className="pl-9 sm:pl-10">
            <PlayerBar
              name={
                bottomColor === 'w'
                  ? activeGame.whitePlayer
                  : activeGame.blackPlayer
              }
              color={bottomColor}
              isTurn={turn === bottomColor}
              capturedPieces={
                bottomColor === 'w'
                  ? material.capturedByWhite
                  : material.capturedByBlack
              }
              materialAdvantage={
                bottomColor === 'w'
                  ? material.whiteAdvantage
                  : -material.whiteAdvantage
              }
            />
          </div>
        </div>

        {/* Right Panel: Analysis Controls, Eval Graph, Accuracy, Move List */}
        <aside className="w-full rounded-lg bg-[#211F1C] border border-white/[0.08] p-4 flex flex-col gap-3">
          {/* Game Header & Full Analysis Trigger */}
          <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
            <div className="min-w-0">
              <h1 className="font-display text-lg font-semibold text-[#F4F1EA] truncate">
                {activeGame.whitePlayer} vs {activeGame.blackPlayer}
              </h1>
              <div className="flex items-center gap-2 text-xs text-[#A8A298] mt-0.5">
                <span className="font-mono tabular-nums text-[#E2B75B]">
                  {activeGame.result}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{activeGame.date}</span>
                <span aria-hidden="true">·</span>
                <span>{Math.max(0, plies.length - 1)} plies</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenImport}
              className="text-xs font-medium text-[#D6D0C4] hover:text-[#E2B75B] underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Load Other
            </button>
          </div>

          {/* Live Engine Bar & Full Analysis Button */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 bg-[#181613] rounded-md border border-white/[0.06] px-3 py-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="font-mono text-sm font-semibold tabular-nums text-[#F4F1EA]">
                  {formatEval(activeEvalScore, activeMateIn)}
                </span>
                <span aria-hidden="true" className="text-[#5C564D]">
                  ·
                </span>
                <span className="text-xs text-[#A8A298] truncate">
                  {bestMoveSan ? (
                    <>
                      Best:{' '}
                      <strong className="font-mono text-emerald-400 font-semibold">
                        {bestMoveSan}
                      </strong>
                    </>
                  ) : isLiveEvaluating ? (
                    'Evaluating…'
                  ) : (
                    'No legal moves'
                  )}
                </span>
              </div>
              {liveEval && liveEval.depth > 0 && (
                <span className="font-mono text-[11px] tabular-nums text-[#7C766C] shrink-0">
                  d{liveEval.depth}
                </span>
              )}
            </div>

            {isBatchAnalyzing ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[#E2B75B] font-medium">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>
                      Analyzing ply {batchProgress.done} of {batchProgress.total} ({progressPct}%)
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelBatch}
                    className="inline-flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300"
                  >
                    <StopIcon className="w-3 h-3 fill-current" aria-hidden="true" />
                    <span>Stop</span>
                  </button>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={progressPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-1.5 w-full rounded-full bg-[#161512] overflow-hidden"
                >
                  <div
                    className="h-full bg-[#C89B3C] transition-[width] duration-150"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleRunFullAnalysis}
                disabled={plies.length < 2}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-[#C89B3C] hover:bg-[#D9AC4C] disabled:opacity-40 text-[#161512] text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <Zap className="w-4 h-4" aria-hidden="true" />
                <span>
                  {analyses.length >= plies.length && plies.length > 1
                    ? 'Re-Run Full Analysis'
                    : 'Run Full Analysis'}
                </span>
              </button>
            )}
          </div>

          {/* Variation Banner (when exploring moves off the main line) */}
          {isInVariation && (
            <div
              data-testid="variation-banner"
              className="flex items-center justify-between gap-2 rounded-md bg-[#C89B3C]/15 border border-[#C89B3C]/40 px-3 py-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#E2B75B]">
                  Exploring Variation
                </div>
                <div className="font-mono text-[11px] text-[#F4F1EA] truncate mt-0.5">
                  {variationPlies.map((v) => v.san).join(' ')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setVariationPlies([])}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#2B2824] hover:bg-[#38332D] text-xs font-medium text-[#F4F1EA] whitespace-nowrap shrink-0"
              >
                <CornerUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Main Line</span>
              </button>
            </div>
          )}

          {/* Evaluation Graph */}
          <EvalGraph
            analyses={analyses}
            currentPly={currentPly}
            onSelectPly={goToPly}
          />

          {/* Accuracy & Move Classification Summary */}
          {summary && (
            <div
              data-testid="analysis-summary"
              className="rounded-md bg-[#181613] border border-white/[0.06] p-3 space-y-2.5"
            >
              <div className="grid grid-cols-2 gap-3 pb-2 border-b border-white/[0.06]">
                <div>
                  <div className="text-[11px] text-[#8E887E]">White Accuracy</div>
                  <div className="font-mono text-base font-semibold tabular-nums text-[#F4F1EA]">
                    {summary.white.accuracy.toFixed(1)}%
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-[#8E887E]">Black Accuracy</div>
                  <div className="font-mono text-base font-semibold tabular-nums text-[#F4F1EA]">
                    {summary.black.accuracy.toFixed(1)}%
                  </div>
                </div>
              </div>

              <div className="space-y-1 text-xs">
                {(
                  ['best', 'good', 'inaccuracy', 'mistake', 'blunder'] as const
                ).map((cls) => {
                  const meta = CLASSIFICATION_META[cls];
                  return (
                    <div
                      key={cls}
                      className="grid grid-cols-[2.5rem_1fr_2.5rem] items-center tabular-nums font-mono"
                    >
                      <span className="text-[#D6D0C4]">
                        {summary.white.counts[cls]}
                      </span>
                      <span className={`text-center font-sans text-[11px] font-medium ${meta.textClass}`}>
                        {meta.symbol} {meta.label}
                      </span>
                      <span className="text-right text-[#D6D0C4]">
                        {summary.black.counts[cls]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Interactive Move List */}
          <div className="h-[164px] flex flex-col bg-[#181613] rounded-md border border-white/[0.06] p-2">
            <MoveList
              plies={plies}
              analyses={analyses}
              currentPly={isInVariation ? -1 : currentPly}
              onSelectPly={goToPly}
              emptyMessage="Single FEN position loaded. Play moves directly on the board to explore lines."
            />
          </div>

          {/* Playback & Tool Bar */}
          <div className="space-y-2 pt-1 border-t border-white/[0.08]">
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                aria-label="First move"
                disabled={currentPly === 0 && !isInVariation}
                onClick={() => goToPly(0)}
                className="flex items-center justify-center py-2 rounded-md bg-[#2B2824] hover:bg-[#36322C] disabled:opacity-35 text-[#F4F1EA] transition-colors"
              >
                <ChevronFirst className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Previous move"
                disabled={currentPly === 0 && !isInVariation}
                onClick={() =>
                  isInVariation
                    ? setVariationPlies((prev) => prev.slice(0, -1))
                    : goToPly(currentPly - 1)
                }
                className="flex items-center justify-center py-2 rounded-md bg-[#2B2824] hover:bg-[#36322C] disabled:opacity-35 text-[#F4F1EA] transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next move"
                disabled={isInVariation || currentPly >= plies.length - 1}
                onClick={() => goToPly(currentPly + 1)}
                className="flex items-center justify-center py-2 rounded-md bg-[#2B2824] hover:bg-[#36322C] disabled:opacity-35 text-[#F4F1EA] transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Last move"
                disabled={isInVariation || currentPly >= plies.length - 1}
                onClick={() => goToPly(plies.length - 1)}
                className="flex items-center justify-center py-2 rounded-md bg-[#2B2824] hover:bg-[#36322C] disabled:opacity-35 text-[#F4F1EA] transition-colors"
              >
                <ChevronLast className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-md bg-[#181613] hover:bg-[#2B2824] text-xs font-medium text-[#D6D0C4] border border-white/[0.06] transition-colors whitespace-nowrap"
              >
                <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Flip</span>
              </button>
              <button
                type="button"
                onClick={() => setShowBestArrow((s) => !s)}
                aria-pressed={showBestArrow}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-md bg-[#181613] hover:bg-[#2B2824] text-xs font-medium text-[#D6D0C4] border border-white/[0.06] transition-colors whitespace-nowrap"
              >
                {showBestArrow ? (
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>Arrow</span>
              </button>
              <button
                type="button"
                onClick={() => downloadPgnFile(activeGame)}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-md bg-[#181613] hover:bg-[#2B2824] text-xs font-medium text-[#D6D0C4] border border-white/[0.06] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>PGN</span>
              </button>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
};
