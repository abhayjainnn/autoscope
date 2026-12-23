/**
 * Packaging-line simulation shared by the 3D scene and the 2D fallback, so both always tell the same story.
 *
 * It is one-dimensional: every unit has a position along the belt. Units arrive at the target rate, each station
 * works at its effective rate, and queues build in front of stations that cannot keep up. Nothing in here draws.
 */

export type FlowPhase = 'lane' | 'proc' | 'exit';

export interface FlowItem {
  id: number;
  /** Station the unit is waiting for, being worked on at, or has just left (exit). */
  st: number;
  phase: FlowPhase;
  /** Position along the belt. */
  pos: number;
  /** Waiting place in the lane, 0 = next in line. */
  slot: number;
  /** Remaining and total work at the current station, in seconds. */
  rem: number;
  total: number;
  /** Units in this load (1 for a case, more for a pallet). */
  weight: number;
  /** Seconds since it appeared; used to fade it in. */
  age: number;
  /** 0 = alive. Counts up to 1 while the unit is faded out, then it is removed. */
  dying: number;
}

export interface FlowGeometry {
  /** Where units appear and where finished ones leave the picture. */
  start: number;
  end: number;
  /** Per station: first waiting place, working position, number of waiting places, distance between them. */
  head: number[];
  center: number[];
  cap: number[];
  spacing: number[];
  /** Units sharing one waiting place (the 2D view stacks two). */
  rows: number;
  /** Travel speed per second. */
  speed: number;
}

export interface FlowConfig {
  geometry: FlowGeometry;
  /** Seconds of work per unit at each station. */
  service: number[];
  /** Units merged into one load at a station, e.g. cases per pallet. Default 1. */
  batch?: number[];
  /** Where a finished load starts moving from (defaults to the working position). */
  loadPos?: number[];
  /** The last station takes the load away itself (forklift), so it does not roll on. */
  lastConsumes?: boolean;
  arrivalsPerSec: number;
}

export interface FlowState {
  cfg: FlowConfig;
  items: Map<number, FlowItem>;
  lanes: FlowItem[][];
  proc: (FlowItem | null)[];
  /** Units already collected for the next load at each station. */
  acc: number[];
  /** Time a station finished early within a step; credited to its next unit so speed does not depend on frame rate. */
  carry: number[];
  blocked: boolean[];
  accum: number;
  clock: number;
  nextId: number;
  produced: number;
}

const STEP = 1 / 60;
const EPS = 1e-4;
const FADE_OUT_SECONDS = 0.45;

export function createFlow(cfg: FlowConfig, prefill: number[] = []): FlowState {
  const n = cfg.service.length;
  const S: FlowState = {
    cfg,
    items: new Map(),
    lanes: Array.from({ length: n }, () => []),
    proc: Array.from({ length: n }, () => null),
    acc: Array.from({ length: n }, () => 0),
    carry: Array.from({ length: n }, () => 0),
    blocked: Array.from({ length: n }, () => false),
    accum: 0,
    clock: 0,
    nextId: 1,
    produced: 0,
  };
  for (let i = 0; i < n; i++) if ((prefill[i] ?? 0) > 0) fillLane(S, i, prefill[i]);
  return S;
}

const batchOf = (S: FlowState, i: number) => Math.max(1, Math.round(S.cfg.batch?.[i] ?? 1));

/** Position of waiting place k in front of station i. */
export function slotPos(S: FlowState, i: number, k: number) {
  const g = S.cfg.geometry;
  return g.head[i] - Math.floor(k / g.rows) * g.spacing[i];
}

function spawn(S: FlowState, st: number, pos: number, weight: number, phase: FlowPhase): FlowItem {
  const it: FlowItem = { id: S.nextId++, st, phase, pos, slot: 0, rem: 0, total: 0, weight, age: 0, dying: 0 };
  S.items.set(it.id, it);
  return it;
}

