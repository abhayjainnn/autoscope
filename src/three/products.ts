import { BoxGeometry, Color, Group, Matrix4, MeshStandardMaterial, Vector3, type BufferGeometry, type InstancedMesh, type Material } from 'three';
import type { SubSector } from '../types';
import { Builder, C, CASE, Kit, PALLET, clamp01, tinted } from './kit';

/** What one belt unit (= the contents of one case) looks like in each food sector. */
interface Look {
  body: BufferGeometry;
  lid: BufferGeometry | null;
  label: BufferGeometry | null;
  /** Colour of the body before and after filling. */
  empty: string;
  full: string;
  clear: boolean;
  case: 'crate' | 'carton';
}

const grid = (nx: number, nz: number, dx: number, dz: number) => {
  const out: [number, number][] = [];
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) out.push([(i - (nx - 1) / 2) * dx, (k - (nz - 1) / 2) * dz]);
  return out;
};

function makeLook(kit: Kit, sector: SubSector): Look {
  const body = new Builder(kit), lid = new Builder(kit), label = new Builder(kit);
  const W = '#ffffff';
  switch (sector) {
    case 'dairy':
      for (const [x, z] of grid(4, 3, 0.148, 0.148)) {
        body.lathe([[0, 0], [0.05, 0], [0.066, 0.17], [0.07, 0.175]], W, { x, z }, { seg: 12 });
        lid.cyl(0.07, 0.07, 0.012, '#dfbf80', { x, y: 0.175, z }, { seg: 12 });
        label.cyl(0.0655, 0.0575, 0.07, '#a3b061', { x, y: 0.055, z }, { seg: 12, open: true });
      }
      return { body: body.geometry(), lid: lid.geometry(), label: label.geometry(), empty: '#fbf7ec', full: '#fbf7ec', clear: false, case: 'carton' };
    case 'bakery':
      for (const [x, z] of grid(2, 1, 0.3, 0.3)) {
        body.box(0.26, 0.2, 0.4, W, { x, z }, { r: 0.09, seg: 3 });
        lid.cyl(0.03, 0.045, 0.07, '#f4ecdb', { x, y: 0.1, z: z + 0.19, rx: Math.PI / 2 }, { seg: 8 });
        label.box(0.17, 0.012, 0.2, '#fbf3df', { x, y: 0.195, z }, { r: 0.005, seg: 1 });
      }
      return { body: body.geometry(), lid: lid.geometry(), label: label.geometry(), empty: '#c98f4e', full: '#c98f4e', clear: false, case: 'crate' };
    case 'confectionery':
      for (const [x, z] of grid(5, 2, 0.115, 0.22)) {
        body.box(0.09, 0.055, 0.19, W, { x, z }, { r: 0.018, seg: 1 });
        lid.box(0.075, 0.03, 0.012, '#dfbf80', { x, y: 0.012, z: z + 0.1 }, { r: 0.004, seg: 1 });
        label.box(0.066, 0.006, 0.12, '#dfbf80', { x, y: 0.054, z }, { r: 0.002, seg: 1 });
      }
      return { body: body.geometry(), lid: lid.geometry(), label: label.geometry(), empty: '#5a3a28', full: '#5a3a28', clear: false, case: 'carton' };
    case 'ready_meals':
      for (const [x, z] of grid(2, 2, 0.3, 0.225)) {
        body.box(0.27, 0.075, 0.2, W, { x, z }, { r: 0.03, seg: 2 });
        lid.box(0.25, 0.008, 0.18, '#eef0dc', { x, y: 0.075, z }, { r: 0.004, seg: 1 });
        label.box(0.09, 0.006, 0.185, '#a3b061', { x, y: 0.083, z }, { r: 0.002, seg: 1 });
      }
      return { body: body.geometry(), lid: lid.geometry(), label: label.geometry(), empty: '#57503f', full: '#c98f4e', clear: false, case: 'carton' };
    case 'meat':
      for (const [x, z] of grid(2, 2, 0.3, 0.225)) {
        body.box(0.26, 0.06, 0.19, W, { x, z }, { r: 0.028, seg: 2 });
        lid.box(0.28, 0.008, 0.21, '#f4ecdb', { x, y: 0, z }, { r: 0.004, seg: 1 });
        label.box(0.1, 0.006, 0.08, '#fbf3df', { x: x + 0.05, y: 0.06, z }, { r: 0.002, seg: 1 });
      }
      return { body: body.geometry(), lid: lid.geometry(), label: label.geometry(), empty: '#a94f45', full: '#a94f45', clear: false, case: 'crate' };
    default:
      for (const [x, z] of grid(4, 3, 0.146, 0.146)) {
        body.lathe([[0, 0], [0.058, 0], [0.063, 0.018], [0.063, 0.215], [0.056, 0.255], [0.03, 0.315], [0.024, 0.335], [0.024, 0.372]], W, { x, z }, { seg: 12 });
        lid.cyl(0.029, 0.029, 0.03, C.brass, { x, y: 0.366, z }, { seg: 10 });
        label.cyl(0.0645, 0.0645, 0.1, C.label, { x, y: 0.075, z }, { seg: 12, open: true });
      }
      return { body: body.geometry(), lid: lid.geometry(), label: label.geometry(), empty: C.glassLight, full: C.glass, clear: true, case: 'crate' };
  }
}

