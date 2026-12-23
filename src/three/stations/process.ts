import { Group } from 'three';
import { BELT_Y, Builder, C, Kit, damp, lerp, ramp } from '../kit';
import { cabinet, lampPole, panel, panelStand, table, type StationModel, type StationOptions } from './types';

/** Up-and-down stroke during the middle of the cycle. */
const stroke = (p: number, a = 0.4, b = 0.52, c = 0.82, d = 0.96) => (p < 0 ? 0 : ramp(p, a, b) - ramp(p, c, d));

/** Glass-walled machine frame over the belt: bed, posts, windows, roof. */
function tunnel(b: Builder, w: number, d: number, roofY: number) {
  b.box(w, 0.46, d, C.cream, { y: 0.06 }, { r: 0.06, seg: 2 });
  b.box(w - 0.08, 0.08, d - 0.08, C.inkSoft, {}, { r: 0.02, seg: 1 });
  for (const sx of [1, -1]) for (const sz of [1, -1]) b.box(0.085, roofY - 0.48, 0.085, C.steel, { x: sx * (w / 2 - 0.075), y: 0.5, z: sz * (d / 2 - 0.075) }, { r: 0.02, mat: 'metal' });
  for (const sz of [1, -1]) b.box(w - 0.22, roofY - 0.62, 0.016, '#e6f0d8', { y: 0.56, z: sz * (d / 2 - 0.06) }, { r: 0.004, seg: 1, mat: 'glass' });
  b.box(w + 0.05, 0.3, d + 0.05, C.cream, { y: roofY }, { r: 0.1, seg: 3 });
  b.box(w + 0.066, 0.07, d + 0.066, C.olive, { y: roofY + 0.035 }, { r: 0.032, seg: 2 });
}

export function filler(kit: Kit, o: StationOptions): StationModel {
  const b = new Builder(kit);
  const root = new Group();
  const auto = o.level === 'auto';
  const roof = 1.62;
  tunnel(b, 1.95, 1.3, roof);
  // Product tank with sight glass and pipework
  b.lathe([[0, 0], [0.4, 0], [0.43, 0.05], [0.43, 0.42], [0.37, 0.53], [0.18, 0.6], [0, 0.61]], C.steel, { x: -0.38, y: roof + 0.29 }, { seg: 32, mat: 'metal' });
  b.ring(0.432, 0.02, C.olive, { x: -0.38, y: roof + 0.45, rx: Math.PI / 2 }, { seg: 36 });
  b.cyl(0.05, 0.05, 0.09, C.brass, { x: -0.38, y: roof + 0.88 }, { seg: 14 });
  b.cyl(0.17, 0.17, 0.3, C.oliveDark, { x: 0.5, y: roof + 0.29, z: -0.1 }, { seg: 22 });
  b.cyl(0.1, 0.1, 0.08, C.steel, { x: 0.5, y: roof + 0.59, z: -0.1 }, { seg: 18, mat: 'metal' });
  b.cyl(0.035, 0.035, 0.6, C.steel, { x: -0.03, y: roof + 0.42, z: -0.1, rz: -Math.PI / 2 }, { seg: 12, mat: 'metal' });
  const lamp = lampPole(b, 0.82, roof + 0.29, 0.42);
  panel(b, 1.12, 0.86, 0.72, 0.35);
  root.add(b.build());

  const head = new Group();
  const h = new Builder(kit);
  h.box(0.68, 0.1, 0.52, C.steel, { y: 0.17 }, { r: 0.03, mat: 'metal' });
  h.box(0.5, 0.05, 0.3, C.olive, { y: 0.26 }, { r: 0.02 });
  for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) h.cyl(0.02, 0.013, 0.18, C.steelDark, { x: (i - 1.5) * 0.146, z: (k - 1) * 0.146 }, { seg: 8, mat: 'metal' });
  h.cyl(0.045, 0.045, 0.3, C.steelDark, { y: 0.27 }, { seg: 12, mat: 'metal' });
  head.add(h.build());
  root.add(head);

  return {
    root, top: roof + 0.95, lamp,
    spots: [{ x: 0.75, z: 1.2, yaw: Math.PI - 0.5 }, { x: -0.7, z: 1.2, yaw: Math.PI }],
    update: (f) => { head.position.y = lerp(1.23, 1.03, stroke(f.progress)); },
    item: (f, out) => { out.full = ramp(f.progress, 0.48, 0.84); },
    work: (f, _k, out) => { out.reach = auto ? 0.42 + 0.08 * Math.sin(f.t * 1.7) : 0.3 + 0.5 * stroke(f.progress); out.lean = 0.12; },
  };
}

