import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import type { MoveClassification } from '../../types/chess';
import { CLASSIFICATION_META } from '../../utils/classification';
import { ChessPieceSvg, type PieceCode } from './ChessPieceSvg';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

const PIECE_NAMES: Record<string, string> = {
  k: 'King',
  q: 'Queen',
  r: 'Rook',
  b: 'Bishop',
  n: 'Knight',
  p: 'Pawn',
};

export interface BoardArrow {
  from: string;
  to: string;
  color?: string;
}

export interface MoveBadgeOverlay {
  square: string;
  classification: MoveClassification;
}

interface ChessBoardWrapperProps {
  fen: string;
  orientation: 'w' | 'b';
  interactive?: boolean;
  allowedColor?: 'w' | 'b' | 'both';
  lastMove?: { from: string; to: string } | null;
  bestMoveArrow?: BoardArrow | null;
  moveBadge?: MoveBadgeOverlay | null;
  onMove?: (from: string, to: string, promotion?: string) => boolean;
}

function squareToGridCoords(
  sq: string,
  orientation: 'w' | 'b'
): { x: number; y: number } | null {
  if (sq.length < 2) return null;
  const fileIdx = FILES.indexOf(sq[0] as (typeof FILES)[number]);
  const rankIdx = RANKS.indexOf(sq[1] as (typeof RANKS)[number]);
  if (fileIdx === -1 || rankIdx === -1) return null;

  const col = orientation === 'w' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'w' ? rankIdx : 7 - rankIdx;
  return { x: col + 0.5, y: row + 0.5 };
}