/** A case as it leaves the packing station, or an empty one waiting there. */
export function caseBuilder(kit: Kit, look: Pick<Look, 'case' | 'clear' | 'full'>, filled: boolean): Builder {
  const kind = look.case;
  const b = new Builder(kit);
  const { l, w, h } = CASE;
  if (kind === 'carton' && !filled) {
    // Folded open box
    b.box(l, 0.02, w, '#b98f58', {}, { r: 0.004, seg: 1 });
    for (const s of [1, -1]) {
      b.box(l, h, 0.014, C.kraft, { z: s * (w / 2 - 0.007) }, { r: 0.004, seg: 1 });
      b.box(0.014, h, w, '#d9b684', { x: s * (l / 2 - 0.007) }, { r: 0.004, seg: 1 });
    }
    return b;
  }
  if (kind === 'carton') {
    b.box(l, h, w, C.kraft, {}, { r: 0.018, seg: 1 });
    b.box(l + 0.004, 0.006, 0.07, '#e6cfa3', { y: h - 0.002 }, { r: 0.002, seg: 1 });
    b.box(0.006, 0.1, 0.07, '#e6cfa3', { x: l / 2, y: h - 0.1 }, { r: 0.002, seg: 1 });
    b.box(0.006, 0.1, 0.07, '#e6cfa3', { x: -l / 2, y: h - 0.1 }, { r: 0.002, seg: 1 });
    for (const s of [1, -1]) b.box(0.18, 0.13, 0.006, C.label, { x: 0.12, y: 0.12, z: (s * w) / 2 }, { r: 0.002, seg: 1 });
    return b;
  }
  const t = 0.03;
  b.box(l, 0.05, w, C.crateDark, {}, { r: 0.012, seg: 1 });
  for (const s of [1, -1]) {
    b.box(l, h - 0.02, t, C.crate, { y: 0.02, z: (s * (w - t)) / 2 }, { r: 0.012, seg: 1 });
    b.box(t, h - 0.02, w, C.crate, { x: (s * (l - t)) / 2, y: 0.02 }, { r: 0.012, seg: 1 });
    b.box(l + 0.012, 0.045, 0.012, C.oliveLight, { y: h - 0.05, z: (s * w) / 2 }, { r: 0.004, seg: 1 });
    b.box(0.2, 0.055, 0.01, C.oliveDark, { y: h - 0.14, z: s * (w / 2 + 0.002) }, { r: 0.004, seg: 1 });
    b.box(0.01, 0.055, 0.17, C.oliveDark, { x: s * (l / 2 + 0.002), y: h - 0.14 }, { r: 0.004, seg: 1 });
  }
  if (filled && !look.clear) {
    // Packs lying in the crate
    b.box(l - 0.07, 0.02, w - 0.07, C.oliveDark, { y: h - 0.17 }, { r: 0.004, seg: 1 });
    for (const [x, z] of grid(2, 2, 0.275, 0.2)) {
      b.box(0.25, 0.12, 0.18, look.full, { x, y: h - 0.16, z }, { r: 0.05, seg: 2 });
      b.box(0.11, 0.006, 0.09, C.label, { x, y: h - 0.042, z }, { r: 0.002, seg: 1 });
    }
  } else if (filled) {
    b.box(l - 0.05, 0.02, w - 0.05, C.oliveDark, { y: h - 0.16 }, { r: 0.004, seg: 1 });
    for (const [x, z] of grid(4, 3, 0.14, 0.138)) {
      b.cyl(0.026, 0.054, 0.1, C.glass, { x, y: h - 0.15, z }, { seg: 8 });
      b.cyl(0.028, 0.028, 0.032, C.brass, { x, y: h - 0.05, z }, { seg: 8 });
    }
  }
  return b;
}

function palletGeometry(kit: Kit): BufferGeometry {
  const b = new Builder(kit);
  const { l, w, h } = PALLET;
  const board = (bw: number, bh: number, bd: number, color: string, x: number, y: number, z: number) => {
    const g = new BoxGeometry(bw, bh, bd);
    g.translate(x, y + bh / 2, z);
    b.add(g, color);
  };
  for (let i = 0; i < 5; i++) board(l, 0.028, w / 5 - 0.03, i % 2 ? C.wood : '#d8b377', 0, h - 0.028, -w / 2 + (i + 0.5) * (w / 5));
  for (const x of [-l / 2 + 0.08, 0, l / 2 - 0.08]) for (const z of [-w / 2 + 0.08, 0, w / 2 - 0.08]) board(0.15, h - 0.056, 0.12, C.woodDark, x, 0.028, z);
  for (const z of [-w / 2 + 0.08, 0, w / 2 - 0.08]) board(l, 0.028, 0.12, C.wood, 0, 0, z);
  return b.geometry();
}

