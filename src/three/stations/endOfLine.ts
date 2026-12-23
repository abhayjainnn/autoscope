import { Group, Vector3 } from 'three';
import { RobotArm, vacuumTool } from '../arm';
import { BELT_Y, Builder, C, CASE, Kit, LOW_Y, PALLET, clamp01, damp, lerp, ramp } from '../kit';
import { palletSlot } from '../products';
import { cabinet, fence, lampPole, panel, panelStand, table, type StationModel, type StationOptions } from './types';

const UNIT_H = 0.4;

// ---------------------------------------------------------------- case packing
/** Bottles are lifted, an empty case slides underneath, the bottles go in. Same movement by hand or by robot. */
function packTimeline(p: number) {
  const lift = ramp(p, 0.46, 0.58) - ramp(p, 0.68, 0.84);
  return { y: BELT_Y + 0.6 * lift + 0.02 * ramp(p, 0.68, 0.84), slide: ramp(p, 0.5, 0.67), done: p > 0.86 };
}

export function casePacker(kit: Kit, o: StationOptions): StationModel {
  const b = new Builder(kit);
  const root = new Group();
  const closed = o.tech === 'wraparound_packer' || (o.level === 'auto' && !o.tech);
  const robot = o.tech === 'robot_case_packer';
  const cobot = o.tech === 'cobot_case_packer' || (o.level === 'semi' && !o.tech);

  if (closed) {
    b.box(1.9, 0.46, 1.25, C.cream, { y: 0.06 }, { r: 0.06 });
    for (const sx of [1, -1]) for (const sz of [1, -1]) b.box(0.09, 1.3, 0.09, C.steel, { x: sx * 0.87, y: 0.48, z: sz * 0.54 }, { r: 0.02, mat: 'metal' });
    for (const sz of [1, -1]) b.box(1.66, 0.95, 0.016, '#e6f0d8', { y: 0.6, z: sz * 0.57 }, { r: 0.004, seg: 1, mat: 'glass' });
    b.box(1.98, 0.36, 1.32, C.cream, { y: 1.62 }, { r: 0.11, seg: 3 });
    b.box(2.0, 0.075, 1.34, C.olive, { y: 1.67 }, { r: 0.034 });
    for (let i = 0; i < 12; i++) b.box(0.026, 0.56, 0.5, i % 2 ? C.kraft : '#d9b684', { x: -0.6 + i * 0.04, y: 1.98, z: -0.2, rz: -0.12 }, { r: 0.004, seg: 1 });
    const lamp = lampPole(b, 0.8, 1.98, 0.4);
    panel(b, 1.12, 0.88, 0.7, 0.35);
    root.add(b.build());
    return {
      root, top: 2.5, lamp, spots: [{ x: 0.7, z: 1.2, yaw: Math.PI - 0.4 }],
      item: (f, out) => { const k = packTimeline(f.progress); if (k.done) out.form = 'case'; },
      extras: (f, draw) => { if (f.progress > 0.5 && f.progress <= 0.86) draw.emptyCase(0, BELT_Y - 0.005, 0); },
      work: (_f, _k, out) => { out.reach = 0.42; out.lean = 0.08; },
    };
  }

  if (cobot || robot) {
    const k = robot ? 1.35 : 1;
    const zBase = robot ? -1.12 : -0.98;
    // Pedestal, case infeed from the front, spare cases
    b.box(0.5 * k, 0.6, 0.5 * k, C.cream, { z: zBase }, { r: 0.05, seg: 3 });
    b.box(0.514 * k, 0.07, 0.514 * k, C.olive, { y: 0.44, z: zBase }, { r: 0.03 });
    b.box(0.62 * k, 0.06, 0.62 * k, C.inkSoft, { z: zBase }, { r: 0.02, seg: 1 });
    b.box(0.72, 0.05, 0.95, C.steel, { y: BELT_Y - 0.09, z: 0.95 }, { r: 0.015, seg: 1, mat: 'metal' });
    for (let i = 0; i < 7; i++) b.cyl(0.032, 0.032, 0.64, C.steelDark, { x: 0.32, y: BELT_Y - 0.035, z: 0.58 + i * 0.125, rz: Math.PI / 2 }, { seg: 8, mat: 'metal' });
    for (const sx of [1, -1]) b.box(0.05, BELT_Y - 0.08, 0.05, C.steelDark, { x: sx * 0.3, z: 1.32 }, { r: 0.012, seg: 1, mat: 'metal' });
    // Area scanner on the floor plate: the cobot needs no fence
    if (cobot) {
      b.box(0.15, 0.12, 0.15, C.brass, { x: 0.42, z: -0.72 }, { r: 0.025 });
      b.cyl(0.05, 0.05, 0.05, C.ink, { x: 0.42, y: 0.12, z: -0.72 }, { seg: 14 });
    } else {
      fence(b, -1.05, -1.6, 1.05, -1.6);
      fence(b, 1.05, -1.6, 1.05, -0.6);
      fence(b, -1.05, -1.6, -1.05, -0.6);
    }
    panelStand(b, 0.98, 0.85, 0.25);
    const lamp = lampPole(b, -0.18 * k, 0.6, zBase - 0.16);
    root.add(b.build());
    const arm = new RobotArm(kit, { a: 0.78 * k, b: 0.72 * k, thick: k, shoulder: 0.3 * k, tool: vacuumTool(kit, 0.58, 0.44, 4, 3, 0.2), toolLen: 0.2 + 0.14 * k, joint: robot ? C.brass : C.olive });
    arm.root.position.set(0, 0.6, zBase);
    root.add(arm.root);
    let ty = 1.5, tz = 0;
    return {
      root, top: 1.95, lamp,
      spots: [{ x: 1.02, z: 1.3, yaw: Math.PI - 0.1 }, { x: -0.75, z: 1.3, yaw: Math.PI }],
      item: (f, out) => { const m = packTimeline(f.progress); out.y = m.y; if (m.done) { out.form = 'case'; out.y = BELT_Y; } },
      extras: (f, draw) => {
        const m = packTimeline(Math.max(0, f.progress));
        if (f.progress >= 0 && !m.done) draw.emptyCase(0, BELT_Y - 0.005, lerp(1.12, 0, m.slide));
        if (f.progress < 0 || m.slide > 0.95) draw.emptyCase(0, BELT_Y - 0.005, lerp(1.2, 1.12, f.progress < 0 ? 1 : ramp(f.progress, 0.84, 1)));
      },
      update: (f) => {
        const p = f.progress;
        const m = packTimeline(Math.max(0, p));
        const down = p < 0 ? 0 : ramp(p, 0.36, 0.46) - ramp(p, 0.85, 0.98);
        const y = (p < 0 ? BELT_Y : m.y) + UNIT_H + lerp(0.36, 0, down);
        ty = damp(ty, y, 26, f.dt);
        tz = damp(tz, p < 0 ? -0.12 : 0, 8, f.dt);
        arm.reach(0, ty - 0.6, tz - zBase, 0);
      },
      work: (f, _k, out) => { out.reach = 0.46 + 0.05 * Math.sin(f.t * 1.9); out.lean = 0.08; },
    };
  }

  // By hand: two people, a table with empty cases
  table(b, 1.15, 0.72, 0.55, 0.72, -1.0);
  root.add(b.build());
  return {
    root, top: 1.55, lamp: null,
    spots: [{ x: -0.34, z: 0.88, yaw: Math.PI - 0.32 }, { x: -0.34, z: -0.88, yaw: 0.32 }, { x: 0.62, z: 0.92, yaw: Math.PI + 0.3 }],
    item: (f, out) => { const m = packTimeline(f.progress); out.y = m.y; if (m.done) { out.form = 'case'; out.y = BELT_Y; } },
    extras: (f, draw) => {
      const m = packTimeline(Math.max(0, f.progress));
      if (f.progress >= 0 && !m.done) draw.emptyCase(lerp(0.45, 0, m.slide), lerp(0.725, BELT_Y - 0.005, m.slide), lerp(-0.98, 0, m.slide));
      else draw.emptyCase(0.45, 0.725, -0.98);
      draw.emptyCase(1.02, 0.725, -0.98);
      draw.emptyCase(1.02, 0.725 + CASE.h, -0.98);
    },
    work: (f, k, out) => {
      const p = f.progress;
      const s = p < 0 ? 0 : ramp(p, 0.32, 0.46) - ramp(p, 0.86, 1);
      const up = p < 0 ? 0 : ramp(p, 0.46, 0.58) - ramp(p, 0.68, 0.84);
      out.reach = 0.2 + 0.52 * s + 0.24 * up;
      out.lean = 0.42 * s - 0.3 * up;
      out.dx = k === 0 ? 0.1 * s : 0.1 * s;
      out.bob = 0.015 * Math.sin(f.t * 5 + k);
    },
  };
}

