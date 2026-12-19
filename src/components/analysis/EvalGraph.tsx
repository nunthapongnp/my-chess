import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MoveAnalysis } from '../../types/chess';
import {
  CLASSIFICATION_META,
  evalToGraphValue,
  formatEval,
} from '../../utils/classification';

interface EvalGraphProps {
  analyses: MoveAnalysis[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

interface GraphPoint {
  ply: number;
  label: string;
  value: number;
  evalText: string;
  classificationLabel?: string;
}

export const EvalGraph: React.FC<EvalGraphProps> = ({
  analyses,
  currentPly,
  onSelectPly,
}) => {
  const data = useMemo<GraphPoint[]>(() => {
    return analyses.map((item) => {
      const moveNum = Math.ceil(item.ply / 2);
      const side = item.ply === 0 ? '' : item.ply % 2 === 1 ? `${moveNum}. ` : `${moveNum}... `;
      const clsMeta = item.classification
        ? CLASSIFICATION_META[item.classification]
        : null;
      return {
        ply: item.ply,
        label: item.ply === 0 ? 'Start' : `${side}${item.moveSan}`,
        value: evalToGraphValue(item.evalScore, item.mateIn),
        evalText: formatEval(item.evalScore, item.mateIn),
        classificationLabel: clsMeta
          ? `${clsMeta.symbol} ${clsMeta.label}`
          : undefined,
      };
    });
  }, [analyses]);

  const gradientOffset = useMemo(() => {
    if (data.length === 0) return 0.5;
    const values = data.map((d) => d.value);
    const dataMax = Math.max(...values, 0);
    const dataMin = Math.min(...values, 0);
    if (dataMax <= 0) return 0;
    if (dataMin >= 0) return 1;
    return dataMax / (dataMax - dataMin);
  }, [data]);

  if (data.length < 2) {
    return (
      <div className="h-[112px] flex items-center justify-center rounded-md bg-[#1B1916] border border-white/[0.06] px-4 text-center">
        <p className="text-xs text-[#8E887E]">
          Run full game analysis to plot the evaluation curve across every move.
        </p>
      </div>
    );
  }

  return (
    <div
      data-testid="eval-graph"
      className="h-[112px] w-full rounded-md bg-[#1B1916] border border-white/[0.06] px-1 pt-1.5 pb-1"
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 6, right: 8, left: 8, bottom: 2 }}
          onClick={(state) => {
            if (state && typeof state.activeTooltipIndex === 'number') {
              const target = data[state.activeTooltipIndex];
              if (target) onSelectPly(target.ply);
            }
          }}
        >
          <defs>
            <linearGradient id="evalSplitFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset={0} stopColor="#EFEAE0" stopOpacity={0.78} />
              <stop offset={gradientOffset} stopColor="#EFEAE0" stopOpacity={0.22} />
              <stop offset={gradientOffset} stopColor="#3D3832" stopOpacity={0.35} />
              <stop offset={1} stopColor="#2B2722" stopOpacity={0.85} />
            </linearGradient>
          </defs>
          <XAxis dataKey="ply" hide />
          <YAxis domain={[-10, 10]} hide />
          <ReferenceLine y={0} stroke="rgba(255,255,255,0.16)" strokeDasharray="3 3" />
          <ReferenceLine x={currentPly} stroke="#C89B3C" strokeWidth={1.5} />
          <Tooltip
            cursor={{ stroke: '#C89B3C', strokeWidth: 1, strokeOpacity: 0.6 }}
            content={({ active, payload }) => {
              if (!active || !payload || payload.length === 0) return null;
              const pt = payload[0].payload as GraphPoint;
              return (
                <div className="rounded-md bg-[#24211D] border border-white/15 px-2.5 py-1.5 shadow-lg text-xs">
                  <div className="font-mono font-semibold text-[#F4F1EA] tabular-nums">
                    {pt.label} · {pt.evalText}
                  </div>
                  {pt.classificationLabel && (
                    <div className="text-[11px] text-[#A8A298] mt-0.5">
                      {pt.classificationLabel}
                    </div>
                  )}
                </div>
              );
            }}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke="#D6D0C4"
            strokeWidth={1.5}
            fill="url(#evalSplitFill)"
            isAnimationActive={false}
            activeDot={{
              r: 4,
              fill: '#C89B3C',
              stroke: '#161512',
              strokeWidth: 1.5,
            }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};
