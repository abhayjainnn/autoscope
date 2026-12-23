import {
  BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, Color, CylinderGeometry, DoubleSide, Euler, Group, LatheGeometry, Material, Matrix4,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, RepeatWrapping, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LinePath } from './path';

/** Site colours (olive, sand, warm neutrals), so the 3D model belongs to the page. */
export const C = {
  white: '#fdfaf2',
  cream: '#f4ecdb',
  creamDark: '#e0d5bd',
  olive: '#6b7834',
  oliveDark: '#414a22',
  oliveLight: '#a3b061',
  sand: '#dfbf80',
  brass: '#c3974b',
  brassDark: '#8f6a30',
  ink: '#2f2c25',
  inkSoft: '#57503f',
  steel: '#c4beb0',
  steelDark: '#8a8373',
  belt: '#38342b',
  plate: '#d8d4c8',
  zone: '#cbc6b7',
  wood: '#cfa468',
  woodDark: '#ab7f46',
  kraft: '#cda671',
  crate: '#7f8d40',
  crateDark: '#5c6830',
  glass: '#5f7d34',
  glassLight: '#b9cf92',
  water: '#8fb4b8',
  label: '#fbf3df',
  skin: '#e6b993',
  vest: '#d9853a',
  staff: '#8a9560',
  trousers: '#4a4a38',
  good: '#10b981',
  warn: '#f59e0b',
  bad: '#f43f5e',
  screen: '#cfe3c0',
} as const;

export const TONE_HEX = { good: C.good, warn: C.warn, bad: C.bad } as const;

/** Belt surface height and the size of one case. Everything else is built around these. */
export const BELT_Y = 0.64;
export const BELT_W = 0.78;
export const CASE = { l: 0.62, w: 0.47, h: 0.36 };
export const PALLET = { l: 1.34, w: 1.02, h: 0.15 };
export const LOW_Y = 0.24;

export type MatName = 'paint' | 'metal' | 'glass' | 'glow';

/** Shared materials plus a list of everything that has to be freed when the scene goes away. */
export class Kit {
  readonly mats: Record<MatName, Material>;
  private trash = new Set<{ dispose(): void }>();

  constructor() {
    this.mats = {
      paint: this.own(new MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0 })),
      metal: this.own(new MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.72 })),
      glass: this.own(new MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.26, depthWrite: false, side: DoubleSide })),
      glow: this.own(new MeshBasicMaterial({ vertexColors: true, toneMapped: false })),
    };
  }

  own<T extends { dispose(): void }>(x: T): T {
    this.trash.add(x);
    return x;
  }

  dispose() {
    for (const x of this.trash) x.dispose();
    this.trash.clear();
  }
}

export interface Place {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  s?: number;
}

const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _p = new Vector3();
const _s = new Vector3();

export function placeMatrix(p: Place, out = new Matrix4()) {
  _e.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
  return out.compose(_p.set(p.x ?? 0, p.y ?? 0, p.z ?? 0), _q.setFromEuler(_e), _s.setScalar(p.s ?? 1));
}

/** Colours a geometry and strips what merging does not need. */
export function tinted(geo: BufferGeometry, color: string): BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const c = new Color(color);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new BufferAttribute(a, 3));
  g.morphAttributes = {};
  return g;
}

/**
 * Collects simple shapes and merges them into one mesh per material, which keeps a detailed machine at 1-3 draw calls.
 * Every shape stands on its base: x/y/z is the middle of its underside, before rotation.
 */
export class Builder {
  private bins = new Map<MatName, BufferGeometry[]>();
  constructor(private kit: Kit) {}

  add(geo: BufferGeometry, color: string, p: Place = {}, mat: MatName = 'paint') {
    const g = tinted(geo, color);
    g.applyMatrix4(placeMatrix(p, _m));
    const bin = this.bins.get(mat);
    if (bin) bin.push(g);
    else this.bins.set(mat, [g]);
    return this;
  }