// ---------------------------------------------------------------- palletizing
export const PALLET_X = 1.5;
const _slot = new Vector3();

/** Path of a case from the belt end to its place on the pallet; `side` leans the path towards the carrier. */
function stackPath(p: number, acc: number, side: number, out: { x: number; y: number; z: number }) {
  palletSlot(acc, _slot);
  const u = ramp(p, 0.46, 0.88);
  const y1 = LOW_Y + PALLET.h + _slot.y;
  out.x = lerp(0, PALLET_X + _slot.x, u);
  out.z = lerp(0, _slot.z, u) + side * 0.34 * Math.sin(Math.PI * clamp01(u));
  out.y = lerp(BELT_Y, y1, u) + Math.sin(Math.PI * clamp01(u)) * 0.36;
}

export function palletizer(kit: Kit, o: StationOptions): StationModel {
  const b = new Builder(kit);
  const root = new Group();
  const layer = o.tech === 'layer_palletizer';
  const robot = o.tech === 'robot_palletizer' || (o.level === 'auto' && !o.tech);
  const cobot = o.tech === 'cobot_palletizer' || (o.level === 'semi' && !o.tech);
  const tgt = { x: 0, y: 0, z: 0 };

  if (layer) {
    for (const sx of [1, -1]) for (const sz of [1, -1]) b.box(0.16, 2.7, 0.16, C.cream, { x: PALLET_X + sx * 0.86, z: sz * 0.78 }, { r: 0.04 });
    b.box(1.95, 0.26, 1.8, C.cream, { x: PALLET_X, y: 2.62 }, { r: 0.09, seg: 3 });
    b.box(1.97, 0.07, 1.82, C.olive, { x: PALLET_X, y: 2.66 }, { r: 0.032 });
    for (const sz of [1, -1]) b.box(1.5, 1.9, 0.014, '#e6f0d8', { x: PALLET_X, y: 0.6, z: sz * 0.8 }, { r: 0.004, seg: 1, mat: 'glass' });
    const lamp = lampPole(b, PALLET_X + 0.8, 2.88, 0.6);
    panelStand(b, 0.35, 1.05, 0.15);
    root.add(b.build());
    const lift = new Group();
    const lb = new Builder(kit);
    lb.box(1.5, 0.1, 1.2, C.steelDark, {}, { r: 0.03, mat: 'metal' });
    lift.add(lb.build());
    root.add(lift);
    let ly = 2;
    return {
      root, top: 3.0, anchor: 1.4, lamp, spots: [{ x: 0.35, z: 1.4, yaw: Math.PI }],
      update: (f) => { ly = damp(ly, LOW_Y + PALLET.h + (Math.floor(f.acc / 4) + 1) * CASE.h + 0.12 + 0.5 * (1 - ramp(f.progress, 0.3, 0.8)), 6, f.dt); lift.position.set(PALLET_X, ly, 0); },
      item: (f, out) => { stackPath(f.progress, f.acc, 0, tgt); out.x = tgt.x; out.y = tgt.y; out.z = tgt.z; },
      extras: (f, draw) => draw.pallet(PALLET_X, LOW_Y, 0, f.acc),
      work: (_f, _k, out) => { out.reach = 0.42; out.lean = 0.08; },
    };
  }

  if (cobot || robot) {
    const k = robot ? 1.45 : 1;
    const bx = 0.78, bz = robot ? -1.42 : -1.22, by = robot ? 0.34 : 0.62;
    b.box(0.62 * (robot ? 1.25 : 1), by, 0.6 * (robot ? 1.25 : 1), C.cream, { x: bx, z: bz }, { r: 0.05, seg: 3 });
    b.box(0.634 * (robot ? 1.25 : 1), 0.07, 0.614 * (robot ? 1.25 : 1), C.olive, { x: bx, y: by - 0.16, z: bz }, { r: 0.03 });
    b.box(0.8 * (robot ? 1.2 : 1), 0.05, 0.78 * (robot ? 1.2 : 1), C.inkSoft, { x: bx, z: bz }, { r: 0.02, seg: 1 });
    if (robot) {
      fence(b, -0.55, -2.0, 2.5, -2.0, 1.35);
      fence(b, 2.5, -2.0, 2.5, -0.75, 1.35);
      fence(b, -0.55, -2.0, -0.55, -0.6, 1.35);
    } else {
      b.box(0.15, 0.12, 0.15, C.brass, { x: 0.3, z: -0.95 }, { r: 0.025 });
      b.cyl(0.05, 0.05, 0.05, C.ink, { x: 0.3, y: 0.12, z: -0.95 }, { seg: 14 });
    }
    panelStand(b, 0.2, 1.0, 0.1);
    const lamp = lampPole(b, bx - 0.24, by, bz - 0.2);
    root.add(b.build());
    const arm = new RobotArm(kit, { a: 1.06 * k, b: 1.0 * k, thick: 1.18 * k, shoulder: 0.36 * k, tool: vacuumTool(kit, 0.52, 0.38, 3, 2, 0.2), toolLen: 0.2 + 0.14 * 1.18 * k, joint: robot ? C.brass : C.olive });
    arm.root.position.set(bx, by, bz);
    root.add(arm.root);
    const tip = { x: 0, y: 1.7, z: 0 };
    return {
      root, top: robot ? 2.7 : 2.35, anchor: 0.9, lamp,
      spots: [{ x: 0.2, z: 1.42, yaw: Math.PI }, { x: 2.35, z: 1.25, yaw: Math.PI + 0.5 }],
      item: (f, out) => { stackPath(f.progress, f.acc, 0, tgt); out.x = tgt.x; out.y = tgt.y; out.z = tgt.z; },
      extras: (f, draw) => draw.pallet(PALLET_X, LOW_Y, 0, f.acc),
      update: (f) => {
        const p = f.progress;
        if (p < 0) { tgt.x = 0; tgt.y = BELT_Y + 0.55; tgt.z = 0; }
        else {
          stackPath(p, f.acc, 0, tgt);
          // Hover above the belt, dip to grip, let go and swing back.
          const free = 1 - (ramp(p, 0.36, 0.45) - ramp(p, 0.88, 0.96));
          const back = ramp(p, 0.9, 1);
          tgt.x = lerp(tgt.x, 0.35, back * 0.6);
          tgt.y += free * 0.42;
        }
        const s = p >= 0.4 && p <= 0.9 ? 40 : 11;
        tip.x = damp(tip.x, tgt.x, s, f.dt);
        tip.y = damp(tip.y, tgt.y + CASE.h, s, f.dt);
        tip.z = damp(tip.z, tgt.z, s, f.dt);
        arm.reach(tip.x - bx, tip.y - by, tip.z - bz, 0);
      },
      work: (f, _k, out) => { out.reach = 0.46 + 0.05 * Math.sin(f.t * 1.6); out.lean = 0.08; },
    };
  }

  // By hand: two people take turns
  return {
    root, top: 1.75, anchor: 0.9, lamp: null,
    spots: [{ x: 0.5, z: 0.92, yaw: Math.PI }, { x: 0.5, z: -0.92, yaw: 0 }, { x: 2.55, z: 0.5, yaw: -Math.PI / 2 }],
    item: (f, out) => { stackPath(f.progress, f.acc, f.acc % 2 ? -1 : 1, tgt); out.x = tgt.x; out.y = tgt.y; out.z = tgt.z; },
    extras: (f, draw) => draw.pallet(PALLET_X, LOW_Y, 0, f.acc),
    work: (f, k, out) => {
      const mine = f.progress >= 0 && f.acc % 2 === k;
      const p = mine ? f.progress : 0;
      const hold = ramp(p, 0.34, 0.46) - ramp(p, 0.88, 0.99);
      const u = ramp(p, 0.46, 0.88) * (1 - ramp(p, 0.9, 1));
      out.reach = 0.12 + 0.56 * hold + 0.2 * Math.sin(Math.PI * u) * hold;
      out.lean = 0.7 * hold * (1 - Math.sin(Math.PI * u) * 0.8);
      out.dx = 0.95 * u - 0.3 * hold * (1 - u);
      out.dyaw = (k ? 1 : -1) * 0.35 * (u - 0.5) * hold;
      out.bob = 0.03 * Math.abs(Math.sin(u * Math.PI * 3)) * hold;
    },
  };
}

