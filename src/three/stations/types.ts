import type { Group } from 'three';
import type { AutomationLevel, StationType } from '../../types';
import { Builder, C } from '../kit';

/**
 * Station models are built in their own space: +x is downstream, +z is towards the viewer, y = 0 is the floor and the belt
 * runs along x at z = 0. Rows that run right to left are mirrored by the scene, so models never have to care about direction.
 */
export interface StationFrame {
  /** Scene time and step in seconds. */
  t: number;
  dt: number;
  /** Work done on the current unit, 0..1; -1 while waiting for one. */
  progress: number;
  /** Smoothed 0..1: is the station working? Use it to spin things up and down. */
  active: number;
  /** Cases already on the pallet being built, and how many make a full one. */
  acc: number;
  batch: number;
}

export type UnitForm = 'unit' | 'case' | 'pallet';

/** Where the unit being worked on is drawn. Comes pre-filled with its place on the belt. y is its underside. */
export interface ItemPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  visible: boolean;
  /** Set to change what is drawn, e.g. bottles that have become a full case. */
  form: UnitForm | null;
  /** 0..1 how full the bottles are and how far a pallet is wrapped; null = decided by the line. */
  full: number | null;
  film: number | null;
}

export interface WorkPose {
  reach: number;
  lean: number;
  dx: number;
  dz: number;
  dyaw: number;
  bob: number;
}

/** Draws products and cases that belong to a station (stacks, magazines) in station space. */
export interface ExtrasPainter {
  unit(x: number, y: number, z: number, full?: number): void;
  case(x: number, y: number, z: number, yaw?: number): void;
  emptyCase(x: number, y: number, z: number, yaw?: number): void;
  pallet(x: number, y: number, z: number, count: number, film?: number, yaw?: number): void;
}

export interface Spot {
  x: number;
  z: number;
  /** 0 = facing the viewer, PI = facing the belt from the front. */
  yaw: number;
}

export interface StationModel {
  root: Group;
  /** Places for people, most important first. */
  spots: Spot[];
  /** Highest point, for the label, and where along the station the label hangs. */
  top: number;
  anchor?: number;
  /** Position of the signal light, or null for a bare workplace. */
  lamp: [number, number, number] | null;
  update?(f: StationFrame): void;
  item?(f: StationFrame, out: ItemPose): void;
  work?(f: StationFrame, person: number, out: WorkPose): void;
  extras?(f: StationFrame, draw: ExtrasPainter): void;
}

export interface StationOptions {
  type: StationType;
  level: AutomationLevel;
  /** Technology class installed here (id from the catalogue), if any. */
  tech: string | null;
  /** Height at which units arrive: belt height for cases, lower for pallets. */
  loadY?: number;
}

/** Room a station needs up- and downstream of its working position, its depth and its height. */
export const FOOTPRINT: Record<StationType, { before: number; after: number; depth: number; tall: number }> = {
  depalletizing: { before: 2.25, after: 1.05, depth: 2.7, tall: 2.4 },
  filling: { before: 1.2, after: 1.2, depth: 2.7, tall: 2.6 },
  capping: { before: 1.0, after: 1.0, depth: 2.7, tall: 2.35 },
  labelling: { before: 1.05, after: 1.05, depth: 2.7, tall: 2.1 },
  inspection: { before: 1.05, after: 1.05, depth: 2.7, tall: 2.15 },
  checkweighing: { before: 0.95, after: 0.95, depth: 2.7, tall: 2 },
  case_erecting: { before: 1.15, after: 1.15, depth: 2.7, tall: 2 },
  case_packing: { before: 1.1, after: 1.1, depth: 2.9, tall: 2.05 },
  palletizing: { before: 0.85, after: 2.8, depth: 3.0, tall: 2.45 },
  stretch_wrapping: { before: 1.05, after: 1.05, depth: 2.9, tall: 2.55 },
  internal_transport: { before: 0.9, after: 2.9, depth: 2.7, tall: 1.9 },
  quality_documentation: { before: 1.2, after: 1.2, depth: 2.4, tall: 1.65 },
  order_documentation: { before: 1.2, after: 1.2, depth: 2.4, tall: 1.65 },
  manual_other: { before: 1.0, after: 1.0, depth: 2.6, tall: 1.65 },
};

// ---------------------------------------------------------------- shared machine parts

