import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import {
  BarChart2,
  Flag,
  Lightbulb,
  Play,
  RotateCcw,
  RotateCw,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  EngineEval,
  GameOverInfo,
  GameResult,
  ParsedPly,
  PlayerSideChoice,
  SavedGame,
  TimeControlOption,
} from '../types/chess';
import { ChessBoardWrapper } from '../components/board/ChessBoardWrapper';
import { PlayerBar } from '../components/board/PlayerBar';
import { MoveList } from '../components/analysis/MoveList';
import { sharedStockfish } from '../services/stockfishEngine';
import { formatEval, skillLevelToElo } from '../utils/classification';
import {
  buildGamePgn,
  computeMaterialBalance,
  STARTING_FEN,
} from '../utils/pgnParser';
import {
  playCaptureSound,
  playCastleSound,
  playCheckSound,
  playGameOverSound,
  playMoveSound,
  setSoundEnabled,
} from '../utils/sound';

const TIME_CONTROLS: TimeControlOption[] = [
  { id: 'unlimited', label: 'Unlimited', initialSeconds: 0, incrementSeconds: 0 },
  { id: '3+0', label: '3+0 Blitz', initialSeconds: 180, incrementSeconds: 0 },
  { id: '3+2', label: '3+2 Blitz', initialSeconds: 180, incrementSeconds: 2 },
  { id: '5+0', label: '5+0 Blitz', initialSeconds: 300, incrementSeconds: 0 },
  { id: '10+0', label: '10+0 Rapid', initialSeconds: 600, incrementSeconds: 0 },
  { id: '15+10', label: '15+10 Rapid', initialSeconds: 900, incrementSeconds: 10 },
];

interface PlayPageProps {
  onAnalyzeGame: (game: SavedGame) => void;
}