// ---------------------------------------------------------------- stretch wrapping
export function wrapper(kit: Kit, o: StationOptions): StationModel {
  const b = new Builder(kit);
  const root = new Group();
  const auto = o.level === 'auto' || !!o.tech;
  b.cyl(0.92, 0.95, 0.07, C.steelDark, { y: LOW_Y - 0.09 }, { seg: 40, mat: 'metal' });
  b.cyl(0.98, 1.02, 0.12, C.cream, { y: 0.02 }, { seg: 40 });
  b.box(0.36, 0.3, 0.42, C.cream, { z: -1.12 }, { r: 0.05, seg: 3 });
  b.box(0.17, 2.05, 0.17, C.cream, { z: -1.12, y: 0.2 }, { r: 0.045, seg: 3 });
  b.box(0.184, 0.08, 0.184, C.olive, { z: -1.12, y: 2.08 }, { r: 0.034 });
  const lamp = lampPole(b, 0, 2.25, -1.12);
  if (auto) { panelStand(b, 0.95, 1.05, 0.2); fence(b, -0.95, -1.4, 0.95, -1.4, 1.1); }
  root.add(b.build());
  const carriage = new Group();
  const cb = new Builder(kit);
  cb.box(0.26, 0.5, 0.2, C.inkSoft, {}, { r: 0.03 });
  cb.cyl(0.085, 0.085, 0.46, '#fbfdf6', { y: 0.02, z: 0.2 }, { seg: 20 });
  cb.cyl(0.03, 0.03, 0.54, C.brass, { y: -0.02, z: 0.2 }, { seg: 10 });
  carriage.add(cb.build());
  carriage.position.set(0, 0.35, -0.97);
  root.add(carriage);
  return {
    root, top: 2.5, lamp,
    spots: [{ x: 0.95, z: 1.25, yaw: Math.PI + 0.5 }],
    update: (f) => { const p = Math.max(0, f.progress); carriage.position.y = damp(carriage.position.y, 0.32 + 0.95 * (ramp(p, 0.4, 0.68) - ramp(p, 0.68, 0.92)), 8, f.dt); },
    item: (f, out) => { out.yaw += ramp(f.progress, 0.36, 0.96) * Math.PI * 6; out.film = ramp(f.progress, 0.42, 0.72); },
    work: (f, _k, out) => { const s = f.progress < 0 ? 0 : ramp(f.progress, 0.25, 0.35) - ramp(f.progress, 0.42, 0.5); out.reach = 0.3 + 0.45 * s; out.lean = 0.4 * s; },
  };
}