/** Share of the work time a unit needs to move from its waiting place to the working position. */
export const GLIDE = 0.42;
function glide(from: number, to: number, done: number) {
  const t = Math.min(1, Math.max(0, done / GLIDE));
  return from + (to - from) * t * t * (3 - 2 * t);
}

const waiting = (lane: FlowItem[]) => lane.reduce((c, it) => c + (it.dying > 0 ? 0 : 1), 0);

/** Units per load arriving at station i: 1 before the palletizer, a full pallet after it. */
function loadBefore(S: FlowState, i: number) {
  let w = 1;
  for (let k = 0; k < i; k++) w *= batchOf(S, k);
  return w;
}

/** Puts units on the free waiting places in front of a station, up to `count`. */
export function fillLane(S: FlowState, i: number, count: number) {
  const g = S.cfg.geometry;
  const lane = S.lanes[i];
  if (!lane) return;
  const want = Math.min(count, g.cap[i]);
  const near = g.spacing[i] * (g.rows === 1 ? 0.98 : 0.6);
  for (let k = 0; k < want; k++) {
    const p = slotPos(S, i, k);
    const taken = lane.filter((it) => it.dying === 0 && Math.abs(it.pos - p) < near).length;
    if (taken > k % g.rows) continue;
    if (S.proc[i] && Math.abs(S.proc[i]!.pos - p) < near) continue; // one is just moving in
    lane.push(spawn(S, i, p, loadBefore(S, i), 'lane'));
  }
  lane.sort((a, b) => b.pos - a.pos || a.id - b.id);
}

/** Fades the queue in front of a station away, keeping the first `keep` units. */
export function clearLane(S: FlowState, i: number, keep = 1) {
  const lane = S.lanes[i];
  if (!lane) return;
  const alive = lane.filter((it) => it.dying === 0);
  const extra = alive.slice(keep);
  // The end of the queue disappears first, like a jam clearing.
  extra.forEach((it, k) => { it.dying = EPS - (extra.length - 1 - k) * 0.12; if (it.dying >= 0) it.dying = EPS; });
}

/** Finishes all fading at once, for when the picture changes while time stands still. */
export function settleFades(S: FlowState) {
  for (const it of [...S.items.values()]) {
    if (it.dying === 0) { it.age = Math.max(it.age, 1); continue; }
    S.items.delete(it.id);
    const lane = S.lanes[it.st];
    const at = lane.indexOf(it);
    if (at >= 0) lane.splice(at, 1);
  }
}

function release(S: FlowState, i: number, it: FlowItem): boolean {
  const n = S.lanes.length;
  if (i === n - 1) {
    if (S.cfg.lastConsumes) { S.items.delete(it.id); S.produced += it.weight; }
    else it.phase = 'exit';
    return true;
  }
  if (waiting(S.lanes[i + 1]) >= S.cfg.geometry.cap[i + 1]) return false;
  it.phase = 'lane';
  it.st = i + 1;
  S.lanes[i + 1].push(it);
  return true;
}

