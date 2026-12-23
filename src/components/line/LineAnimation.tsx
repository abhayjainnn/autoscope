import { useEffect, useRef, useState } from 'react';
import type { Line, LineAnalysis } from '../../types';
import { num } from '../../lib/format';
import { createFlow, serviceSeconds, stepFlow, warmUp, type FlowState } from './flowSim';
import { UTIL_COLOR, utilTone } from './stationDefaults';

/**
 * Flat version of the line, shown when 3D is not available. It runs the same simulation (flowSim) as the 3D scene.
 */

const PAD_L = 56;
const ST_W = 100;
const GAP = 76;
const PITCH = ST_W + GAP;
const BELT_Y = 128;
const BOX = 10;
const SPACING = 12;
const QUEUE_CAP = 10; // 5 columns x 2 rows
const SPEED = 140; // px / s
export const FLAT_ARRIVALS = 1.1; // boxes per second at target rate

const entryX = (i: number) => PAD_L + GAP + i * PITCH;

function Person({ x, y, color, partTime }: { x: number; y: number; color: string; partTime?: boolean }) {
  return (
    <g transform={`translate(${x},${y})`} fill={partTime ? '#fff' : color} stroke={partTime ? color : 'none'} strokeWidth={partTime ? 1 : 0} strokeDasharray={partTime ? '1.6 1.2' : undefined}>
      <circle cx={0} cy={-6} r={3.2} />
      <path d="M-5 5 Q-5 -2 0 -2 Q5 -2 5 5 Z" />
    </g>
  );
}

function makeFlow(line: Line, analysis: LineAnalysis): FlowState {
  const n = line.stations.length;
  const width = PAD_L + GAP + n * PITCH + 40;
  const byId = new Map(analysis.stations.map((a) => [a.stationId, a]));
  const flow = createFlow({
    geometry: {
      start: 14,
      end: width - 30,
      head: line.stations.map((_, i) => entryX(i) - 6 - BOX),
      center: line.stations.map((_, i) => entryX(i) + ST_W / 2 - BOX / 2),
      cap: line.stations.map(() => QUEUE_CAP),
      spacing: line.stations.map(() => SPACING),
      rows: 2,
      speed: SPEED,
    },
    service: line.stations.map((s) => serviceSeconds(byId.get(s.id)?.effectiveRatePerMin ?? s.ratePerMin, line.targetRatePerMin, FLAT_ARRIVALS, s.ratePerMin > 0)),
    arrivalsPerSec: FLAT_ARRIVALS,
  }, line.stations.map((s) => ((byId.get(s.id)?.utilization ?? 0) >= 1 ? QUEUE_CAP - 2 : 0)));
  if (n) warmUp(flow, 14);
  return flow;
}

