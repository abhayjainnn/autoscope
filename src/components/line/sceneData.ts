import type { Line, LineAnalysis, RoiResult, Station, SubSector } from '../../types';
import type { SceneData, SceneState } from '../../three/sceneTypes';

/** Paperwork happens at a desk beside the line, whatever speed was entered for it. */
export const onBelt = (s: Station) => s.ratePerMin > 0 && s.type !== 'quality_documentation' && s.type !== 'order_documentation';

/** Turns the engine's results into what the 3D scene needs. Every visual comes from a computed value. */
export function toSceneData(
  line: Line,
  analysis: LineAnalysis,
  after: { line: Line; analysis: LineAnalysis } | null,
  selected: RoiResult[],
  sector: SubSector,
): SceneData {
  const tech = new Map(selected.map((r) => [r.stationId, r.techId]));
  const state = (l: Line, a: LineAnalysis, withTech: boolean): SceneState => {
    const byId = new Map(a.stations.map((s) => [s.stationId, s]));
    return {
      targetRate: l.targetRatePerMin,
      bottleneckId: a.bottleneckId,
      short: a.taktGapPct > 0,
      stations: l.stations.map((s) => ({
        id: s.id,
        type: s.type,
        level: s.level,
        operators: Math.max(0, s.operatorsPerShift || 0),
        utilization: byId.get(s.id)?.utilization ?? 0,
        effRate: byId.get(s.id)?.effectiveRatePerMin ?? 0,
        inFlow: onBelt(s),
        tech: withTech ? tech.get(s.id) ?? null : null,
      })),
    };
  };
  return {
    sector,
    today: state(line, analysis, false),
    after: after ? state(after.line, after.analysis, true) : null,
    order: selected.map((r) => r.stationId),
  };
}

/** Units the line falls behind per shift because the slowest station misses the target. */
export function backlogPerShift(line: Line, analysis: LineAnalysis, hoursPerShift: number) {
  return Math.max(0, line.targetRatePerMin - analysis.lineRatePerMin) * 60 * hoursPerShift;
}