/** Machine housing: dark plinth, cream body with soft edges, olive band. */
export function cabinet(b: Builder, w: number, h: number, d: number, p: { x?: number; y?: number; z?: number } = {}, o: { band?: boolean; body?: string } = {}) {
  const x = p.x ?? 0, y = p.y ?? 0, z = p.z ?? 0;
  b.box(w - 0.08, 0.1, d - 0.08, C.inkSoft, { x, y, z }, { r: 0.02, seg: 1 });
  b.box(w, h - 0.08, d, o.body ?? C.cream, { x, y: y + 0.08, z }, { r: 0.075, seg: 3 });
  if (o.band !== false) b.box(w + 0.014, 0.075, d + 0.014, C.olive, { x, y: y + h - 0.2, z }, { r: 0.034, seg: 2 });
}

/** Operator panel on an arm. */
export function panel(b: Builder, x: number, y: number, z: number, ry = 0) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const at = (dx: number, dz: number) => ({ x: x + dx * c + dz * s, z: z - dx * s + dz * c });
  b.box(0.36, 0.27, 0.05, C.ink, { ...at(0, 0), y, ry, rx: -0.16 }, { r: 0.022 });
  b.box(0.3, 0.2, 0.008, C.screen, { ...at(0, 0.03), y: y + 0.036, ry, rx: -0.16 }, { r: 0.004, seg: 1, mat: 'glow' });
  b.box(0.16, 0.022, 0.006, C.olive, { ...at(-0.04, 0.04), y: y + 0.165, ry, rx: -0.16 }, { r: 0.002, seg: 1, mat: 'glow' });
  b.box(0.05, 0.075, 0.006, C.oliveLight, { ...at(-0.09, 0.041), y: y + 0.06, ry, rx: -0.16 }, { r: 0.002, seg: 1, mat: 'glow' });
  b.box(0.05, 0.045, 0.006, C.brass, { ...at(-0.02, 0.041), y: y + 0.06, ry, rx: -0.16 }, { r: 0.002, seg: 1, mat: 'glow' });
  b.box(0.05, 0.095, 0.006, C.oliveLight, { ...at(0.05, 0.041), y: y + 0.06, ry, rx: -0.16 }, { r: 0.002, seg: 1, mat: 'glow' });
}

/** Freestanding panel. */
export function panelStand(b: Builder, x: number, z: number, ry = 0) {
  b.cyl(0.15, 0.17, 0.035, C.inkSoft, { x, z }, { seg: 18 });
  b.cyl(0.028, 0.028, 0.98, C.steelDark, { x, z: z - 0.03 }, { mat: 'metal', seg: 10 });
  panel(b, x, 0.94, z, ry);
}

/** Pole that carries the signal light; the coloured lens itself is drawn by the scene. */
export function lampPole(b: Builder, x: number, y: number, z: number): [number, number, number] {
  b.cyl(0.02, 0.02, 0.2, C.steelDark, { x, y, z }, { mat: 'metal', seg: 8 });
  b.cyl(0.05, 0.05, 0.03, C.ink, { x, y: y + 0.18, z }, { seg: 14 });
  return [x, y + 0.21, z];
}

export function table(b: Builder, w: number, h: number, d: number, x: number, z: number, top: string = C.wood) {
  b.box(w, 0.055, d, top, { x, y: h - 0.055, z }, { r: 0.022 });
  for (const sx of [1, -1]) for (const sz of [1, -1]) b.box(0.055, h - 0.055, 0.055, C.steelDark, { x: x + sx * (w / 2 - 0.07), z: z + sz * (d / 2 - 0.07) }, { r: 0.012, seg: 1, mat: 'metal' });
  b.box(w - 0.16, 0.03, d - 0.14, C.steel, { x, y: h * 0.3, z }, { r: 0.01, seg: 1, mat: 'metal' });
}

/** See-through safety fence between two points. */
export function fence(b: Builder, x0: number, z0: number, x1: number, z1: number, h = 1.25) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(len / 1.0));
  const ry = -Math.atan2(z1 - z0, x1 - x0);
  for (let i = 0; i <= n; i++) b.box(0.05, h, 0.05, C.brass, { x: x0 + ((x1 - x0) * i) / n, z: z0 + ((z1 - z0) * i) / n, ry }, { r: 0.012, seg: 1 });
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  b.box(len, 0.035, 0.035, C.brass, { x: mx, y: h - 0.035, z: mz, ry }, { r: 0.01, seg: 1 });
  b.box(len, 0.035, 0.035, C.brass, { x: mx, y: 0.14, z: mz, ry }, { r: 0.01, seg: 1 });
  b.box(len - 0.05, h - 0.24, 0.014, '#eef0dc', { x: mx, y: 0.18, z: mz, ry }, { r: 0.003, seg: 1, mat: 'glass' });
}