export function capper(kit: Kit, o: StationOptions): StationModel {
  const b = new Builder(kit);
  const root = new Group();
  const roof = 1.5;
  tunnel(b, 1.35, 1.2, roof);
  b.lathe([[0.05, 0], [0.3, 0.32], [0.32, 0.42], [0.3, 0.42]], C.brass, { x: -0.2, y: roof + 0.3 }, { seg: 26 });
  b.cyl(0.28, 0.28, 0.02, C.brassDark, { x: -0.2, y: roof + 0.66 }, { seg: 26 });
  const lamp = lampPole(b, 0.52, roof + 0.29, 0.36);
  panel(b, 0.84, 0.86, 0.66, 0.35);
  root.add(b.build());
  const press = new Group();
  const pb = new Builder(kit);
  pb.box(0.7, 0.12, 0.54, C.steel, { y: 0.1 }, { r: 0.03, mat: 'metal' });
  pb.cyl(0.05, 0.05, 0.3, C.steelDark, { y: 0.2 }, { seg: 12, mat: 'metal' });
  press.add(pb.build());
  const heads: Group[] = [];
  for (let i = 0; i < 4; i++) {
    const g = new Group();
    const hb = new Builder(kit);
    hb.cyl(0.055, 0.05, 0.11, C.olive, {}, { seg: 14 });
    hb.box(0.125, 0.03, 0.03, C.brass, { y: 0.04 }, { r: 0.008, seg: 1 });
    g.add(hb.build());
    g.position.x = (i - 1.5) * 0.146;
    heads.push(g);
    press.add(g);
  }
  root.add(press);
  return {
    root, top: roof + 0.8, lamp,
    spots: [{ x: 0.7, z: 1.15, yaw: Math.PI - 0.4 }],
    update: (f) => {
      press.position.y = lerp(1.2, 1.06, stroke(f.progress));
      for (const g of heads) g.rotation.y += f.dt * 9 * f.active;
    },
    work: (f, _k, out) => { out.reach = o.level === 'manual' ? 0.3 + 0.55 * stroke(f.progress) : 0.4; out.lean = 0.1; },
  };
}