function uciToSanForFen(fen: string, uci: string): string {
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

export const PlayPage: React.FC<PlayPageProps> = ({ onAnalyzeGame }) => {
  // Fresh session setup defaults (no localStorage/IndexedDB persistence)
  const [sideChoice, setSideChoice] = useState<PlayerSideChoice>('white');
  const [skillLevel, setSkillLevel] = useState<number>(6);
  const [timeControlId, setTimeControlId] = useState<string>('10+0');
  const [soundOn, setSoundOn] = useState<boolean>(true);
  const [showLiveHints, setShowLiveHints] = useState<boolean>(false);

  // Active game state
  const chessRef = useRef<Chess>(new Chess());
  const [phase, setPhase] = useState<'setup' | 'playing' | 'gameover'>('setup');
  const [playerColor, setPlayerColor] = useState<'w' | 'b'>('w');
  const [orientation, setOrientation] = useState<'w' | 'b'>('w');
  const [fen, setFen] = useState<string>(STARTING_FEN);
  const [plies, setPlies] = useState<ParsedPly[]>([]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(
    null
  );
  const [botThinking, setBotThinking] = useState<boolean>(false);
  const [hintEval, setHintEval] = useState<EngineEval | null>(null);
  const [hintThinking, setHintThinking] = useState<boolean>(false);
  const [gameOverInfo, setGameOverInfo] = useState<GameOverInfo | null>(null);
  const [savedEndedGame, setSavedEndedGame] = useState<SavedGame | null>(null);

  // Clocks (in seconds; null when unlimited)
  const [whiteClock, setWhiteClock] = useState<number | null>(null);
  const [blackClock, setBlackClock] = useState<number | null>(null);
  const activeTimeControlRef = useRef<TimeControlOption>(TIME_CONTROLS[3]);

  // Sync audio module & body state
  useEffect(() => {
    setSoundEnabled(soundOn);
  }, [soundOn]);

  useEffect(() => {
    document.body.dataset.state =
      phase === 'setup' ? 'title' : phase === 'playing' ? 'playing' : 'gameover';
    return () => {
      sharedStockfish.stop();
    };
  }, [phase]);

  const rebuildPliesFromChess = useCallback((game: Chess): ParsedPly[] => {
    const replay = new Chess();
    const verbose = game.history({ verbose: true });
    const list: ParsedPly[] = [
      {
        ply: 0,
        fen: STARTING_FEN,
        moveSan: 'Start',
        moveUci: '',
        from: '',
        to: '',
        color: 'w',
        moveNumber: 0,
      },
    ];
    verbose.forEach((m, idx) => {
      replay.move({ from: m.from, to: m.to, promotion: m.promotion });
      list.push({
        ply: idx + 1,
        fen: replay.fen(),
        moveSan: m.san,
        moveUci: `${m.from}${m.to}${m.promotion ?? ''}`,
        from: m.from,
        to: m.to,
        color: m.color,
        moveNumber: Math.floor(idx / 2) + 1,
      });
    });
    return list;
  }, []);

  const finalizeGame = useCallback(
    async (
      result: GameResult,
      winner: 'w' | 'b' | 'draw',
      reason: string,
      activePlayerColor: 'w' | 'b',
      activeSkill: number
    ) => {
      sharedStockfish.stop();
      setBotThinking(false);

      const playerOutcome: 'win' | 'loss' | 'draw' =
        winner === 'draw' ? 'draw' : winner === activePlayerColor ? 'win' : 'loss';

      setGameOverInfo({ result, winner, reason, playerOutcome });
      setPhase('gameover');
      playGameOverSound(playerOutcome);

      const whiteName =
        activePlayerColor === 'w' ? 'You' : `Stockfish (Lvl ${activeSkill})`;
      const blackName =
        activePlayerColor === 'b' ? 'You' : `Stockfish (Lvl ${activeSkill})`;
      const todayIso = new Date().toISOString().slice(0, 10);
      const movesSan = chessRef.current.history();

      const pgn = buildGamePgn(movesSan, {
        Event: `Play vs Stockfish Level ${activeSkill}`,
        Site: 'My Chess',
        Date: todayIso.replace(/-/g, '.'),
        White: whiteName,
        Black: blackName,
        Result: result,
        TimeControl: activeTimeControlRef.current.label,
      });

      const record: SavedGame = {
        id: `bot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        source: 'bot',
        whitePlayer: whiteName,
        blackPlayer: blackName,
        result,
        pgn,
        initialFen: STARTING_FEN,
        date: todayIso,
        timeControl: activeTimeControlRef.current.label,
        skillLevel: activeSkill,
      };

      setHintEval(null);
      setHintThinking(false);
      setSavedEndedGame(record);
    },
    []
  );

  const checkBoardGameOver = useCallback(
    (activePlayerColor: 'w' | 'b', activeSkill: number): boolean => {
      const game = chessRef.current;
      if (!game.isGameOver()) return false;

      if (game.isCheckmate()) {
        const winner: 'w' | 'b' = game.turn() === 'w' ? 'b' : 'w';
        const result: GameResult = winner === 'w' ? '1-0' : '0-1';
        void finalizeGame(result, winner, 'Checkmate', activePlayerColor, activeSkill);
        return true;
      }

      let reason = 'Draw';
      if (game.isStalemate()) reason = 'Stalemate';
      else if (game.isThreefoldRepetition()) reason = 'Threefold Repetition';
      else if (game.isInsufficientMaterial()) reason = 'Insufficient Material';
      else if (game.isDraw()) reason = '50-Move Rule';

      void finalizeGame('1/2-1/2', 'draw', reason, activePlayerColor, activeSkill);
      return true;
    },
    [finalizeGame]
  );

  const triggerBotTurn = useCallback(
    async (activePlayerColor: 'w' | 'b', activeSkill: number) => {
      const game = chessRef.current;
      if (game.isGameOver()) return;
      const botColor: 'w' | 'b' = activePlayerColor === 'w' ? 'b' : 'w';
      if (game.turn() !== botColor) return;

      setBotThinking(true);
      const startTime = performance.now();
      const targetFen = game.fen();

      try {
        const { bestMove } = await sharedStockfish.getBotMove(
          targetFen,
          activeSkill
        );

        // Ensure game state hasn't changed while thinking
        if (chessRef.current.fen() !== targetFen) {
          setBotThinking(false);
          return;
        }

        // Minimum natural pacing so user clearly perceives bot's move
        const elapsed = performance.now() - startTime;
        if (elapsed < 320) {
          await new Promise((r) => setTimeout(r, 320 - elapsed));
        }
        if (chessRef.current.fen() !== targetFen) {
          setBotThinking(false);
          return;
        }

        let moveObj = null;
        if (bestMove && bestMove.length >= 4) {
          const from = bestMove.slice(0, 2) as Square;
          const to = bestMove.slice(2, 4) as Square;
          const promotion = bestMove[4] as 'q' | 'r' | 'b' | 'n' | undefined;
          moveObj = chessRef.current.move({ from, to, promotion });
        }

        // Safety fallback if engine returned unexpected move
        if (!moveObj) {
          const legal = chessRef.current.moves({ verbose: true });
          if (legal.length > 0) {
            const pick = legal[Math.floor(Math.random() * legal.length)];
            moveObj = chessRef.current.move(pick);
          }
        }

        setBotThinking(false);
        if (!moveObj) return;

        // Add increment to bot's clock
        const inc = activeTimeControlRef.current.incrementSeconds;
        if (inc > 0 && activeTimeControlRef.current.initialSeconds > 0) {
          if (botColor === 'w') {
            setWhiteClock((prev) => (prev !== null ? prev + inc : null));
          } else {
            setBlackClock((prev) => (prev !== null ? prev + inc : null));
          }
        }

        setFen(chessRef.current.fen());
        setLastMove({ from: moveObj.from, to: moveObj.to });
        setPlies(rebuildPliesFromChess(chessRef.current));

        if (chessRef.current.inCheck()) {
          playCheckSound();
        } else if (moveObj.flags.includes('k') || moveObj.flags.includes('q')) {
          playCastleSound();
        } else if (moveObj.captured) {
          playCaptureSound();
        } else {
          playMoveSound();
        }

        checkBoardGameOver(activePlayerColor, activeSkill);
      } catch {
        setBotThinking(false);
      }
    },
    [rebuildPliesFromChess, checkBoardGameOver]
  );

  const startNewGame = useCallback(
    (
      overrideSide?: PlayerSideChoice,
      overrideSkill?: number,
      overrideTcId?: string
    ) => {
      sharedStockfish.stop();
      const chosenSide = overrideSide ?? sideChoice;
      const chosenSkill = overrideSkill ?? skillLevel;
      const chosenTcId = overrideTcId ?? timeControlId;

      const resolvedColor: 'w' | 'b' =
        chosenSide === 'random'
          ? Math.random() < 0.5
            ? 'w'
            : 'b'
          : chosenSide === 'white'
          ? 'w'
          : 'b';

      const tc =
        TIME_CONTROLS.find((t) => t.id === chosenTcId) ?? TIME_CONTROLS[0];
      activeTimeControlRef.current = tc;

      const fresh = new Chess();
      chessRef.current = fresh;
      setPlayerColor(resolvedColor);
      setOrientation(resolvedColor);
      setFen(fresh.fen());
      setPlies([
        {
          ply: 0,
          fen: STARTING_FEN,
          moveSan: 'Start',
          moveUci: '',
          from: '',
          to: '',
          color: 'w',
          moveNumber: 0,
        },
      ]);
      setLastMove(null);
      setGameOverInfo(null);
      setSavedEndedGame(null);
      setBotThinking(false);
      setHintEval(null);
      setHintThinking(false);

      if (tc.initialSeconds > 0) {
        setWhiteClock(tc.initialSeconds);
        setBlackClock(tc.initialSeconds);
      } else {
        setWhiteClock(null);
        setBlackClock(null);
      }

      setPhase('playing');

      // If player chose Black, Stockfish plays first move as White
      if (resolvedColor === 'b') {
        void triggerBotTurn('b', chosenSkill);
      }
    },
    [sideChoice, skillLevel, timeControlId, triggerBotTurn]
  );

  // Support ?autostart=1 for instant start
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (autoStartedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      autoStartedRef.current = true;
      startNewGame('white', skillLevel, timeControlId);
    }
  }, [startNewGame, skillLevel, timeControlId]);

  // Countdown clock ticker
  useEffect(() => {
    if (phase !== 'playing') return;
    if (whiteClock === null || blackClock === null) return;

    const interval = window.setInterval(() => {
      const turn = chessRef.current.turn();
      if (turn === 'w') {
        setWhiteClock((prev) => {
          if (prev === null) return null;
          const next = Math.max(0, prev - 0.1);
          if (next === 0) {
            void finalizeGame('0-1', 'b', 'White ran out of time', playerColor, skillLevel);
          }
          return next;
        });
      } else {
        setBlackClock((prev) => {
          if (prev === null) return null;
          const next = Math.max(0, prev - 0.1);
          if (next === 0) {
            void finalizeGame('1-0', 'w', 'Black ran out of time', playerColor, skillLevel);
          }
          return next;
        });
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [phase, whiteClock !== null, blackClock !== null, finalizeGame, playerColor, skillLevel]);

  const handlePlayerMove = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      if (phase !== 'playing' || botThinking) return false;
      const game = chessRef.current;
      if (game.turn() !== playerColor) return false;

      let moveObj = null;
      try {
        moveObj = game.move({
          from: from as Square,
          to: to as Square,
          promotion: (promotion as 'q' | 'r' | 'b' | 'n') ?? 'q',
        });
      } catch {
        return false;
      }
      if (!moveObj) return false;

      // Immediately clear and halt any active hint search before bot thinks
      sharedStockfish.stop();
      setHintEval(null);
      setHintThinking(false);

      // Apply increment to player clock
      const inc = activeTimeControlRef.current.incrementSeconds;
      if (inc > 0 && activeTimeControlRef.current.initialSeconds > 0) {
        if (playerColor === 'w') {
          setWhiteClock((prev) => (prev !== null ? prev + inc : null));
        } else {
          setBlackClock((prev) => (prev !== null ? prev + inc : null));
        }
      }

      setFen(game.fen());
      setLastMove({ from: moveObj.from, to: moveObj.to });
      setPlies(rebuildPliesFromChess(game));

      if (game.inCheck()) {
        playCheckSound();
      } else if (moveObj.flags.includes('k') || moveObj.flags.includes('q')) {
        playCastleSound();
      } else if (moveObj.captured) {
        playCaptureSound();
      } else {
        playMoveSound();
      }

      const ended = checkBoardGameOver(playerColor, skillLevel);
      if (!ended) {
        void triggerBotTurn(playerColor, skillLevel);
      }

      return true;
    },
    [
      phase,
      botThinking,
      playerColor,
      skillLevel,
      rebuildPliesFromChess,
      checkBoardGameOver,
      triggerBotTurn,
    ]
  );

  const handleUndo = useCallback(() => {
    if (phase !== 'playing') return;
    sharedStockfish.stop();
    setBotThinking(false);

    const game = chessRef.current;
    if (game.history().length === 0) return;

    // Pop until it is player's turn again (usually 2 plies, or 1 if bot was still thinking)
    if (game.turn() === playerColor && game.history().length >= 2) {
      game.undo();
      game.undo();
    } else {
      game.undo();
    }

    const updatedPlies = rebuildPliesFromChess(game);
    const last = updatedPlies[updatedPlies.length - 1];
    setFen(game.fen());
    setPlies(updatedPlies);
    setLastMove(last && last.ply > 0 ? { from: last.from, to: last.to } : null);
    playMoveSound();

    // If player is Black and undid back to ply 0, let bot move again
    if (game.turn() !== playerColor) {
      void triggerBotTurn(playerColor, skillLevel);
    }
  }, [phase, playerColor, skillLevel, rebuildPliesFromChess, triggerBotTurn]);

  const handleResign = useCallback(() => {
    if (phase !== 'playing') return;
    const winner: 'w' | 'b' = playerColor === 'w' ? 'b' : 'w';
    const result: GameResult = winner === 'w' ? '1-0' : '0-1';
    void finalizeGame(result, winner, 'Resignation', playerColor, skillLevel);
  }, [phase, playerColor, skillLevel, finalizeGame]);

  const handleReturnToSetup = useCallback(() => {
    sharedStockfish.stop();
    setBotThinking(false);
    setHintEval(null);
    setHintThinking(false);
    setPhase('setup');
    setGameOverInfo(null);
  }, []);

  const toggleSound = useCallback(() => {
    setSoundOn((prev) => {
      const next = !prev;
      setSoundEnabled(next);
      return next;
    });
  }, []);

  const toggleLiveHints = useCallback(() => {
    setShowLiveHints((prev) => {
      const next = !prev;
      if (!next) {
        if (!botThinking) {
          sharedStockfish.stop();
        }
        setHintEval(null);
        setHintThinking(false);
      }
      return next;
    });
  }, [botThinking]);

  const material = useMemo(() => computeMaterialBalance(fen), [fen]);
  const turn = useMemo(() => (fen.split(' ')[1] === 'b' ? 'b' : 'w'), [fen]);

  // Live visual best-move hint computation on the player's turn
  useEffect(() => {
    if (
      !showLiveHints ||
      phase !== 'playing' ||
      botThinking ||
      turn !== playerColor
    ) {
      setHintEval(null);
      setHintThinking(false);
      return;
    }

    let cancelled = false;
    setHintThinking(true);
    setHintEval(null);

    const targetFen = fen;
    const timer = window.setTimeout(() => {
      void sharedStockfish
        .analyzePosition(
          targetFen,
          12,
          (progressEv) => {
            if (!cancelled && chessRef.current.fen() === targetFen) {
              setHintEval(progressEv);
            }
          },
          1000
        )
        .then((finalEv) => {
          if (!cancelled && chessRef.current.fen() === targetFen) {
            if (finalEv) setHintEval(finalEv);
            setHintThinking(false);
          }
        })
        .catch(() => {
          if (!cancelled) setHintThinking(false);
        });
    }, 100);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [showLiveHints, phase, botThinking, turn, playerColor, fen]);

  const hintArrow = useMemo(() => {
    if (
      !showLiveHints ||
      phase !== 'playing' ||
      botThinking ||
      turn !== playerColor ||
      !hintEval?.bestMoveUci ||
      hintEval.bestMoveUci.length < 4
    ) {
      return null;
    }
    return {
      from: hintEval.bestMoveUci.slice(0, 2),
      to: hintEval.bestMoveUci.slice(2, 4),
      color: 'rgba(52, 211, 153, 0.88)',
    };
  }, [showLiveHints, phase, botThinking, turn, playerColor, hintEval]);

  const hintMoveSan = useMemo(() => {
    if (!hintArrow || !hintEval?.bestMoveUci) return '';
    return uciToSanForFen(fen, hintEval.bestMoveUci);
  }, [hintArrow, hintEval, fen]);
  const topColor: 'w' | 'b' = orientation === 'w' ? 'b' : 'w';
  const bottomColor: 'w' | 'b' = orientation;

  const getPlayerMeta = (color: 'w' | 'b') => {
    const isHuman = phase === 'setup' ? color === 'w' : color === playerColor;
    const name = isHuman ? 'You' : `Stockfish · Level ${skillLevel}`;
    const subtitle = isHuman ? undefined : `~${skillLevelToElo(skillLevel)} Elo`;
    const captured =
      color === 'w' ? material.capturedByWhite : material.capturedByBlack;
    const adv =
      color === 'w' ? material.whiteAdvantage : -material.whiteAdvantage;
    const clock = color === 'w' ? whiteClock : blackClock;
    const isTurn = phase === 'playing' && turn === color;
    const isThinking = isTurn && !isHuman && botThinking;
    return { name, subtitle, captured, adv, clock, isTurn, isThinking };
  };

  const topPlayer = getPlayerMeta(topColor);
  const bottomPlayer = getPlayerMeta(bottomColor);
  const totalMovesPlayed = Math.max(0, plies.length - 1);

  return (
    <main className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_370px] gap-6 items-start">
        {/* Left/Center: Board Column */}
        <div className="w-full max-w-[600px] mx-auto flex flex-col gap-2.5">
          <PlayerBar
            name={topPlayer.name}
            subtitle={topPlayer.subtitle}
            color={topColor}
            isTurn={topPlayer.isTurn}
            isThinking={topPlayer.isThinking}
            capturedPieces={topPlayer.captured}
            materialAdvantage={topPlayer.adv}
            clockSeconds={topPlayer.clock}
          />

          <div className="relative">
            <ChessBoardWrapper
              fen={fen}
              orientation={orientation}
              interactive={phase === 'playing' && !botThinking}
              allowedColor={playerColor}
              lastMove={lastMove}
              bestMoveArrow={hintArrow}
              onMove={handlePlayerMove}
            />

            {/* Game Over Modal anchored cleanly over board */}
            {phase === 'gameover' && gameOverInfo && (
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="game-over-heading"
                className="absolute inset-0 z-40 bg-black/70 flex items-center justify-center p-4"
              >
                <div className="w-full max-w-sm rounded-lg bg-[#211F1C] border border-white/15 p-6 shadow-2xl text-center">
                  <p className="text-xs font-medium text-[#A8A298]">
                    {gameOverInfo.reason}
                  </p>
                  <h2
                    id="game-over-heading"
                    className="font-display text-2xl font-semibold text-[#F4F1EA] mt-1"
                  >
                    {gameOverInfo.playerOutcome === 'win'
                      ? 'Victory'
                      : gameOverInfo.playerOutcome === 'loss'
                      ? 'Defeat'
                      : 'Draw'}
                  </h2>

                  <div className="mt-4 py-3 border-y border-white/[0.08] grid grid-cols-3 gap-2 text-center">
                    <div>
                      <div className="font-mono text-base font-semibold tabular-nums text-[#F4F1EA]">
                        {gameOverInfo.result}
                      </div>
                      <div className="text-[11px] text-[#8E887E]">Result</div>
                    </div>
                    <div>
                      <div className="font-mono text-base font-semibold tabular-nums text-[#F4F1EA]">
                        {Math.ceil(totalMovesPlayed / 2)}
                      </div>
                      <div className="text-[11px] text-[#8E887E]">Moves</div>
                    </div>
                    <div>
                      <div className="font-mono text-base font-semibold tabular-nums text-[#E2B75B]">
                        Lvl {skillLevel}
                      </div>
                      <div className="text-[11px] text-[#8E887E]">Stockfish</div>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-col gap-2.5">
                    {savedEndedGame && (
                      <button
                        type="button"
                        onClick={() => onAnalyzeGame(savedEndedGame)}
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-[#C89B3C] hover:bg-[#D9AC4C] text-[#161512] text-sm font-semibold transition-colors"
                      >
                        <BarChart2 className="w-4 h-4" aria-hidden="true" />
                        <span>Analyze Game</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startNewGame()}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-[#2B2824] hover:bg-[#36322C] text-[#F4F1EA] text-sm font-medium border border-white/10 transition-colors"
                    >
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                      <span>Play Again</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleReturnToSetup}
                      className="py-1.5 text-xs text-[#A8A298] hover:text-[#F4F1EA] transition-colors"
                    >
                      Change Difficulty or Side
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <PlayerBar
            name={bottomPlayer.name}
            subtitle={bottomPlayer.subtitle}
            color={bottomColor}
            isTurn={bottomPlayer.isTurn}
            isThinking={bottomPlayer.isThinking}
            capturedPieces={bottomPlayer.captured}
            materialAdvantage={bottomPlayer.adv}
            clockSeconds={bottomPlayer.clock}
          />
        </div>

        {/* Right Panel: Setup or Active Controls */}
        <aside className="w-full rounded-lg bg-[#211F1C] border border-white/[0.08] p-5 flex flex-col gap-5 lg:min-h-[600px]">
          {phase === 'setup' ? (
            <>
              <div>
                <h1 className="font-display text-2xl font-semibold text-[#F4F1EA] leading-tight">
                  Play vs Stockfish
                </h1>
                <p className="text-sm text-[#A8A298] mt-1.5 leading-relaxed">
                  Configure opponent strength, side, and clock. Runs locally in a dedicated Web Worker.
                </p>
              </div>

              <div className="space-y-5 border-t border-white/[0.08] pt-5">
                {/* Side selector */}
                <div>
                  <span className="block text-xs font-medium text-[#D6D0C4] mb-2">
                    Play as
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-md bg-[#161512] border border-white/[0.06]">
                    {(
                      [
                        { id: 'white', label: 'White' },
                        { id: 'random', label: 'Random' },
                        { id: 'black', label: 'Black' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={sideChoice === opt.id}
                        onClick={() => setSideChoice(opt.id)}
                        className={`py-2 px-3 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                          sideChoice === opt.id
                            ? 'bg-[#2B2824] text-[#F4F1EA] ring-1 ring-[#C89B3C]/50'
                            : 'text-[#A8A298] hover:text-[#F4F1EA]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Stockfish Skill Level slider */}
                <div>
                  <div className="flex items-baseline justify-between mb-2">
                    <label
                      htmlFor="stockfish-level-slider"
                      className="text-xs font-medium text-[#D6D0C4]"
                    >
                      Engine Strength
                    </label>
                    <span className="font-mono text-xs tabular-nums text-[#E2B75B]">
                      Level {skillLevel} · ~{skillLevelToElo(skillLevel)} Elo
                    </span>
                  </div>
                  <input
                    id="stockfish-level-slider"
                    type="range"
                    min={1}
                    max={20}
                    step={1}
                    value={skillLevel}
                    onChange={(e) => setSkillLevel(Number(e.target.value))}
                    className="w-full accent-[#C89B3C] cursor-pointer"
                  />
                  <div className="flex justify-between text-[11px] font-mono tabular-nums text-[#7C766C] mt-1">
                    <span>1 · Beginner</span>
                    <span>10 · Club</span>
                    <span>20 · GM</span>
                  </div>
                </div>

                {/* Time Control */}
                <div>
                  <span className="block text-xs font-medium text-[#D6D0C4] mb-2">
                    Time Control
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-1.5">
                    {TIME_CONTROLS.map((tc) => (
                      <button
                        key={tc.id}
                        type="button"
                        aria-pressed={timeControlId === tc.id}
                        onClick={() => setTimeControlId(tc.id)}
                        className={`py-2 px-3 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                          timeControlId === tc.id
                            ? 'bg-[#2B2824] text-[#F4F1EA] border-[#C89B3C]/60'
                            : 'bg-[#181613] text-[#A8A298] border-white/[0.06] hover:text-[#F4F1EA]'
                        }`}
                      >
                        {tc.label}
                      </button>
                    ))}
                  </div>
                </div>
                {/* Live Visual Hints option */}
                <div className="flex items-center justify-between gap-3 pt-1">
                  <div>
                    <span className="block text-xs font-medium text-[#D6D0C4]">
                      Live Best-Move Hints
                    </span>
                    <span className="block text-[11px] text-[#8E887E]">
                      Show Stockfish&apos;s suggested move arrow on your turn
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showLiveHints}
                    aria-label="Live Best-Move Hints"
                    onClick={toggleLiveHints}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                      showLiveHints
                        ? 'bg-[#C89B3C] border-[#C89B3C]'
                        : 'bg-[#161512] border-white/15'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block h-4 w-4 rounded-full transition-transform ${
                        showLiveHints
                          ? 'translate-x-5 bg-[#161512]'
                          : 'translate-x-1 bg-[#A8A298]'
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="mt-auto pt-4 border-t border-white/[0.08] flex flex-col gap-3">
                <button
                  type="button"
                  data-start="true"
                  onClick={() => startNewGame()}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-md bg-[#C89B3C] hover:bg-[#D9AC4C] text-[#161512] text-sm font-semibold transition-colors"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>Start Game</span>
                </button>

                <div className="flex items-center justify-between text-xs text-[#A8A298]">
                  <span>Audio feedback</span>
                  <button
                    type="button"
                    onClick={toggleSound}
                    className="inline-flex items-center gap-1.5 text-[#D6D0C4] hover:text-[#F4F1EA]"
                  >
                    {soundOn ? (
                      <>
                        <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Sound On</span>
                      </>
                    ) : (
                      <>
                        <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Muted</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Active Match Header */}
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
                <div>
                  <h1 className="font-display text-lg font-semibold text-[#F4F1EA]">
                    Live Match
                  </h1>
                  <p className="text-xs text-[#A8A298] mt-0.5">
                    Stockfish Level {skillLevel} · {activeTimeControlRef.current.label}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={showLiveHints}
                    aria-label={
                      showLiveHints ? 'Disable live hints' : 'Enable live hints'
                    }
                    onClick={toggleLiveHints}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                      showLiveHints
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : 'bg-[#181613] hover:bg-[#2B2824] text-[#A8A298] hover:text-[#F4F1EA] border-white/[0.08]'
                    }`}
                  >
                    <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Hints</span>
                  </button>
                  <button
                    type="button"
                    aria-label={
                      soundOn ? 'Mute sound effects' : 'Enable sound effects'
                    }
                    onClick={toggleSound}
                    className="p-2 rounded-md bg-[#181613] hover:bg-[#2B2824] text-[#D6D0C4] border border-white/[0.08] transition-colors"
                  >
                    {soundOn ? (
                      <Volume2 className="w-4 h-4" />
                    ) : (
                      <VolumeX className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Optional Live Hint Banner */}
              {showLiveHints && phase === 'playing' && (
                <div
                  data-testid="live-hint-banner"
                  className="flex items-center justify-between gap-2 rounded-md bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs"
                >
                  <span className="text-[#D6D0C4]">
                    {botThinking || turn !== playerColor ? (
                      'Waiting for Stockfish reply…'
                    ) : hintMoveSan ? (
                      <>
                        Best move:{' '}
                        <strong className="font-mono font-semibold text-emerald-300">
                          {hintMoveSan}
                        </strong>
                      </>
                    ) : hintThinking ? (
                      'Finding best move…'
                    ) : (
                      'Hint ready on your turn'
                    )}
                  </span>
                  {hintEval && !botThinking && turn === playerColor && (
                    <span className="font-mono tabular-nums text-[11px] text-emerald-300/90 shrink-0">
                      {formatEval(hintEval.evalScore, hintEval.mateIn)}
                    </span>
                  )}
                </div>
              )}

              {/* Move List */}
              <div className="flex-1 min-h-[260px] max-h-[360px] flex flex-col bg-[#181613] rounded-md border border-white/[0.06] p-2">
                <MoveList
                  plies={plies}
                  currentPly={totalMovesPlayed}
                  onSelectPly={() => {
                    // During live game, move list displays live progression
                  }}
                  emptyMessage={
                    playerColor === 'w'
                      ? 'Your turn as White. Click or drag a piece to open.'
                      : 'Stockfish is playing the opening move…'
                  }
                />
              </div>

              {/* In-Game Controls */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  disabled={phase !== 'playing' || totalMovesPlayed === 0}
                  onClick={handleUndo}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md bg-[#2B2824] hover:bg-[#36322C] disabled:opacity-40 text-xs font-medium text-[#F4F1EA] border border-white/[0.08] transition-colors whitespace-nowrap"
                >
                  <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Undo Move</span>
                </button>

                <button
                  type="button"
                  onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md bg-[#2B2824] hover:bg-[#36322C] text-xs font-medium text-[#F4F1EA] border border-white/[0.08] transition-colors whitespace-nowrap"
                >
                  <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Flip Board</span>
                </button>

                <button
                  type="button"
                  disabled={phase !== 'playing'}
                  onClick={handleResign}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-40 text-xs font-medium text-rose-300 border border-rose-500/30 transition-colors whitespace-nowrap"
                >
                  <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Resign</span>
                </button>

                <button
                  type="button"
                  onClick={handleReturnToSetup}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md bg-[#2B2824] hover:bg-[#36322C] text-xs font-medium text-[#F4F1EA] border border-white/[0.08] transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>New Game</span>
                </button>
              </div>
            </>
          )}
        </aside>
      </div>
    </main>
  );
};