export function LineAnimation({ line, analysis, running = true }: { line: Line; analysis: LineAnalysis; running?: boolean }) {
  const n = line.stations.length;
  const width = PAD_L + GAP + n * PITCH + 40;
  const height = 210;
  const byId = new Map(analysis.stations.map((a) => [a.stationId, a]));

  const flow = useRef<FlowState | null>(null);
  const heights = useRef(new Map<number, number>());
  const made = useRef<{ line: Line; analysis: LineAnalysis } | null>(null);
  if (made.current?.line !== line || made.current?.analysis !== analysis) {
    made.current = { line, analysis };
    flow.current = makeFlow(line, analysis);
  }
  const [, setFrame] = useState(0);

  useEffect(() => {
    if (!running || n === 0) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (flow.current) stepFlow(flow.current, dt);
      setFrame((f) => (f + 1) % 1_000_000);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, n]);

  const S = flow.current;
  const floor = BELT_Y - BOX / 2 - 1;
  const items = S ? Array.from(S.items.values()) : [];
  if (heights.current.size > 500) heights.current.clear();

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="block h-auto w-full" style={{ minWidth: Math.min(width, 120 + n * 110) }} role="img" aria-label={`Packaging line with ${n} stations`}>
        <defs>
          <pattern id="belt" width="12" height="12" patternUnits="userSpaceOnUse">
            <rect width="12" height="12" fill="#cdc4ae" />
            <rect width="6" height="12" fill="#c9bfa8">
              {running && <animate attributeName="x" from="0" to="12" dur="0.6s" repeatCount="indefinite" />}
            </rect>
          </pattern>
          <linearGradient id="boxg" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#d6a86a" />
            <stop offset="1" stopColor="#b9874a" />
          </linearGradient>
        </defs>

        {/* source + sink labels */}
        <text x={8} y={BELT_Y + 4} fontSize={10} fill="#a39a84" fontWeight={600}>IN</text>
        <text x={width - 30} y={BELT_Y + 4} fontSize={10} fill="#a39a84" fontWeight={600}>OUT</text>

        {/* stations (behind belt) */}
        {line.stations.map((s, i) => {
          const a = byId.get(s.id);
          const u = a?.utilization ?? 0;
          const tone = utilTone(u);
          const color = UTIL_COLOR[tone];
          const x = entryX(i);
          const isB = analysis.bottleneckId === s.id;
          const ring = analysis.taktGapPct > 0 ? '#f43f5e' : '#f59e0b';
          const ops = Math.round(s.operatorsPerShift * 10) / 10;
          const shown = Math.min(3, Math.ceil(ops));
          return (
            <g key={s.id}>
              {isB && (
                <rect x={x - 5} y={67} width={ST_W + 10} height={98} rx={16} fill="none" stroke={ring} strokeWidth={2} strokeDasharray="5 4">
                  {running && <animate attributeName="stroke-dashoffset" from="0" to="18" dur="1s" repeatCount="indefinite" />}
                </rect>
              )}
              <rect x={x} y={72} width={ST_W} height={88} rx={12} fill={color} fillOpacity={0.14} stroke={color} strokeWidth={1.5} />
              <text x={x + ST_W / 2} y={90} textAnchor="middle" fontSize={13} fontWeight={700} fill={color}>
                {Math.round(u * 100)}%
              </text>
              <text x={x + ST_W / 2} y={102} textAnchor="middle" fontSize={8.5} fill="#7d7563">utilization</text>
              {/* operators: a dashed figure is needed only part of the shift */}
              {ops > 0 ? (
                <g>
                  {Array.from({ length: shown }).map((_, k) => (
                    <Person key={k} x={x + ST_W / 2 - (shown - 1) * 7 + k * 14 - (ops > 3 ? 8 : 0)} y={52} color={s.level === 'manual' ? '#d97706' : '#5f584a'} partTime={ops - k < 0.98} />
                  ))}
                  <text x={x + ST_W / 2 + (shown - 1) * 7 + 10 - (ops > 3 ? 8 : 0)} y={55} fontSize={10} fontWeight={700} fill="#474237">
                    ×{num(ops, 1)}
                  </text>
                </g>
              ) : (
                <text x={x + ST_W / 2} y={55} textAnchor="middle" fontSize={9} fill="#10b981" fontWeight={600}>lights-out</text>
              )}
              <text x={x + ST_W / 2} y={180} textAnchor="middle" fontSize={10.5} fontWeight={600} fill="#2f2c25">
                {s.name.length > 16 ? s.name.slice(0, 15) + '…' : s.name}
              </text>
              <text x={x + ST_W / 2} y={194} textAnchor="middle" fontSize={9} fill="#a39a84">
                {s.ratePerMin > 0 ? `${num(a?.effectiveRatePerMin ?? 0, 1)}/min eff.` : 'off-flow task'}
              </text>
            </g>
          );
        })}

        {/* belt */}
        <rect x={24} y={BELT_Y - 1} width={width - 60} height={8} rx={4} fill="url(#belt)" />

        {/* boxes: every second one waiting sits on top of its neighbour */}
        {items.map((it) => {
          const want = it.phase === 'lane' && it.slot % 2 ? floor - BOX - 1 : floor;
          const y = (heights.current.get(it.id) ?? want) * 0.8 + want * 0.2;
          heights.current.set(it.id, y);
          return <rect key={it.id} x={it.pos} y={y} width={BOX} height={BOX} rx={2} fill="url(#boxg)" stroke="#8a6232" strokeWidth={0.6} opacity={Math.max(0, 1 - it.dying)} />;
        })}

        {/* produced counter */}
        <g transform={`translate(${width - 120}, 18)`}>
          <rect width={110} height={24} rx={12} fill="#f6f7ee" />
          <text x={55} y={16} textAnchor="middle" fontSize={10.5} fontWeight={700} fill="#4d5727">
            {S?.produced ?? 0} {line.unitName.slice(0, 10)} out
          </text>
        </g>
      </svg>
    </div>
  );
}