export function labeller(kit: Kit, o: StationOptions): StationModel {
  const b = new Builder(kit);
  const root = new Group();
  const manual = o.level === 'manual' && !o.tech;
  if (manual) {
    table(b, 1.25, 0.82, 0.55, 0, -0.78);
    b.cyl(0.13, 0.13, 0.09, C.label, { x: -0.32, y: 0.82, z: -0.78 }, { seg: 22 });
    b.cyl(0.05, 0.05, 0.1, C.olive, { x: -0.32, y: 0.82, z: -0.78 }, { seg: 14 });
    b.box(0.34, 0.03, 0.24, C.label, { x: 0.25, y: 0.82, z: -0.76 }, { r: 0.008, seg: 1 });
    root.add(b.build());
    return {
      root, top: 1.55, lamp: null,
      spots: [{ x: 0.1, z: 0.92, yaw: Math.PI }, { x: 0.7, z: 0.92, yaw: Math.PI }],
      work: (f, _k, out) => { out.reach = 0.35 + 0.5 * stroke(f.progress); out.lean = 0.35 * stroke(f.progress); },
    };
  }
  cabinet(b, 1.7, 1.86, 0.52, { z: -0.78 });
  b.box(1.45, 0.05, 1.05, C.creamDark, { y: 0.42 }, { r: 0.02, seg: 1 });
  b.box(1.3, 0.42, 0.9, C.cream, {}, { r: 0.05 });
  // Backing-paper path and applicator that swings against the bottles
  b.box(0.62, 0.012, 0.13, C.label, { x: 0.02, y: 1.05, z: -0.47, rz: -0.55 }, { r: 0.004, seg: 1 });
  b.cyl(0.05, 0.05, 0.16, C.steel, { x: 0.32, y: 0.9, z: -0.54, rx: Math.PI / 2 }, { seg: 14, mat: 'metal' });
  b.cyl(0.04, 0.04, 0.16, C.steel, { x: -0.05, y: 1.02, z: -0.54, rx: Math.PI / 2 }, { seg: 14, mat: 'metal' });
  const lamp = lampPole(b, 0.68, 1.86, -0.78);
  panel(b, 1.02, 0.9, -0.42, 0.4);
  root.add(b.build());

  const reel = (r: number, x: number, y: number) => {
    const g = new Group();
    const rb = new Builder(kit);
    rb.cyl(r, r, 0.1, C.label, { z: -0.05, rx: Math.PI / 2 }, { seg: 34 });
    rb.cyl(r * 0.99, r * 0.99, 0.006, '#e8dcc0', { z: 0.049, rx: Math.PI / 2 }, { seg: 34 });
    rb.cyl(r * 0.36, r * 0.36, 0.13, C.olive, { z: -0.055, rx: Math.PI / 2 }, { seg: 22 });
    for (let i = 0; i < 3; i++) rb.box(r * 0.52, 0.03, 0.012, C.brass, { x: Math.cos((i * Math.PI * 2) / 3) * r * 0.66, y: Math.sin((i * Math.PI * 2) / 3) * r * 0.66, z: 0.056, rz: (i * Math.PI * 2) / 3 }, { r: 0.004, seg: 1 });
    g.add(rb.build());
    g.position.set(x, y, -0.44);
    root.add(g);
    return g;
  };
  const big = reel(0.31, -0.42, 1.38);
  const small = reel(0.2, 0.36, 1.45);

  const arm = new Group();
  const ab = new Builder(kit);
  ab.box(0.07, 0.3, 0.2, C.olive, { z: 0.06 }, { r: 0.025 });
  ab.box(0.1, 0.06, 0.26, C.steelDark, { y: 0.28, z: -0.02 }, { r: 0.02, mat: 'metal' });
  arm.add(ab.build());
  root.add(arm);
  return {
    root, top: 2.05, lamp,
    spots: [{ x: 0.85, z: 0.95, yaw: Math.PI - 0.5 }, { x: -0.7, z: 0.95, yaw: Math.PI }],
    update: (f) => {
      big.rotation.z -= f.dt * 1.5 * f.active;
      small.rotation.z -= f.dt * 2.4 * f.active;
      arm.position.set(0.22, 0.68, lerp(-0.5, -0.36, stroke(f.progress)));
    },
    work: (f, _k, out) => { out.reach = 0.38 + 0.05 * Math.sin(f.t * 1.3); out.lean = 0.1; },
  };
}

