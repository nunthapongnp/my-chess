import React from 'react';
import { formatClockTime } from '../../utils/pgnParser';

const UNICODE_PIECES: Record<string, string> = {
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
};

interface PlayerBarProps {
  name: string;
  subtitle?: string;
  color: 'w' | 'b';
  isTurn: boolean;
  isThinking?: boolean;
  capturedPieces: string[];
  materialAdvantage: number; // positive means THIS player is ahead
  clockSeconds?: number | null;
}

export const PlayerBar: React.FC<PlayerBarProps> = ({
  name,
  subtitle,
  color,
  isTurn,
  isThinking = false,
  capturedPieces,
  materialAdvantage,
  clockSeconds = null,
}) => {
  const isLowTime = clockSeconds !== null && clockSeconds > 0 && clockSeconds < 20;

  return (
    <div
      className={`flex items-center justify-between gap-3 px-3 py-2 rounded-md border transition-colors ${
        isTurn
          ? 'bg-[#25221E] border-[#C89B3C]/50'
          : 'bg-[#1C1A17] border-white/[0.06]'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {/* Piece color square marker */}
        <span
          aria-hidden="true"
          className={`w-3.5 h-3.5 rounded-[3px] shrink-0 border ${
            color === 'w'
              ? 'bg-[#FAF6EE] border-white/40'
              : 'bg-[#24211E] border-white/25'
          }`}
        />

        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm">
            <span className="font-semibold text-[#F4F1EA] truncate">{name}</span>
            {subtitle && (
              <>
                <span aria-hidden="true" className="text-[#6E685F]">
                  ·
                </span>
                <span className="text-xs text-[#A8A298] whitespace-nowrap">
                  {subtitle}
                </span>
              </>
            )}
            {isTurn && (
              <>
                <span aria-hidden="true" className="text-[#6E685F]">
                  ·
                </span>
                <span className="text-xs font-medium text-[#E2B75B] whitespace-nowrap">
                  {isThinking ? 'Thinking…' : 'To move'}
                </span>
              </>
            )}
          </div>

          {(capturedPieces.length > 0 || materialAdvantage > 0) && (
            <div className="flex items-center gap-1.5 mt-0.5 text-xs text-[#A8A298] leading-none">
              <span className="tracking-tighter opacity-90">
                {capturedPieces.map((p, i) => (
                  <span key={`${p}-${i}`}>{UNICODE_PIECES[p] ?? ''}</span>
                ))}
              </span>
              {materialAdvantage > 0 && (
                <span className="font-mono tabular-nums text-[11px] font-medium text-[#D6D0C4]">
                  +{materialAdvantage}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {clockSeconds !== null && (
        <div
          aria-label={`${name} remaining time ${formatClockTime(clockSeconds)}`}
          className={`px-2.5 py-1 rounded font-mono text-sm font-semibold tabular-nums shrink-0 ${
            isLowTime && isTurn
              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
              : isTurn
              ? 'bg-[#2F2B25] text-[#F4F1EA] border border-[#C89B3C]/40'
              : 'bg-[#161512] text-[#A8A298] border border-white/[0.06]'
          }`}
        >
          {formatClockTime(clockSeconds)}
        </div>
      )}
    </div>
  );
};