// ---------------------------------------------------------------- transport to the warehouse
export function transport(kit: Kit, o: StationOptions): StationModel {
  const root = new Group();
  const truck = new Group();
  const b = new Builder(kit);
  const amr = o.tech === 'amr_fleet' || (o.level === 'auto' && !o.tech);
  const conveyor = o.tech === 'conveyor';
  let forks: Group | null = null;

  if (conveyor) {
    b.box(2.9, 0.12, 1.16, C.steel, { x: 1.45, y: LOW_Y - 0.14 }, { r: 0.02, seg: 1, mat: 'metal' });
    for (let i = 0; i < 17; i++) b.cyl(0.045, 0.045, 1.08, C.steelDark, { x: 0.1 + i * 0.17, y: LOW_Y - 0.035, z: -0.54, rx: Math.PI / 2 }, { seg: 10, mat: 'metal' });
    for (const x of [0.4, 1.5, 2.6]) for (const z of [0.5, -0.5]) b.box(0.07, LOW_Y - 0.1, 0.07, C.steelDark, { x, z }, { r: 0.015, seg: 1 });
    const lamp = lampPole(b, 2.6, 0.2, -0.75);
    root.add(b.build());
    return {
      root, top: 1.3, anchor: 1.2, lamp, spots: [{ x: 1.4, z: 1.2, yaw: Math.PI }],
      item: (f, out) => { const u = ramp(f.progress, 0.4, 0.96); out.x += u * 2.6; out.scale = 1 - ramp(f.progress, 0.9, 1); },
      work: (_f, _k, out) => { out.reach = 0.35; out.lean = 0.05; },
    };
  }

  if (amr) {
    b.box(1.1, 0.17, 0.72, C.cream, { y: 0.03 }, { r: 0.07, seg: 3 });
    b.box(1.114, 0.05, 0.734, C.olive, { y: 0.1 }, { r: 0.022 });
    b.box(0.8, 0.03, 0.55, C.inkSoft, { y: 0.19 }, { r: 0.012, seg: 1 });
    for (const s of [1, -1]) b.box(0.012, 0.045, 0.4, '#6ee7b7', { x: s * 0.555, y: 0.06 }, { r: 0.004, seg: 1, mat: 'glow' });
    truck.add(b.build());
  } else {
    // Counterbalance forklift, forks towards the line
    b.box(1.0, 0.5, 0.78, C.olive, { x: 0.12, y: 0.16 }, { r: 0.12, seg: 3 });
    b.box(0.42, 0.34, 0.76, C.oliveDark, { x: 0.44, y: 0.58 }, { r: 0.09, seg: 3 });
    b.box(0.36, 0.1, 0.44, C.ink, { x: 0.06, y: 0.66 }, { r: 0.04 });
    b.box(0.1, 0.36, 0.44, C.ink, { x: 0.22, y: 0.74 }, { r: 0.04 });
    for (const [wx, r] of [[-0.24, 0.19], [0.44, 0.16]] as const) for (const s of [1, -1]) { b.cyl(r, r, 0.13, C.ink, { x: wx, y: r, z: s * 0.39 - 0.065, rx: Math.PI / 2 }, { seg: 20 }); b.cyl(r * 0.5, r * 0.5, 0.14, C.brass, { x: wx, y: r, z: s * 0.39 - 0.07, rx: Math.PI / 2 }, { seg: 14 }); }
    for (const [x, z] of [[-0.3, 0.34], [-0.3, -0.34], [0.5, 0.34], [0.5, -0.34]]) b.box(0.045, 0.98, 0.045, C.inkSoft, { x, y: 0.62, z }, { r: 0.012, seg: 1 });
    b.box(0.92, 0.05, 0.76, C.inkSoft, { x: 0.1, y: 1.58 }, { r: 0.02 });
    for (const s of [1, -1]) b.box(0.07, 1.55, 0.07, C.steelDark, { x: -0.5, y: 0.08, z: s * 0.2 }, { r: 0.015, seg: 1, mat: 'metal' });
    b.box(0.06, 0.06, 0.46, C.steelDark, { x: -0.5, y: 1.52 }, { r: 0.015, seg: 1, mat: 'metal' });
    // Driver
    b.capsule(0.15, 0.5, C.vest, { x: 0.06, y: 0.74 }, { seg: 14 });
    b.ball(0.12, C.skin, { x: 0.05, y: 1.34 }, { seg: 14 });
    b.ball(0.128, C.oliveDark, { x: 0.06, y: 1.37 }, { seg: 14 });
    truck.add(b.build());
    forks = new Group();
    const fb = new Builder(kit);
    for (const s of [1, -1]) fb.box(0.98, 0.035, 0.11, C.steelDark, { x: -1.02, y: 0.02, z: s * 0.22 }, { r: 0.012, seg: 1, mat: 'metal' });
    fb.box(0.06, 0.34, 0.56, C.steelDark, { x: -0.55, y: 0 }, { r: 0.015, seg: 1, mat: 'metal' });
    forks.add(fb.build());
    truck.add(forks);
  }
  root.add(truck);
  const grip = amr ? 0 : 1.02; // distance between the vehicle and the pallet it carries
  const home = amr ? 1.9 : 2.25;
  const under = (o.loadY ?? LOW_Y) - 0.08;
  let tx = home;
  let lift = 0;
  return {
    root, top: amr ? 1.2 : 1.85, anchor: 1.2, lamp: null,
    spots: amr ? [{ x: 1.4, z: 1.2, yaw: Math.PI }] : [],
    update: (f) => {
      const p = f.progress;
      const goal = p < 0 ? home : p < 0.55 ? lerp(home, grip, ramp(p, 0.28, 0.5)) : grip + 2.0 * ramp(p, 0.6, 0.95);
      tx = p >= 0.5 ? goal : damp(tx, goal, 7, f.dt);
      lift = damp(lift, p > 0.5 && p < 0.97 ? 0.13 : 0, 9, f.dt);
      truck.position.set(tx, 0, 0);
      if (forks) forks.position.y = under + lift;
      else truck.position.y = Math.max(0, under - LOW_Y + 0.08);
    },
    item: (f, out) => {
      const p = f.progress;
      out.y += (p > 0.5 ? 0.13 * ramp(p, 0.5, 0.6) : 0);
      out.x += 2.0 * ramp(p, 0.6, 0.95);
      out.scale = 1 - ramp(p, 0.9, 0.99);
    },
    work: (_f, _k, out) => { out.reach = 0.35; out.lean = 0.05; },
  };
}