export function inspector(kit: Kit, o: StationOptions): StationModel {
  const b = new Builder(kit);
  const root = new Group();
  const vision = o.level === 'auto' || o.tech === 'vision_inspection';
  if (!vision) {
    // Light panel behind the bottles: the operator looks through them.
    for (const s of [1, -1]) b.box(0.06, 1.55, 0.06, C.steelDark, { x: s * 0.72, z: -0.6 }, { r: 0.015, seg: 1, mat: 'metal' });
    b.box(1.56, 0.86, 0.07, C.steel, { y: 0.7, z: -0.6 }, { r: 0.03, mat: 'metal' });
    b.box(1.42, 0.72, 0.02, '#fffbe9', { y: 0.77, z: -0.555 }, { r: 0.01, seg: 1, mat: 'glow' });
    b.box(1.62, 0.1, 0.3, C.olive, { y: 1.54, z: -0.5 }, { r: 0.04 });
    // Reject crate
    b.box(0.42, 0.26, 0.36, C.bad, { x: 0.92, z: 0.72 }, { r: 0.03 });
    b.box(0.34, 0.02, 0.28, C.ink, { x: 0.92, y: 0.25, z: 0.72 }, { r: 0.006, seg: 1 });
    root.add(b.build());
    return {
      root, top: 1.75, lamp: null,
      spots: [{ x: 0, z: 0.92, yaw: Math.PI }, { x: -0.68, z: 0.95, yaw: Math.PI }],
      work: (f, k, out) => {
        const s = stroke(f.progress);
        out.reach = 0.12 + 0.62 * s;
        out.lean = 0.25 + 0.45 * s;
        out.dyaw = Math.sin(f.t * 0.9 + k) * 0.12;
      },
    };
  }
  b.box(1.35, 0.42, 1.1, C.cream, {}, { r: 0.06 });
  for (const s of [1, -1]) b.box(1.05, 1.12, 0.13, C.cream, { y: 0.4, z: s * 0.55 }, { r: 0.055, seg: 3 });
  b.box(1.05, 0.34, 1.23, C.cream, { y: 1.42 }, { r: 0.11, seg: 3 });
  b.box(1.066, 0.07, 1.246, C.olive, { y: 1.46 }, { r: 0.032, seg: 2 });
  b.box(0.62, 0.42, 0.012, '#e6f0d8', { y: 0.82, z: 0.618 }, { r: 0.05, seg: 1, mat: 'glass' });
  // Cameras on top, ring light inside
  for (const x of [-0.26, 0.26]) {
    b.box(0.2, 0.2, 0.26, C.ink, { x, y: 1.75 }, { r: 0.035 });
    b.cyl(0.07, 0.07, 0.09, C.steelDark, { x, y: 1.95 }, { seg: 16, mat: 'metal' });
  }
  b.ring(0.3, 0.028, '#fffbe9', { y: 1.4, rx: Math.PI / 2 }, { seg: 30, mat: 'glow' });
  const lamp = lampPole(b, -0.42, 1.76, -0.42);
  panelStand(b, 0.98, 0.82, 0.2);
  root.add(b.build());
  const scan = new Group();
  const sb = new Builder(kit);
  sb.box(0.02, 0.62, 0.86, '#6ee7b7', {}, { r: 0.004, seg: 1, mat: 'glow' });
  const plane = sb.build({ shadow: false });
  scan.add(plane);
  root.add(scan);
  scan.visible = false;
  return {
    root, top: 2.1, lamp,
    spots: [{ x: 1.0, z: 1.25, yaw: Math.PI - 0.1 }],
    update: (f) => {
      const on = f.progress > 0.4 && f.progress < 0.95;
      scan.visible = on;
      scan.position.set(lerp(-0.36, 0.36, (Math.sin((f.progress - 0.4) * 17 - Math.PI / 2) + 1) / 2), BELT_Y + 0.02, 0);
      scan.scale.x = 0.7;
    },
    work: (f, _k, out) => { out.reach = 0.5 + 0.06 * Math.sin(f.t * 2.1); out.lean = 0.1; },
  };
}