function tick(S: FlowState, dt: number) {
  const { geometry: g, service } = S.cfg;
  const n = service.length;
  if (n === 0) return;
  S.clock += dt;

  // Arrivals at the target rate.
  S.accum = Math.min(1 + EPS, S.accum + dt * S.cfg.arrivalsPerSec);
  const tail = S.lanes[0][S.lanes[0].length - 1];
  const room = !tail || tail.dying > 0 || tail.pos - g.start >= g.spacing[0] - EPS;
  if (S.accum >= 1 && room && waiting(S.lanes[0]) < g.cap[0]) {
    S.accum -= 1;
    S.lanes[0].push(spawn(S, 0, g.start, 1, 'lane'));
  }

  // Stations, last one first so that space frees up downstream.
  for (let i = n - 1; i >= 0; i--) {
    const b = batchOf(S, i);
    const it = S.proc[i];
    let ready = !it;
    if (it) {
      it.rem -= dt;
      it.pos = glide(g.head[i], g.center[i], 1 - it.rem / it.total);
      if (it.rem <= 0) {
        const over = S.blocked[i] ? 0 : -it.rem;
        it.pos = g.center[i];
        if (b > 1) {
          S.acc[i] += it.weight;
          S.items.delete(it.id);
          S.proc[i] = null;
          ready = true;
        } else if (release(S, i, it)) {
          S.proc[i] = null;
          ready = true;
        }
        S.blocked[i] = !ready;
        S.carry[i] = ready ? Math.min(over, service[i]) : 0;
      }
    }
    // A full load (pallet) must leave before the station takes the next unit.
    if (b > 1 && S.acc[i] >= b) {
      const load = spawn(S, i, S.cfg.loadPos?.[i] ?? g.center[i], S.acc[i], 'proc');
      if (release(S, i, load)) { S.acc[i] = 0; load.age = 1; }
      else { S.items.delete(load.id); ready = false; S.blocked[i] = true; }
    }
    if (ready && !S.proc[i]) {
      const head = S.lanes[i].find((x) => x.dying === 0);
      if (head && head.pos >= g.head[i] - 0.02 * g.spacing[i] - EPS) {
        S.lanes[i].splice(S.lanes[i].indexOf(head), 1);
        head.phase = 'proc';
        head.total = Math.max(0.02, service[i] * head.weight);
        head.rem = Math.max(EPS, head.total - S.carry[i]);
        S.proc[i] = head;
      }
      S.carry[i] = 0;
    }
  }

  // Waiting units close up, keeping their distance.
  for (let i = 0; i < n; i++) {
    let k = 0;
    const ahead: FlowItem[] = [];
    for (const it of S.lanes[i]) {
      if (it.dying > 0) continue;
      const before = ahead[k - g.rows];
      const inside = S.proc[i];
      const limit = before
        ? Math.min(before.pos - g.spacing[i], slotPos(S, i, k))
        : Math.min(g.head[i], inside && k === 0 ? inside.pos - g.spacing[i] : Infinity);
      it.pos = Math.max(it.pos, Math.min(limit, it.pos + g.speed * dt));
      it.slot = k;
      ahead.push(it);
      k++;
    }
  }

  // Leaving, fading in and fading out.
  for (const it of S.items.values()) {
    it.age += dt;
    if (it.phase === 'exit') {
      it.pos += g.speed * dt;
      if (it.pos >= g.end) { S.items.delete(it.id); S.produced += it.weight; }
    }
    if (it.dying !== 0) {
      it.dying += dt / FADE_OUT_SECONDS;
      if (it.dying === 0) it.dying = EPS;
      if (it.dying >= 1) {
        S.items.delete(it.id);
        const lane = S.lanes[it.st];
        const at = lane.indexOf(it);
        if (at >= 0) lane.splice(at, 1);
      }
    }
  }
}

/** Advances the simulation in fixed steps, so it runs at the same speed on every device. */
export function stepFlow(S: FlowState, dt: number) {
  let left = Math.min(dt, 0.25);
  while (left > EPS) {
    const h = Math.min(STEP, left);
    tick(S, h);
    left -= h;
  }
}

/** Runs the line for a while without drawing, so the first picture already shows a working line. */
export function warmUp(S: FlowState, seconds: number) {
  for (let t = 0; t < seconds; t += STEP) tick(S, STEP);
  S.produced = 0;
  for (const it of S.items.values()) it.age = Math.max(it.age, 1);
}

/** Share of the work done on the unit currently at station i, or -1 when the station is idle. */
export function progressAt(S: FlowState, i: number) {
  const it = S.proc[i];
  if (!it || it.total <= 0) return -1;
  return Math.min(1, Math.max(0, 1 - it.rem / it.total));
}

/** Seconds of (sped-up) work per unit, given units per minute and the drawing speed. */
export function serviceSeconds(effectiveRatePerMin: number, targetRatePerMin: number, arrivalsPerSec: number, inFlow: boolean) {
  if (!inFlow) return 0.05;
  if (!(effectiveRatePerMin > 0)) return 30;
  return Math.max(0.05, targetRatePerMin / (effectiveRatePerMin * arrivalsPerSec));
}