export const ChessBoardWrapper: React.FC<ChessBoardWrapperProps> = ({
  fen,
  orientation,
  interactive = true,
  allowedColor = 'both',
  lastMove = null,
  bestMoveArrow = null,
  moveBadge = null,
  onMove,
}) => {
  const boardRef = useRef<HTMLDivElement>(null);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: string;
    to: string;
    color: 'w' | 'b';
  } | null>(null);
  const [dragState, setDragState] = useState<{
    from: string;
    piece: PieceCode;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);

  const chess = useMemo(() => {
    const c = new Chess();
    try {
      c.load(fen);
    } catch {
      // fallback to starting position if invalid
    }
    return c;
  }, [fen]);

  const turn = chess.turn();
  const inCheck = chess.inCheck();

  // Map square -> PieceCode
  const boardMap = useMemo(() => {
    const map = new Map<string, PieceCode>();
    const grid = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const cell = grid[r][f];
        if (cell) {
          const code = `${cell.color}${cell.type.toUpperCase()}` as PieceCode;
          map.set(cell.square, code);
        }
      }
    }
    return map;
  }, [chess]);

  // King square in check
  const checkedKingSquare = useMemo(() => {
    if (!inCheck) return null;
    const targetCode = `${turn}K` as PieceCode;
    for (const [sq, code] of boardMap.entries()) {
      if (code === targetCode) return sq;
    }
    return null;
  }, [inCheck, turn, boardMap]);

  // Compute legal destinations for active square (selected or dragging)
  const activeOrigin = dragState?.from ?? selectedSquare;
  const legalTargets = useMemo(() => {
    if (!interactive || !activeOrigin) return new Map<string, boolean>();
    const piece = boardMap.get(activeOrigin);
    if (!piece) return new Map<string, boolean>();
    const pieceColor = piece[0] as 'w' | 'b';
    if (pieceColor !== turn) return new Map<string, boolean>();
    if (allowedColor !== 'both' && pieceColor !== allowedColor) {
      return new Map<string, boolean>();
    }

    const moves = chess.moves({
      square: activeOrigin as Square,
      verbose: true,
    });
    const map = new Map<string, boolean>();
    for (const m of moves) {
      map.set(m.to, Boolean(m.captured));
    }
    return map;
  }, [interactive, activeOrigin, boardMap, turn, allowedColor, chess]);

  const attemptMove = useCallback(
    (from: string, to: string) => {
      if (!interactive || !onMove) return;
      const moves = chess.moves({ square: from as Square, verbose: true });
      const matching = moves.filter((m) => m.to === to);
      if (matching.length === 0) return;

      const needsPromotion = matching.some((m) => Boolean(m.promotion));
      if (needsPromotion) {
        const piece = boardMap.get(from);
        setPendingPromotion({
          from,
          to,
          color: (piece?.[0] as 'w' | 'b') ?? turn,
        });
        setSelectedSquare(null);
        return;
      }

      const ok = onMove(from, to);
      if (ok) {
        setSelectedSquare(null);
      }
    },
    [interactive, onMove, chess, boardMap, turn]
  );

  const handleSquareClick = useCallback(
    (square: string) => {
      if (!interactive || pendingPromotion) return;

      // If clicking a legal target of the currently selected square, execute move
      if (selectedSquare && legalTargets.has(square)) {
        attemptMove(selectedSquare, square);
        return;
      }

      // Clicking the same square deselects
      if (selectedSquare === square) {
        setSelectedSquare(null);
        return;
      }

      // Otherwise select piece if it belongs to current side and allowedColor
      const piece = boardMap.get(square);
      if (piece) {
        const color = piece[0] as 'w' | 'b';
        if (color === turn && (allowedColor === 'both' || color === allowedColor)) {
          setSelectedSquare(square);
          return;
        }
      }

      setSelectedSquare(null);
    },
    [interactive, pendingPromotion, selectedSquare, legalTargets, attemptMove, boardMap, turn, allowedColor]
  );

  const getSquareFromPoint = useCallback(
    (clientX: number, clientY: number): string | null => {
      const el = boardRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const relX = clientX - rect.left;
      const relY = clientY - rect.top;
      if (relX < 0 || relY < 0 || relX > rect.width || relY > rect.height) {
        return null;
      }
      const col = Math.min(7, Math.max(0, Math.floor((relX / rect.width) * 8)));
      const row = Math.min(7, Math.max(0, Math.floor((relY / rect.height) * 8)));
      const file = orientation === 'w' ? FILES[col] : FILES[7 - col];
      const rank = orientation === 'w' ? RANKS[row] : RANKS[7 - row];
      return `${file}${rank}`;
    },
    [orientation]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent, square: string) => {
      if (!interactive || pendingPromotion || e.button !== 0) return;
      const piece = boardMap.get(square);
      if (!piece) return;
      const color = piece[0] as 'w' | 'b';
      if (color !== turn) return;
      if (allowedColor !== 'both' && color !== allowedColor) return;

      const startX = e.clientX;
      const startY = e.clientY;
      let hasMoved = false;

      const onPointerMove = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        if (!hasMoved && Math.hypot(dx, dy) > 6) {
          hasMoved = true;
          setSelectedSquare(square);
        }
        if (hasMoved) {
          setDragState({
            from: square,
            piece,
            x: moveEvent.clientX,
            y: moveEvent.clientY,
            moved: true,
          });
        }
      };

      const onPointerUp = (upEvent: PointerEvent) => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);

        if (hasMoved) {
          const targetSq = getSquareFromPoint(upEvent.clientX, upEvent.clientY);
          setDragState(null);
          if (targetSq && targetSq !== square) {
            attemptMove(square, targetSq);
          }
        }
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
    },
    [interactive, pendingPromotion, boardMap, turn, allowedColor, getSquareFromPoint, attemptMove]
  );

  const displayedRanks = orientation === 'w' ? RANKS : [...RANKS].reverse();
  const displayedFiles = orientation === 'w' ? FILES : [...FILES].reverse();

  const arrowCoords = useMemo(() => {
    if (!bestMoveArrow) return null;
    const from = squareToGridCoords(bestMoveArrow.from, orientation);
    const to = squareToGridCoords(bestMoveArrow.to, orientation);
    if (!from || !to) return null;

    // Shorten tip slightly so arrowhead sits cleanly centered on target square
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.01) return null;
    const shorten = 0.24;
    const endX = to.x - (dx / dist) * shorten;
    const endY = to.y - (dy / dist) * shorten;
    return { x1: from.x, y1: from.y, x2: endX, y2: endY };
  }, [bestMoveArrow, orientation]);

  return (
    <div
      ref={boardRef}
      data-testid="chessboard"
      data-fen={fen}
      data-orientation={orientation}
      className="relative aspect-square w-full select-none rounded-md overflow-hidden shadow-[0_12px_40px_rgba(0,0,0,0.45)] ring-1 ring-white/10 touch-none"
    >
      <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
        {displayedRanks.map((rank, rowIdx) =>
          displayedFiles.map((file, colIdx) => {
            const square = `${file}${rank}`;
            const fileIdx = FILES.indexOf(file);
            const rankIdx = RANKS.indexOf(rank);
            const isLight = (fileIdx + rankIdx) % 2 === 0;
            const piece = boardMap.get(square);

            const isSelected = selectedSquare === square;
            const isLastMove =
              lastMove?.from === square || lastMove?.to === square;
            const isLegalTarget = legalTargets.has(square);
            const isCaptureTarget = legalTargets.get(square) === true;
            const isKingChecked = checkedKingSquare === square;
            const isBeingDragged = dragState?.from === square && dragState.moved;

            let bgColor = isLight ? '#EAD9BC' : '#A97D56';
            if (isSelected) {
              bgColor = isLight ? '#E6C86E' : '#C89B3C';
            } else if (isLastMove) {
              bgColor = isLight ? '#E8D27C' : '#B99848';
            }

            const pieceDesc = piece
              ? `${piece[0] === 'w' ? 'White' : 'Black'} ${PIECE_NAMES[piece[1].toLowerCase()]}`
              : 'empty';

            const badgeMeta =
              moveBadge && moveBadge.square === square
                ? CLASSIFICATION_META[moveBadge.classification]
                : null;

            return (
              <button
                key={square}
                type="button"
                aria-label={`Square ${square}, ${pieceDesc}`}
                data-square={square}
                onClick={() => handleSquareClick(square)}
                onPointerDown={(e) => handlePointerDown(e, square)}
                style={{ backgroundColor: bgColor }}
                className="relative w-full h-full flex items-center justify-center p-0 border-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#F4F1EA] transition-colors duration-100"
              >
                {/* Check radial glow */}
                {isKingChecked && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(239,68,68,0.85) 0%, rgba(220,38,38,0.45) 55%, transparent 80%)',
                    }}
                  />
                )}

                {/* Rank coordinate on left edge */}
                {colIdx === 0 && (
                  <span
                    aria-hidden="true"
                    className={`absolute top-0.5 left-1 text-[10px] font-mono font-semibold leading-none pointer-events-none ${
                      isLight ? 'text-[#8C6543]' : 'text-[#EAD9BC]/90'
                    }`}
                  >
                    {rank}
                  </span>
                )}

                {/* File coordinate on bottom edge */}
                {rowIdx === 7 && (
                  <span
                    aria-hidden="true"
                    className={`absolute bottom-0.5 right-1 text-[10px] font-mono font-semibold leading-none pointer-events-none ${
                      isLight ? 'text-[#8C6543]' : 'text-[#EAD9BC]/90'
                    }`}
                  >
                    {file}
                  </span>
                )}

                {/* Piece */}
                {piece && (
                  <span
                    className={`relative z-10 w-[86%] h-[86%] pointer-events-none transition-transform duration-150 ${
                      isBeingDragged ? 'opacity-25 scale-95' : 'opacity-100'
                    }`}
                  >
                    <ChessPieceSvg piece={piece} />
                  </span>
                )}

                {/* Legal move hint (dot for quiet move, ring for capture) */}
                {isLegalTarget && !isCaptureTarget && (
                  <span
                    aria-hidden="true"
                    className="relative z-20 w-[30%] h-[30%] rounded-full bg-black/25 pointer-events-none"
                  />
                )}
                {isLegalTarget && isCaptureTarget && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-[5%] z-20 rounded-full border-[5px] border-black/25 pointer-events-none"
                  />
                )}

                {/* Classification badge overlay on destination square */}
                {badgeMeta && (
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: badgeMeta.color }}
                    className="absolute top-0.5 right-0.5 z-30 min-w-[20px] h-[20px] px-1 rounded-full flex items-center justify-center text-[10px] font-bold text-[#161512] shadow-md pointer-events-none leading-none"
                  >
                    {badgeMeta.symbol}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Best Move Arrow SVG Overlay */}
      {arrowCoords && (
        <svg
          viewBox="0 0 8 8"
          className="absolute inset-0 w-full h-full pointer-events-none z-20"
          data-testid="best-move-arrow"
          aria-hidden="true"
        >
          <defs>
            <marker
              id="my-chess-arrowhead"
              markerWidth="3.5"
              markerHeight="3.5"
              refX="1.8"
              refY="1.75"
              orient="auto"
            >
              <polygon
                points="0 0.2, 3.2 1.75, 0 3.3"
                fill={bestMoveArrow?.color ?? 'rgba(52, 211, 153, 0.88)'}
              />
            </marker>
          </defs>
          <line
            x1={arrowCoords.x1}
            y1={arrowCoords.y1}
            x2={arrowCoords.x2}
            y2={arrowCoords.y2}
            stroke={bestMoveArrow?.color ?? 'rgba(52, 211, 153, 0.82)'}
            strokeWidth="0.19"
            strokeLinecap="round"
            markerEnd="url(#my-chess-arrowhead)"
          />
        </svg>
      )}

      {/* Dragged piece ghost */}
      {dragState && dragState.moved && (
        <div
          aria-hidden="true"
          className="fixed z-50 pointer-events-none w-16 h-16 -translate-x-1/2 -translate-y-1/2"
          style={{ left: dragState.x, top: dragState.y }}
        >
          <ChessPieceSvg piece={dragState.piece} />
        </div>
      )}

      {/* Pawn Promotion Overlay */}
      {pendingPromotion && (
        <div
          role="dialog"
          aria-label="Choose promotion piece"
          className="absolute inset-0 z-40 bg-black/65 flex items-center justify-center p-4"
        >
          <div className="bg-[#211F1C] border border-white/15 rounded-lg p-4 shadow-2xl">
            <p className="text-sm font-medium text-[#F4F1EA] mb-3 text-center">
              Promote pawn to
            </p>
            <div className="grid grid-cols-4 gap-2">
              {(['q', 'r', 'b', 'n'] as const).map((promo) => {
                const code = `${pendingPromotion.color}${promo.toUpperCase()}` as PieceCode;
                return (
                  <button
                    key={promo}
                    type="button"
                    aria-label={`Promote to ${PIECE_NAMES[promo]}`}
                    onClick={() => {
                      onMove?.(pendingPromotion.from, pendingPromotion.to, promo);
                      setPendingPromotion(null);
                    }}
                    className="w-14 h-14 p-1.5 rounded-md bg-[#2B2824] hover:bg-[#3A352E] border border-white/10 transition-colors"
                  >
                    <ChessPieceSvg piece={code} />
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromotion(null)}
              className="mt-3 w-full py-1.5 text-xs text-[#A8A298] hover:text-[#F4F1EA] transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