export function weigher(kit: Kit, o: StationOptions): StationModel {
  const b = new Builder(kit);
  const root = new Group();
  const auto = o.level !== 'manual' || !!o.tech;
  if (!auto) {
    table(b, 1.1, 0.8, 0.55, 0, -0.78);
    b.box(0.46, 0.09, 0.4, C.steelDark, { x: -0.1, y: 0.8, z: -0.76 }, { r: 0.025 });
    b.box(0.42, 0.02, 0.36, C.steel, { x: -0.1, y: 0.89, z: -0.76 }, { r: 0.008, seg: 1, mat: 'metal' });
    b.box(0.22, 0.15, 0.05, C.ink, { x: 0.32, y: 0.84, z: -0.84, rx: -0.2 }, { r: 0.02 });
    b.box(0.17, 0.08, 0.008, C.screen, { x: 0.32, y: 0.875, z: -0.81, rx: -0.2 }, { r: 0.003, seg: 1, mat: 'glow' });
    root.add(b.build());
    return {
      root, top: 1.5, lamp: null, spots: [{ x: 0.05, z: 0.92, yaw: Math.PI }, { x: 0.6, z: 0.92, yaw: Math.PI }],
      work: (f, _k, out) => { out.reach = 0.25 + 0.6 * stroke(f.progress); out.lean = 0.3 * stroke(f.progress); },
    };
  }
  b.box(1.45, 0.42, 1.0, C.cream, {}, { r: 0.06 });
  b.box(1.46, 0.06, 1.01, C.olive, { y: 0.3 }, { r: 0.028 });
  b.box(0.1, 1.2, 0.16, C.steel, { x: -0.45, y: 0.38, z: -0.55 }, { r: 0.025, mat: 'metal' });
  b.box(0.62, 0.42, 0.11, C.ink, { x: -0.2, y: 1.32, z: -0.52, rx: -0.14 }, { r: 0.035 });
  b.box(0.52, 0.31, 0.012, C.screen, { x: -0.2, y: 1.37, z: -0.455, rx: -0.14 }, { r: 0.004, seg: 1, mat: 'glow' });
  for (let i = 0; i < 4; i++) b.box(0.07, 0.13 + (i % 2) * 0.05, 0.008, C.olive, { x: -0.36 + i * 0.105, y: 1.44, z: -0.45, rx: -0.14 }, { r: 0.003, seg: 1, mat: 'glow' });
  for (const s of [1, -1]) b.box(0.5, 0.035, 0.06, C.brass, { y: BELT_Y + 0.005, z: s * 0.44 }, { r: 0.012, seg: 1 });
  const lamp = lampPole(b, 0.45, 0.42, -0.42);
  b.box(0.42, 0.24, 0.34, C.bad, { x: 0.82, z: 0.72 }, { r: 0.03 });
  root.add(b.build());
  const pusher = new Group();
  const pb = new Builder(kit);
  pb.box(0.32, 0.13, 0.05, C.brass, { y: BELT_Y + 0.08 }, { r: 0.02 });
  pb.cyl(0.03, 0.03, 0.3, C.steel, { y: BELT_Y + 0.145, z: -0.3, rx: Math.PI / 2 }, { seg: 10, mat: 'metal' });
  pusher.add(pb.build());
  pusher.position.set(0.5, 0, -0.46);
  root.add(pusher);
  return {
    root, top: 1.95, lamp, spots: [{ x: 0.1, z: 1.05, yaw: Math.PI }],
    item: (f, out) => { out.y = BELT_Y + 0.02 * stroke(f.progress, 0.38, 0.46, 0.86, 0.95); },
    work: (_f, _k, out) => { out.reach = 0.4; out.lean = 0.08; },
  };
}

export function erector(kit: Kit, o: StationOptions): StationModel {
  const b = new Builder(kit);
  const root = new Group();
  const auto = o.level === 'auto' || o.tech === 'auto_case_erector' || o.tech === 'wraparound_packer';
  const semi = o.level === 'semi' || o.tech === 'semi_case_erector';
  const sheets = (x: number, z: number, n: number, tilt: number) => { for (let i = 0; i < n; i++) b.box(0.028, 0.62, 0.56, i % 2 ? C.kraft : '#d9b684', { x: x + i * 0.04, y: 0.62, z, rz: tilt }, { r: 0.004, seg: 1 }); };
  if (auto || semi) {
    cabinet(b, auto ? 1.35 : 0.95, auto ? 1.7 : 1.3, 0.72, { x: 0.1, z: -0.86 });
    b.box(0.7, 0.5, 0.012, '#e6f0d8', { x: 0.1, y: 0.75, z: -0.495 }, { r: 0.004, seg: 1, mat: 'glass' });
    b.box(0.95, 0.5, 0.62, C.steelDark, { x: -0.78, y: 0.06, z: -0.86 }, { r: 0.03 });
    sheets(-1.12, -0.86, auto ? 14 : 8, -0.1);
    panel(b, 0.95, 0.9, -0.46, 0.4);
  } else {
    table(b, 1.35, 0.78, 0.62, 0, -0.84);
    for (let i = 0; i < 9; i++) b.box(0.56, 0.018, 0.46, i % 2 ? C.kraft : '#d9b684', { x: -0.36 + (i % 3) * 0.012, y: 0.78 + i * 0.019, z: -0.84 }, { r: 0.004, seg: 1 });
  }
  const lamp = auto || semi ? lampPole(b, 0.55, auto ? 1.7 : 1.3, -0.86) : null;
  root.add(b.build());
  // The case that is being folded
  const blank = new Group();
  const cb = new Builder(kit);
  for (const s of [1, -1]) {
    cb.box(0.6, 0.34, 0.016, C.kraft, { z: s * 0.22 }, { r: 0.004, seg: 1 });
    cb.box(0.016, 0.34, 0.45, '#d9b684', { x: s * 0.3 }, { r: 0.004, seg: 1 });
  }
  cb.box(0.6, 0.012, 0.45, '#b98f58', {}, { r: 0.003, seg: 1 });
  blank.add(cb.build());
  blank.position.set(auto || semi ? 0.1 : 0.32, auto || semi ? 0.72 : 0.79, -0.84);
  root.add(blank);
  return {
    root, top: auto ? 1.95 : 1.6, lamp,
    spots: [{ x: 0.3, z: 0.92, yaw: Math.PI }, { x: -0.5, z: 0.92, yaw: Math.PI }],
    update: (f) => { const p = f.progress < 0 ? 1 : ramp(f.progress, 0.1, 0.7); blank.scale.set(1, Math.max(0.04, p), 1); },
    work: (f, _k, out) => { const s = stroke(f.progress, 0.1, 0.3, 0.7, 0.9); out.reach = 0.3 + 0.55 * s; out.lean = 0.35 * s; },
  };
}