  /** Box with soft edges. */
  box(w: number, h: number, d: number, color: string, p: Place = {}, o: { r?: number; seg?: number; mat?: MatName } = {}) {
    const r = Math.min(o.r ?? 0.05, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
    const g = new RoundedBoxGeometry(w, h, d, o.seg ?? 2, Math.max(0.002, r));
    g.translate(0, h / 2, 0);
    return this.add(g, color, p, o.mat);
  }

  /** Upright cylinder or cone; rotate it with rx/rz to lay it down. */
  cyl(rTop: number, rBottom: number, h: number, color: string, p: Place = {}, o: { seg?: number; mat?: MatName; open?: boolean } = {}) {
    const g = new CylinderGeometry(rTop, rBottom, h, o.seg ?? 20, 1, o.open ?? false);
    g.translate(0, h / 2, 0);
    return this.add(g, color, p, o.mat);
  }

  capsule(r: number, h: number, color: string, p: Place = {}, o: { seg?: number; mat?: MatName } = {}) {
    const g = new CapsuleGeometry(r, Math.max(0.001, h - 2 * r), 4, o.seg ?? 12);
    g.translate(0, h / 2, 0);
    return this.add(g, color, p, o.mat);
  }

  ball(r: number, color: string, p: Place = {}, o: { seg?: number; mat?: MatName } = {}) {
    const seg = o.seg ?? 16;
    return this.add(new SphereGeometry(r, seg, Math.max(6, Math.round(seg * 0.7))), color, p, o.mat);
  }

  ring(r: number, tube: number, color: string, p: Place = {}, o: { seg?: number; mat?: MatName; arc?: number } = {}) {
    return this.add(new TorusGeometry(r, tube, 8, o.seg ?? 28, o.arc ?? Math.PI * 2), color, p, o.mat);
  }

  /** Turned shape from [radius, height] pairs. */
  lathe(points: [number, number][], color: string, p: Place = {}, o: { seg?: number; mat?: MatName } = {}) {
    return this.add(new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), o.seg ?? 12), color, p, o.mat);
  }

  /** Merged geometry of one material (for instancing). */
  geometry(mat: MatName = 'paint'): BufferGeometry {
    const parts = this.bins.get(mat) ?? [];
    const g = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
    if (parts.length > 1) for (const part of parts) part.dispose();
    this.bins.delete(mat);
    return this.kit.own(g);
  }

  /** One group with a mesh per material used. */
  build(opts: { shadow?: boolean } = {}): Group {
    const group = new Group();
    for (const mat of [...this.bins.keys()]) {
      const mesh = new Mesh(this.geometry(mat), this.kit.mats[mat]);
      const solid = mat === 'paint' || mat === 'metal';
      mesh.castShadow = solid && opts.shadow !== false;
      mesh.receiveShadow = solid;
      if (mat === 'glass') mesh.renderOrder = 2;
      group.add(mesh);
    }
    return group;
  }
}

/** Sweeps a cross-section [sideways, height] along the belt route. The outline is closed automatically. */
export function sweep(path: LinePath, s0: number, s1: number, outline: [number, number][], color: string): BufferGeometry {
  const pts = path.sample(s0, s1);
  const pos: number[] = [];
  const at = (i: number, k: number): [number, number, number] => {
    const { p } = pts[i];
    const [side, y] = outline[k];
    return [p.x - p.tz * side, y, p.z + p.tx * side]; // positive = right-hand side of travel
  };
  const tri = (a: number[], b: number[], c: number[]) => pos.push(...a, ...b, ...c);
  const n = outline.length;
  for (let i = 0; i < pts.length - 1; i++) {
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n;
      const a = at(i, k), b = at(i + 1, k), c = at(i + 1, j), d = at(i, j);
      tri(a, c, b);
      tri(a, d, c);
    }
  }
  for (let k = 1; k < n - 1; k++) {
    tri(at(0, 0), at(0, k), at(0, k + 1));
    tri(at(pts.length - 1, 0), at(pts.length - 1, k + 1), at(pts.length - 1, k));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  return tinted(g, color);
}

/** Flat strip along the route with a texture coordinate that follows the distance, so stripes can roll. */
export function ribbon(path: LinePath, s0: number, s1: number, width: number, y: number, repeat: number): BufferGeometry {
  const pts = path.sample(s0, s1, 0.1);
  const pos: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = [];
  pts.forEach(({ s, p }, i) => {
    for (const side of [-width / 2, width / 2]) {
      pos.push(p.x - p.tz * side, y, p.z + p.tx * side);
      nor.push(0, 1, 0);
      uv.push(s / repeat, side < 0 ? 0 : 1);
    }
    if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  // Make sure it faces up whatever the travel direction.
  const a = new Vector3().fromBufferAttribute(g.attributes.position as BufferAttribute, idx[0]);
  const b = new Vector3().fromBufferAttribute(g.attributes.position as BufferAttribute, idx[1]);
  const c = new Vector3().fromBufferAttribute(g.attributes.position as BufferAttribute, idx[2]);
  if (b.sub(a).cross(c.sub(a)).y < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  g.setIndex(idx);
  return g;
}

/** Small canvas-drawn texture; nothing is downloaded. */
export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, repeat = false) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// ---------------------------------------------------------------- small maths used by all moving parts
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 before a, 1 after b, smooth in between. */
export const ramp = (x: number, a: number, b: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Moves towards a target at a rate that does not depend on the frame rate. */
export const damp = (from: number, to: number, speed: number, dt: number) => lerp(from, to, 1 - Math.exp(-speed * dt));
export const easeOutBack = (t: number) => {
  const c = 1.45;
  const x = clamp01(t) - 1;
  return 1 + (c + 1) * x * x * x + c * x * x;
};
