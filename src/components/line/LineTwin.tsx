import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Hand, X } from 'lucide-react';
import type { AnalysisBundle, Line, LineAnalysis, Station, SubSector, TechClass } from '../../types';
import { STATION_TYPE_LABEL, eur, num, pct, years } from '../../lib/format';
import type { SceneMode } from '../../three/sceneTypes';
import { VerdictChip } from '../VerdictChip';
import { cx } from '../ui';
import { LineAnimation } from './LineAnimation';
import { toSceneData } from './sceneData';
import { UTIL_COLOR, utilTone } from './stationDefaults';
import { useLineScene } from './useLineScene';

const PAD = { top: 44, right: 14, bottom: 16, left: 14 };

interface Props {
  line: Line;
  bundle: AnalysisBundle;
  after: { line: Line; analysis: LineAnalysis } | null;
  sector: SubSector;
  catalog: TechClass[];
  mode: SceneMode;
  running: boolean;
}

/** The analysed line as a live model: 3D where the device can, the flat drawing everywhere else. */
export function LineTwin({ line, bundle, after, sector, catalog, mode, running }: Props) {
  const today = bundle.line;
  const [picked, setPicked] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const data = useMemo(() => toSceneData(line, today, after, bundle.portfolio.selected, sector), [line, today, after, bundle.portfolio.selected, sector]);
  const { status, label } = useLineScene(host, { enabled: true, data, mode, running, view: 'analysis', padding: PAD, selected: picked, onSelect: setPicked });

  // A 3D canvas prints blank, so the flat drawing takes its place on paper.
  useEffect(() => {
    const on = () => flushSync(() => setPrinting(true));
    const off = () => setPrinting(false);
    window.addEventListener('beforeprint', on);
    window.addEventListener('afterprint', off);
    return () => { window.removeEventListener('beforeprint', on); window.removeEventListener('afterprint', off); };
  }, []);

  const showAfter = mode === 'after' && !!after;
  const view = showAfter ? after! : { line, analysis: today };
  const util = useMemo(() => new Map(view.analysis.stations.map((s) => [s.stationId, s.utilization])), [view.analysis]);
  const station = line.stations.find((s) => s.id === picked);
  const flat = status === 'off' || status === 'failed' || printing;

  return (
    <div>
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-b from-ink-50 to-white ring-1 ring-ink-100">
        {flat && <div className="p-2"><LineAnimation key={mode} line={view.line} analysis={view.analysis} running={running && !printing} /></div>}
        <div className={cx('relative h-[340px] sm:h-[420px] xl:h-[480px]', flat && 'hidden')}>
          <div ref={host} className={cx('absolute inset-0 transition-opacity duration-500', status === 'ready' ? 'opacity-100' : 'opacity-0')} />
          {status === 'loading' && (
            <div className="absolute inset-0 grid place-items-center text-xs font-medium text-ink-400">
              <span className="flex items-center gap-2"><span className="h-2 w-2 animate-pulse rounded-full bg-brand-500" /> Setting up your line in 3D…</span>
            </div>
          )}
          {status === 'ready' && (
            <div className="pointer-events-none absolute inset-0 isolate overflow-hidden">
              {line.stations.map((s) => {
                const u = util.get(s.id) ?? 0;
                const flow = s.ratePerMin > 0;
                const jam = view.analysis.bottleneckId === s.id;
                const color = flow ? UTIL_COLOR[utilTone(u)] : '#a39a84';
                return (
                  <div key={s.id} ref={label(s.id)} className="absolute left-0 top-0 will-change-transform">
                    <div className={cx(
                      'items-center gap-1.5 whitespace-nowrap rounded-full bg-white/95 px-2 py-1 text-[11px] font-semibold text-ink-800 shadow-md ring-1',
                      jam || picked === s.id ? 'flex' : 'hidden sm:flex',
                      picked === s.id ? 'ring-2 ring-brand-500' : jam ? 'ring-rose-200' : 'ring-ink-100',
                      jam && view.analysis.taktGapPct <= 0 && picked !== s.id && 'ring-ink-100',
                    )}>
                      <span className="h-2 w-2 rounded-full" style={{ background: color }} />
                      {flow && <span className="tabular-nums" style={{ color }}>{pct(u)}</span>}
                      <span className="hidden lg:inline">{STATION_TYPE_LABEL[s.type]}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {status === 'ready' && (
            <div className="pointer-events-none absolute bottom-2.5 left-3 hidden items-center gap-1.5 text-[11px] text-ink-400 sm:flex"><Hand size={12} /> Drag to turn · click a machine</div>
          )}
          {station && !flat && (
            <div className="absolute right-3 top-3 z-10 hidden w-72 lg:block">
              <StationCard station={station} bundle={bundle} catalog={catalog} line={line} onClose={() => setPicked(null)} />
            </div>
          )}
        </div>
      </div>

      {/* The same choice as buttons: works with a keyboard, a screen reader, on phones and with the flat drawing */}
      <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Stations">
        {line.stations.map((s) => {
          const u = util.get(s.id) ?? 0;
          const flow = s.ratePerMin > 0;
          return (
            <button
              key={s.id} type="button" aria-pressed={picked === s.id} onClick={() => setPicked(picked === s.id ? null : s.id)}
              className={cx('inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition', picked === s.id ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-600 ring-ink-200 hover:ring-brand-300')}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: flow ? UTIL_COLOR[utilTone(u)] : '#a39a84' }} />
              {s.name}
              {flow && <span className={cx('tabular-nums', picked === s.id ? 'text-white/80' : 'text-ink-400')}>{pct(u)}</span>}
            </button>
          );
        })}
      </div>
      {station && (
        <div className={cx('mt-3', !flat && 'lg:hidden')}>
          <StationCard station={station} bundle={bundle} catalog={catalog} line={line} onClose={() => setPicked(null)} />
        </div>
      )}
    </div>
  );
}

/** What, how and does it pay off, for one machine. */
function StationCard({ station: s, bundle, catalog, line, onClose }: { station: Station; bundle: AnalysisBundle; catalog: TechClass[]; line: Line; onClose: () => void }) {
  const a = bundle.line.stations.find((x) => x.stationId === s.id);
  const verdict = bundle.verdicts.find((x) => x.stationId === s.id);
  const roi = bundle.roi.find((x) => x.stationId === s.id);
  const tech = catalog.find((t) => t.id === roi?.techId);
  const planned = bundle.portfolio.selected.some((x) => x.stationId === s.id);
  const Row = ({ k, children }: { k: string; children: React.ReactNode }) => (
    <div className="grid grid-cols-[3.2rem_1fr] gap-2 border-t border-ink-100 py-2">
      <span className="pt-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-600">{k}</span>
      <div className="min-w-0 text-xs leading-relaxed text-ink-600">{children}</div>
    </div>
  );
  return (
    <div className="animate-fade-up rounded-2xl motion-reduce:animate-none border border-ink-200/70 bg-white p-3.5 shadow-xl shadow-brand-900/10">
      <div className="flex items-start justify-between gap-2 pb-2">
        <div className="min-w-0">
          <div className="font-display text-[15px] font-semibold leading-tight text-ink-900">{s.name}</div>
          <div className="mt-0.5 text-[11px] text-ink-400">
            {s.ratePerMin > 0 ? `${num(a?.effectiveRatePerMin ?? 0, 1)} of ${num(line.targetRatePerMin)} ${line.unitName}/min · ` : 'Beside the line · '}{num(s.operatorsPerShift, 1)} people per shift
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 -mt-1 shrink-0 rounded-lg p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700"><X size={14} /></button>
      </div>
      {verdict && <Row k="What"><VerdictChip verdict={verdict.verdict} label={verdict.label} /><p className="mt-1.5">{verdict.message}</p></Row>}
      <Row k="How">{tech ? <b className="font-semibold text-ink-800">{tech.name}</b> : 'No technology fits better than what is there.'}</Row>
      <Row k="Pays off">
        {roi
          ? <><b className="font-semibold text-ink-800">{eur(roi.totalInvestment)}</b>, back in <b className="font-semibold text-ink-800">{years(roi.paybackYears)}</b><span className="block text-ink-400">{planned ? 'In your plan' : 'Not in your plan'}</span></>
          : 'Nothing to invest here.'}
      </Row>
    </div>
  );
}