export function depalletizer(kit: Kit, o: StationOptions): StationModel {
  const b = new Builder(kit);
  const root = new Group();
  const gantry = o.level !== 'manual' || !!o.tech;
  const px = -1.45;
  // Pallet stand
  b.box(1.5, 0.13, 1.2, C.steelDark, { x: px }, { r: 0.03 });
  for (const s of [1, -1]) b.box(1.5, 0.05, 0.06, C.brass, { x: px, y: 0.12, z: s * 0.62 }, { r: 0.015, seg: 1 });
  let lamp: [number, number, number] | null = null;
  const head = new Group();
  const bridge = new Group();
  const column = new Group();
  if (gantry) {
    for (const s of [1, -1]) {
      b.box(0.15, 2.1, 0.15, C.cream, { x: -0.55, z: s * 0.86 }, { r: 0.04 });
      b.box(0.24, 0.08, 0.24, C.inkSoft, { x: -0.55, z: s * 0.86 }, { r: 0.02, seg: 1 });
      b.box(1.75, 0.13, 0.13, C.olive, { x: -1.25, y: 2.0, z: s * 0.86 }, { r: 0.035 });
      b.box(0.12, 2.0, 0.12, C.cream, { x: -2.05, z: s * 0.86 }, { r: 0.035 });
    }
    b.box(0.16, 0.14, 1.86, C.cream, { x: -0.55, y: 2.02 }, { r: 0.04 });
    lamp = lampPole(b, -0.55, 2.14, 0.6);
    panelStand(b, 0.15, 0.95, 0.1);
    const h = new Builder(kit);
    h.box(0.6, 0.07, 0.48, C.inkSoft, {}, { r: 0.025 });
    h.box(0.34, 0.05, 0.28, C.olive, { y: 0.06 }, { r: 0.02 });
    head.add(h.build());
    const br = new Builder(kit);
    br.box(0.22, 0.12, 1.82, C.steel, {}, { r: 0.03, mat: 'metal' });
    br.box(0.3, 0.17, 0.3, C.olive, { y: -0.02 }, { r: 0.04 });
    bridge.add(br.build());
    bridge.position.set(px, 2.1, 0);
    // Telescopic column between bridge and gripper
    const co = new Builder(kit);
    co.box(0.09, 1, 0.09, C.steelDark, {}, { r: 0.02, mat: 'metal' });
    column.add(co.build());
    root.add(head, bridge, column);
  }
  root.add(b.build());
  const cell: [number, number][] = [[-0.31, -0.24], [-0.31, 0.24], [0.31, -0.24], [0.31, 0.24]];
  const layers = 3;
  const total = layers * cell.length;
  let taken = 0;
  let last = -1;
  const at = { x: px, y: 1.5, z: 0 };
  /** Underside of the block being moved. */
  const carry = (p: number, out: { x: number; y: number; z: number }) => {
    const c = cell[taken % cell.length];
    const layer = layers - 1 - Math.floor(taken / cell.length);
    const u = ramp(p, 0.2, 0.68);
    out.x = lerp(px + c[0], 0, u);
    out.z = lerp(c[1], 0, u);
    out.y = lerp(0.3 + layer * 0.42, BELT_Y, u) + Math.sin(u * Math.PI) * 0.36;
  };
  const goal = { x: 0, y: 0, z: 0 };
  return {
    root, top: gantry ? 2.4 : 1.7, lamp,
    spots: gantry ? [{ x: 0.2, z: 1.3, yaw: Math.PI }] : [{ x: -0.35, z: 1.0, yaw: Math.PI + 0.7 }, { x: -0.35, z: -1.0, yaw: -0.7 }],
    update: (f) => {
      if (f.progress >= 0 && f.progress < last) taken = (taken + 1) % total;
      last = f.progress;
      if (!gantry) return;
      const p = f.progress;
      carry(Math.max(0, p), goal);
      // Lowers onto the block, lets go over the belt, swings back above the pallet.
      const free = p < 0 ? 1 : 1 - (ramp(p, 0.08, 0.18) - ramp(p, 0.7, 0.8));
      const back = p < 0 ? 1 : ramp(p, 0.78, 1);
      goal.x = lerp(goal.x, px, back);
      goal.z = lerp(goal.z, 0, back);
      goal.y = lerp(goal.y, 1.35, back) + free * 0.16;
      const s = p > 0.18 && p < 0.72 ? 40 : 12;
      at.x = damp(at.x, goal.x, s, f.dt);
      at.y = damp(at.y, goal.y + 0.4, s, f.dt);
      at.z = damp(at.z, goal.z, s, f.dt);
      head.position.set(at.x, at.y, at.z);
      bridge.position.x = at.x;
      column.position.set(at.x, at.y + 0.08, at.z);
      column.scale.y = Math.max(0.05, 2.1 - at.y - 0.08);
    },
    item: (f, out) => {
      carry(f.progress, out);
      out.full = 0;
    },
    extras: (f, draw) => {
      draw.pallet(px, 0.13, 0, 0);
      const gone = taken + (f.progress >= 0 ? 1 : 0);
      for (let k = gone; k < total; k++) {
        const c = cell[k % cell.length];
        draw.unit(px + c[0], 0.3 + (layers - 1 - Math.floor(k / cell.length)) * 0.42, c[1], 0);
      }
    },
    work: (f, k, out) => { const s = gantry ? 0 : stroke(f.progress, 0.05, 0.2, 0.6, 0.8); out.reach = gantry ? 0.45 : 0.25 + 0.65 * s; out.lean = gantry ? 0.08 : 0.3 * s; out.dyaw = gantry ? 0 : (k ? 0.5 : -0.5) * s; },
  };
}

