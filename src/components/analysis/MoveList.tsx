import React, { useEffect, useRef } from 'react';
import type { MoveAnalysis, ParsedPly } from '../../types/chess';
import { CLASSIFICATION_META, formatEval } from '../../utils/classification';

interface MoveListProps {
  plies: ParsedPly[];
  analyses?: MoveAnalysis[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
  emptyMessage?: string;
}

interface MoveRow {
  moveNumber: number;
  white?: ParsedPly;
  black?: ParsedPly;
}

export const MoveList: React.FC<MoveListProps> = ({
  plies,
  analyses,
  currentPly,
  onSelectPly,
  emptyMessage = 'No moves played yet.',
}) => {
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({
      block: 'nearest',
      behavior: 'smooth',
    });
  }, [currentPly]);

  const analysisByPly = React.useMemo(() => {
    const map = new Map<number, MoveAnalysis>();
    if (analyses) {
      for (const a of analyses) {
        map.set(a.ply, a);
      }
    }
    return map;
  }, [analyses]);

  const rows = React.useMemo<MoveRow[]>(() => {
    const movePlies = plies.filter((p) => p.ply > 0);
    const list: MoveRow[] = [];
    for (let i = 0; i < movePlies.length; i += 2) {
      list.push({
        moveNumber: Math.floor(i / 2) + 1,
        white: movePlies[i],
        black: movePlies[i + 1],
      });
    }
    return list;
  }, [plies]);

  if (rows.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center py-8 px-4 text-center">
        <p className="text-xs text-[#8E887E]">{emptyMessage}</p>
      </div>
    );
  }

  const renderCell = (item: ParsedPly | undefined) => {
    if (!item) return <div />;
    const isActive = item.ply === currentPly;
    const analysis = analysisByPly.get(item.ply);
    const clsMeta = analysis?.classification
      ? CLASSIFICATION_META[analysis.classification]
      : null;

    return (
      <button
        ref={isActive ? activeRef : undefined}
        type="button"
        onClick={() => onSelectPly(item.ply)}
        aria-label={`Move ${item.moveNumber} ${item.color === 'w' ? 'White' : 'Black'} ${item.moveSan}`}
        aria-current={isActive ? 'step' : undefined}
        className={`w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded text-left font-mono text-xs tabular-nums transition-colors ${
          isActive
            ? 'bg-[#C89B3C]/25 text-[#F4F1EA] ring-1 ring-[#C89B3C]/60'
            : 'text-[#D6D0C4] hover:bg-white/[0.06]'
        }`}
      >
        <span className="flex items-center gap-1.5 truncate">
          <span className="font-medium">{item.moveSan}</span>
          {clsMeta && (
            <span
              className={`text-[11px] font-semibold ${clsMeta.textClass}`}
              title={clsMeta.label}
            >
              {clsMeta.symbol}
            </span>
          )}
        </span>
        {analysis && (
          <span className="text-[10px] text-[#8E887E] shrink-0">
            {formatEval(analysis.evalScore, analysis.mateIn)}
          </span>
        )}
      </button>
    );
  };

  return (
    <div
      data-testid="move-list"
      className="flex-1 overflow-y-auto divide-y divide-white/[0.04] pr-1"
    >
      {rows.map((row) => (
        <div
          key={row.moveNumber}
          className="grid grid-cols-[2.25rem_1fr_1fr] items-center gap-1 py-0.5"
        >
          <span className="text-[11px] font-mono tabular-nums text-[#7C766C] pl-1.5">
            {row.moveNumber}.
          </span>
          {renderCell(row.white)}
          {renderCell(row.black)}
        </div>
      ))}
    </div>
  );
};
