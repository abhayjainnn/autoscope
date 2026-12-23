import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Bot, Pause, Play } from 'lucide-react';
import { analyzeLine, runAnalysis, simulateAfter } from '../engine';
import { DEMO_LINE, DEMO_PROFILE } from '../data/demo';
import { DEFAULT_ASSUMPTIONS } from '../data/templates';
import { TECH_CATALOG } from '../data/catalog';
import { num, pct, years } from '../lib/format';
import type { SceneMode } from '../three/sceneTypes';
import { backlogPerShift, toSceneData } from './line/sceneData';
import { useLineScene } from './line/useLineScene';
import todayPicture from '../assets/hero-line-today.webp';
import afterPicture from '../assets/hero-line-after.webp';

/** The part of the demo line where the story happens: five stations in a row. */
const SHOWN = ['fill', 'label', 'insp', 'pack', 'pal'];
const TODAY_SECONDS = 9;
const AFTER_SECONDS = 11;
/** Show the still picture only if the 3D model is not there by then. */
const PATIENCE_MS = 1200;

/** Everything the homepage shows is computed from the demo company, so it always matches the live demo. */
function demoStory() {
  const b = runAnalysis(DEMO_PROFILE, DEMO_LINE, DEFAULT_ASSUMPTIONS, TECH_CATALOG);
  const plan = b.portfolio;
  const line = simulateAfter(DEMO_LINE, plan.selected, TECH_CATALOG);
  const after = analyzeLine(DEMO_PROFILE, line, DEFAULT_ASSUMPTIONS);
  const data = toSceneData(DEMO_LINE, b.line, { line, analysis: after }, plan.selected, DEMO_PROFILE.subSector);
  const cut = (s: typeof data.today) => ({ ...s, stations: s.stations.filter((x) => SHOWN.includes(x.id)) });
  const techName = (id: string) => TECH_CATALOG.find((t) => t.id === plan.selected.find((r) => r.stationId === id)?.techId)?.name;
  const station = (id: string | null) => DEMO_LINE.stations.find((s) => s.id === id);
  return {
    data: { ...data, today: cut(data.today), after: data.after && cut(data.after), order: data.order.filter((id) => SHOWN.includes(id)) },
    line: b.line,
    after,
    plan,
    target: DEMO_LINE.targetRatePerMin,
    jam: station(b.line.bottleneckId),
    backlog: backlogPerShift(DEMO_LINE, b.line, DEMO_PROFILE.hoursPerShift),
    lift: station('pal')?.liftKgPerUnit ?? 0,
    installed: data.order.filter((id) => SHOWN.includes(id)).map((id) => ({ id, name: techName(id) ?? '' })),
  };
}

function Tag({ tone, title, sub, visible, innerRef, wideOnly }: { tone: 'bad' | 'warn' | 'good'; title: string; sub: string; visible: boolean; innerRef: (el: HTMLElement | null) => void; wideOnly?: boolean }) {
  const dot = { bad: 'bg-rose-500', warn: 'bg-amber-500', good: 'bg-emerald-500' }[tone];
  return (
    <div ref={innerRef} className="pointer-events-none absolute left-0 top-0 will-change-transform">
      <div className={`relative mb-3 ${wideOnly ? 'hidden sm:flex' : 'flex'} items-center after:absolute after:left-1/2 after:top-full after:h-3 after:w-px after:bg-ink-300 gap-2 whitespace-nowrap rounded-xl border border-ink-200/70 bg-white/95 px-2.5 py-1.5 shadow-lg shadow-brand-900/10 transition duration-500 ${visible ? 'opacity-100' : 'translate-y-2 opacity-0'}`}>
        <span className={`h-2 w-2 shrink-0 rounded-full ${dot} ${tone === 'bad' ? 'as-pulse' : ''}`} />
        <span className="text-[11px] font-semibold leading-tight text-ink-900 sm:text-xs">
          {title}
          <span className="hidden font-medium text-ink-500 sm:block">{sub}</span>
        </span>
      </div>
    </div>
  );
}