// ---------------------------------------------------------------- paperwork
export function desk(kit: Kit, o: StationOptions): StationModel {
  const b = new Builder(kit);
  const root = new Group();
  const digital = !!o.tech || o.level === 'auto';
  b.box(1.5, 0.06, 0.72, C.wood, { y: 0.72, z: 0.12 }, { r: 0.025 });
  b.box(1.4, 0.4, 0.04, C.cream, { y: 0.3, z: 0.42 }, { r: 0.015, seg: 1 });
  for (const s of [1, -1]) b.box(0.06, 0.72, 0.6, C.steelDark, { x: s * 0.68, z: 0.12 }, { r: 0.015, seg: 1 });
  b.box(0.95, 1.4, 0.34, C.creamDark, { x: 0.0, z: -1.02 }, { r: 0.03 });
  const folders = [C.olive, C.brass, C.oliveLight, C.kraft, C.oliveDark, C.sand];
  for (let r = 0; r < 3; r++) for (let i = 0; i < (digital ? 3 : 7); i++) b.box(0.085, 0.3, 0.24, folders[(i + r * 2) % folders.length], { x: -0.36 + i * 0.115, y: 0.16 + r * 0.42, z: -0.9 }, { r: 0.01, seg: 1 });
  if (digital) {
    b.box(0.62, 0.4, 0.035, C.ink, { x: -0.22, y: 0.92, z: 0.0, ry: 0.14 }, { r: 0.02 });
    b.box(0.56, 0.34, 0.006, C.screen, { x: -0.217, y: 0.95, z: 0.021, ry: 0.14 }, { r: 0.004, seg: 1, mat: 'glow' });
    b.cyl(0.03, 0.05, 0.16, C.steelDark, { x: -0.22, y: 0.78, z: -0.02 }, { seg: 12, mat: 'metal' });
    for (let i = 0; i < 3; i++) { b.box(0.26, 0.03, 0.006, C.oliveLight, { x: -0.16, y: 1.0 + i * 0.085, z: 0.028, ry: 0.14 }, { r: 0.002, seg: 1, mat: 'glow' }); b.box(0.045, 0.045, 0.006, C.good, { x: -0.38, y: 0.993 + i * 0.085, z: 0.056, ry: 0.14 }, { r: 0.002, seg: 1, mat: 'glow' }); }
    b.box(0.24, 0.02, 0.32, C.ink, { x: 0.42, y: 0.78, z: 0.14, ry: -0.3 }, { r: 0.012, seg: 1 });
    b.box(0.2, 0.004, 0.27, C.screen, { x: 0.42, y: 0.8, z: 0.14, ry: -0.3 }, { r: 0.002, seg: 1, mat: 'glow' });
  } else {
    const heap = (x: number, z: number, n: number) => { for (let i = 0; i < n; i++) b.box(0.24, 0.02, 0.32, i % 3 === 2 ? '#efe3c6' : '#fffdf6', { x: x + Math.sin(i * 2.4) * 0.018, y: 0.78 + i * 0.021, z: z + Math.cos(i * 1.7) * 0.014, ry: Math.sin(i * 1.3) * 0.13 }, { r: 0.003, seg: 1 }); };
    heap(-0.48, 0.12, 15);
    heap(-0.16, 0.16, 7);
    b.box(0.26, 0.018, 0.34, C.brassDark, { x: 0.32, y: 0.78, z: 0.16, ry: -0.2 }, { r: 0.006, seg: 1 });
    b.box(0.21, 0.006, 0.27, '#fffdf6', { x: 0.32, y: 0.798, z: 0.175, ry: -0.2 }, { r: 0.002, seg: 1 });
  }
  root.add(b.build());
  return {
    root, top: 1.6, lamp: null,
    spots: [{ x: 0.12, z: -0.5, yaw: 0 }, { x: 0.62, z: -0.5, yaw: 0 }],
    work: (f, _k, out) => { out.reach = 0.5 + 0.07 * Math.sin(f.t * (digital ? 2.2 : 4.4)); out.lean = digital ? 0.12 : 0.34; out.dyaw = Math.sin(f.t * 0.6) * 0.1; },
  };
}
