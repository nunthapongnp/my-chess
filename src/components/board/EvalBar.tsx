import React from 'react';
import { evalToBarPercent, formatEval } from '../../utils/classification';

interface EvalBarProps {
  evalScore: number | null;
  mateIn: number | null;
  orientation: 'w' | 'b';
}

export const EvalBar: React.FC<EvalBarProps> = ({
  evalScore,
  mateIn,
  orientation,
}) => {
  const whitePct = evalToBarPercent(evalScore, mateIn);
  const label = formatEval(evalScore, mateIn);
  const whiteWinning =
    mateIn !== null ? mateIn > 0 : (evalScore ?? 0) >= 0;

  // When White is at bottom (orientation === 'w'), White fill grows from bottom.
  // When flipped (orientation === 'b'), White fill grows from top.
  const whiteAtBottom = orientation === 'w';
  const showLabelAtTop = whiteAtBottom ? !whiteWinning : whiteWinning;

  return (
    <div
      data-testid="eval-bar"
      aria-label={`Position evaluation ${label}`}
      className="relative w-7 sm:w-8 h-full rounded-sm overflow-hidden bg-[#272420] border border-white/10 flex flex-col justify-between shrink-0 select-none"
    >
      {/* White advantage fill */}
      <div
        className={`absolute left-0 right-0 bg-[#EFEAE0] transition-[height] duration-300 ease-out ${
          whiteAtBottom ? 'bottom-0' : 'top-0'
        }`}
        style={{ height: `${whitePct}%` }}
      />

      {/* Midpoint equal tick */}
      <div
        aria-hidden="true"
        className="absolute left-0 right-0 top-1/2 h-px bg-[#C89B3C]/60 z-10"
      />

      {/* Top score text */}
      <span
        className={`relative z-20 text-[10px] font-mono font-semibold tabular-nums text-center pt-1.5 leading-none ${
          showLabelAtTop
            ? whiteAtBottom
              ? 'text-[#F4F1EA]'
              : 'text-[#161512]'
            : 'opacity-0'
        }`}
      >
        {label}
      </span>

      {/* Bottom score text */}
      <span
        className={`relative z-20 text-[10px] font-mono font-semibold tabular-nums text-center pb-1.5 leading-none ${
          !showLabelAtTop
            ? whiteAtBottom
              ? 'text-[#161512]'
              : 'text-[#F4F1EA]'
            : 'opacity-0'
        }`}
      >
        {label}
      </span>
    </div>
  );
};