function Figure({ label, value, hint, tone, swap, className = '' }: { label: string; value: ReactNode; hint: string; tone: string; swap: string; className?: string }) {
  return (
    <div className={`rounded-2xl border border-ink-100 bg-white px-3 py-2.5 shadow-xl shadow-brand-900/10 sm:px-4 sm:py-3 ${className}`}>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-400">{label}</div>
      {/* A new key restarts the short fade when the story switches */}
      <div key={swap} className={`animate-fade-up font-display motion-reduce:animate-none text-lg font-semibold tabular-nums sm:text-xl ${tone}`}>{value}</div>
      <div className="text-[10px] leading-tight text-ink-400">{hint}</div>
    </div>
  );
}

/** Homepage centrepiece: the demo line in 3D, switching between today and after automation. */
export default function HeroLine({ start }: { start: boolean }) {
  const story = useMemo(demoStory, []);
  const [mode, setMode] = useState<SceneMode>('today');
  const [auto, setAuto] = useState(true);
  const [playing, setPlaying] = useState(true);
  const host = useRef<HTMLDivElement>(null);
  const [wide] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  const [waited, setWaited] = useState(false);
  const { status, label, animate } = useLineScene(host, {
    enabled: start, data: story.data, mode, running: playing, view: 'hero', padding: wide ? PAD_WIDE : PAD_NARROW, pictureShown: waited,
  });
  const live = status === 'ready';
  // Labels and figures change once the machines have actually arrived.
  const [told, setTold] = useState<SceneMode>('today');
  useEffect(() => {
    const t = setTimeout(() => setTold(mode), live && animate ? 1300 : 0);
    return () => clearTimeout(t);
  }, [mode, live, animate]);
  const picture = !live && (waited || status === 'off' || status === 'failed');
  useEffect(() => {
    if (!start || live) return;
    const t = setTimeout(() => setWaited(true), PATIENCE_MS);
    return () => clearTimeout(t);
  }, [start, live]);
  const today = mode === 'today';
  const before = told === 'today';
  const settled = told === mode;

  // Tells the story on its own until the visitor takes over.
  useEffect(() => {
    if (!live || !auto || !playing || !animate) return;
    const t = setTimeout(() => setMode(today ? 'after' : 'today'), (today ? TODAY_SECONDS : AFTER_SECONDS) * 1000);
    return () => clearTimeout(t);
  }, [live, auto, playing, animate, today]);

  const { line, after, plan, target, jam } = story;
  const choose = (m: SceneMode) => { setAuto(false); setMode(m); };
  const summary = before
    ? `Today ${jam?.name.toLowerCase()} is the bottleneck: ${num(line.lineRatePerMin, 1)} of ${num(target)} cases a minute, about ${num(story.backlog)} cases behind every shift.`
    : `With the plan installed the line can run ${num(after.lineRatePerMin, 1)} cases a minute. The ${plan.selected.length} projects pay back in about ${years(plan.paybackYears)}.`;

  const figures = (
    <>
      <Figure
        swap={told} label="Line speed" tone={before ? 'text-rose-600' : 'text-emerald-600'} hint="cases a minute"
        value={<>{num(before ? line.lineRatePerMin : after.lineRatePerMin, 1)}<span className="font-sans text-xs font-medium text-ink-400"> / {num(target)}<span className="hidden lg:inline"> needed</span></span></>}
        className="lg:absolute lg:right-6 lg:top-[15%] xl:right-12"
      />
      {before
        ? <Figure swap={told} label="Behind every shift" tone="text-ink-900" value={`~${num(story.backlog)} cases`} hint="at the bottleneck" className="lg:absolute lg:bottom-[11%] lg:left-6 xl:left-12" />
        : <Figure swap={told} label="Payback" tone="text-brand-700" value={years(plan.paybackYears)} hint={`full plan, ${plan.selected.length} projects`} className="lg:absolute lg:bottom-[11%] lg:left-6 xl:left-12" />}
      {before
        ? <Figure swap={told} label="Line efficiency" tone="text-ink-900" value={pct(line.oee)} hint="estimated OEE" className="lg:absolute lg:bottom-[11%] lg:right-6 xl:right-12" />
        : <Figure swap={told} label="Jobs relieved" tone="text-brand-700" value={`${num(plan.fteFreed, 1)} FTE`} hint={`full plan, ${plan.selected.length} projects`} className="lg:absolute lg:bottom-[11%] lg:right-6 xl:right-12" />}
    </>
  );

  const nameOf = (id: string) => story.installed.find((i) => i.id === id)?.name ?? '';
  const pill = 'rounded-full px-4 py-2 transition';

  // On phones the two parts sit between the texts of the page (see Landing); on wide screens they form one block.
  return (
    <div className="contents lg:absolute lg:right-0 lg:top-0 lg:block lg:h-[min(100%,100svh)] lg:w-[56%] lg:pt-24">
      <div role="group" aria-label="3D model of the demo packaging line" className="relative order-2 -mx-4 mt-2 h-[78vw] max-h-[460px] md:-mx-8 lg:mx-0 lg:mt-0 lg:h-full lg:max-h-none">
        <p className="sr-only">{summary}</p>
        <div className="absolute inset-0 isolate overflow-hidden">
          {/* Still picture of the same scene: first impression while 3D loads, and the fallback without it */}
          <img
            src={today ? todayPicture : afterPicture} alt="" width={1290} height={1020}
            className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-500 ${picture ? 'opacity-100' : 'opacity-0'}`}
          />
          <div ref={host} className={`absolute inset-0 transition-opacity duration-500 ${live ? 'opacity-100' : 'opacity-0'}`} />
          {live && (
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              {jam && (
                <Tag
                  innerRef={label(jam.id)} tone={before ? 'bad' : 'good'} visible={settled}
                  title={before ? `Bottleneck: ${jam.name.toLowerCase()}` : nameOf(jam.id)}
                  sub={before ? `${num(line.lineRatePerMin, 1)} of ${num(target)} cases a minute` : `${num(after.lineRatePerMin, 1)} cases a minute`}
                />
              )}
              <Tag wideOnly innerRef={label('pal')} tone={before ? 'warn' : 'good'} visible={settled} title={before ? 'Stacked by hand' : nameOf('pal')} sub={before ? `${num(story.lift)} kg per case` : 'no more lifting'} />
              <Tag wideOnly innerRef={label('insp')} tone="good" visible={settled && !before} title={nameOf('insp')} sub="fill level, cap and label" />
            </div>
          )}
        </div>
        <div className="hidden lg:block">{figures}</div>

        <div className="absolute bottom-1 left-1/2 z-10 flex -translate-x-1/2 items-center justify-center gap-2 lg:bottom-6">
          <div className="inline-flex whitespace-nowrap rounded-full border border-ink-200/70 bg-white/95 p-1 text-[13px] font-semibold shadow-lg shadow-brand-900/10" role="group" aria-label="Show the line">
            <button type="button" aria-pressed={today} onClick={() => choose('today')} className={`${pill} ${today ? 'bg-ink-900 text-ink-50 shadow' : 'text-ink-500 hover:text-ink-900'}`}>Today</button>
            <button type="button" aria-pressed={!today} onClick={() => choose('after')} className={`inline-flex items-center gap-1.5 ${pill} ${today ? 'text-ink-500 hover:text-ink-900' : 'bg-brand-600 text-white shadow'}`}><Bot size={15} /> With automation</button>
          </div>
          {live && animate && (
            <button
              type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause the animation' : 'Play the animation'}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-ink-200/70 bg-white/95 text-ink-600 shadow-lg shadow-brand-900/10 transition hover:text-ink-900"
            >
              {playing ? <Pause size={15} /> : <Play size={15} />}
            </button>
          )}
        </div>
      </div>
      <div className="order-4 mt-8 grid grid-cols-3 gap-2 lg:hidden">{figures}</div>
    </div>
  );
}

/** Free room around the model for the switch and the figures. */
const PAD_WIDE = { top: 26, right: 10, bottom: 74, left: 10 };
const PAD_NARROW = { top: 4, right: 8, bottom: 40, left: 8 };