const MAX = { unit: 90, case: 190, pallet: 14, film: 10 };
const _m = new Matrix4();
const _v = new Vector3();
const _c = new Color();

export interface UnitLook {
  /** 0 = empty, 1 = filled. */
  full: number;
  lid: boolean;
  label: boolean;
}

/** Position of case k on a pallet, relative to the top of the pallet: four per layer. */
export function palletSlot(k: number, out = new Vector3()) {
  const layer = Math.floor(k / 4);
  const q = k % 4;
  return out.set((q % 2 ? 1 : -1) * (CASE.l / 2 + 0.012), layer * CASE.h, (q < 2 ? -1 : 1) * (CASE.w / 2 + 0.012));
}

/** Draws every product, case and pallet in a handful of instanced draw calls. Filled anew each frame. */
export class ProductLayer {
  readonly group = new Group();
  private look: Look;
  private body: InstancedMesh;
  private lid: InstancedMesh | null;
  private label: InstancedMesh | null;
  private cases: InstancedMesh;
  private emptyCases: InstancedMesh;
  private pallets: InstancedMesh;
  private film: InstancedMesh;
  private all: InstancedMesh[] = [];
  private emptyColor: Color;
  private fullColor: Color;

  constructor(kit: Kit, sector: SubSector) {
    this.look = makeLook(kit, sector);
    const make = (g: BufferGeometry, m: Material, max: number, shadow = true) => {
      const im = kit.copies(g, m, max, shadow);
      this.group.add(im);
      this.all.push(im);
      return im;
    };
    const bodyMat = kit.own(this.look.clear
      ? new MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.84, envMapIntensity: 1.7 })
      : new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0 }));
    this.body = make(this.look.body, bodyMat, MAX.unit);
    this.lid = this.look.lid ? make(this.look.lid, kit.mats.paint, MAX.unit, false) : null;
    this.label = this.look.label ? make(this.look.label, kit.mats.paint, MAX.unit, false) : null;
    this.cases = make(caseBuilder(kit, this.look, true).geometry(), kit.mats.paint, MAX.case);
    this.emptyCases = make(caseBuilder(kit, this.look, false).geometry(), kit.mats.paint, 24);
    this.pallets = make(palletGeometry(kit), kit.mats.paint, MAX.pallet);
    const filmGeo = kit.own(tinted(new BoxGeometry(CASE.l * 2 + 0.09, 1, CASE.w * 2 + 0.09), '#ffffff'));
    filmGeo.translate(0, 0.5, 0);
    this.film = make(filmGeo, kit.own(new MeshStandardMaterial({ color: '#f7fbf3', vertexColors: true, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.34, envMapIntensity: 2, depthWrite: false })), MAX.film, false);
    this.film.renderOrder = 3;
    this.emptyColor = new Color(this.look.empty);
    this.fullColor = new Color(this.look.full);
  }

  begin() {
    for (const im of this.all) im.count = 0;
  }

  unit(m: Matrix4, look: UnitLook) {
    const i = this.body.count;
    if (i >= MAX.unit) return;
    this.body.count = i + 1;
    this.body.setMatrixAt(i, m);
    this.body.setColorAt(i, _c.copy(this.emptyColor).lerp(this.fullColor, clamp01(look.full)));
    if (look.lid && this.lid) this.lid.setMatrixAt(this.lid.count++, m);
    if (look.label && this.label) this.label.setMatrixAt(this.label.count++, m);
  }

  case(m: Matrix4) {
    if (this.cases.count < MAX.case) this.cases.setMatrixAt(this.cases.count++, m);
  }

  emptyCase(m: Matrix4) {
    if (this.emptyCases.count < 24) this.emptyCases.setMatrixAt(this.emptyCases.count++, m);
  }

  /** A pallet with `count` cases on it; `film` 0..1 is how far it is wrapped. `m` is the middle of its underside. */
  pallet(m: Matrix4, count: number, film = 0) {
    if (this.pallets.count >= MAX.pallet) return;
    this.pallets.setMatrixAt(this.pallets.count++, m);
    for (let k = 0; k < count; k++) {
      palletSlot(k, _v);
      _m.makeTranslation(_v.x, _v.y + PALLET.h, _v.z).premultiply(m);
      this.case(_m);
    }
    if (film > 0.01 && this.film.count < MAX.film) {
      const h = Math.ceil(count / 4) * CASE.h * clamp01(film) + 0.02;
      _m.makeScale(1, h, 1).setPosition(0, PALLET.h, 0).premultiply(m);
      this.film.setMatrixAt(this.film.count++, _m);
    }
  }

  end() {
    if (this.body.instanceColor) this.body.instanceColor.needsUpdate = true;
    for (const im of this.all) {
      im.instanceMatrix.needsUpdate = true;
    }
  }
}