/** Workbench: manual_other, and the safe default for anything unknown. */
export function bench(kit: Kit, o: StationOptions): StationModel {
  const b = new Builder(kit);
  const root = new Group();
  let lamp: [number, number, number] | null = null;
  if (o.level === 'manual' && !o.tech) {
    table(b, 1.4, 0.82, 0.6, 0, -0.82);
    b.box(0.3, 0.2, 0.24, C.olive, { x: -0.42, y: 0.82, z: -0.85 }, { r: 0.03 });
    b.box(0.26, 0.09, 0.2, C.kraft, { x: 0.05, y: 0.82, z: -0.8 }, { r: 0.012, seg: 1 });
    b.cyl(0.05, 0.05, 0.16, C.brass, { x: 0.42, y: 0.82, z: -0.86 }, { seg: 14 });
  } else {
    cabinet(b, 1.55, 1.55, 0.7, { z: -0.86 });
    b.box(0.85, 0.5, 0.012, '#e6f0d8', { x: -0.15, y: 0.7, z: -0.505 }, { r: 0.004, seg: 1, mat: 'glass' });
    b.box(1.3, 0.42, 0.9, C.cream, {}, { r: 0.05 });
    lamp = lampPole(b, 0.6, 1.55, -0.86);
    panel(b, 0.95, 0.9, -0.44, 0.4);
  }
  root.add(b.build());
  return {
    root, top: 1.6, lamp,
    spots: [{ x: 0, z: 0.92, yaw: Math.PI }, { x: 0.65, z: 0.92, yaw: Math.PI }, { x: -0.65, z: 0.92, yaw: Math.PI }],
    work: (f, _k, out) => { const s = stroke(f.progress); out.reach = 0.25 + 0.55 * s; out.lean = 0.3 * s; },
  };
}
