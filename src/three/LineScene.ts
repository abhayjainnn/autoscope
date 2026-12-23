import {
  BackSide, Box3, BoxGeometry, Color, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group, HemisphereLight, InstancedMesh, MathUtils, Matrix4,
  Mesh, MeshBasicMaterial, MeshDepthMaterial, NeutralToneMapping, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion,
  RGBADepthPacking, Raycaster, RingGeometry, Scene, Shape, ShapeGeometry, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
  type BufferGeometry, type Material, type MeshStandardMaterial, type Texture,
} from 'three';
import {
  clearLane, createFlow, fillLane, progressAt, serviceSeconds, settleFades, stepFlow, warmUp, type FlowState,
} from '../components/line/flowSim';
import { oliveTree, palletStack } from './decor';
import { BELT_W, BELT_Y, Builder, C, Kit, LOW_Y, canvasTexture, clamp01, damp, easeOutBack, lerp, ramp, sweep, tinted } from './kit';
import { buildLayout, type LineLayout, type PlacedStation, type StationSlot } from './path';
import { PeopleLayer } from './people';
import { ProductLayer } from './products';
import type { SceneData, SceneHandle, SceneMode, SceneOptions, SceneState, SceneStation } from './sceneTypes';
import { FOOTPRINT, buildStation, techShows, type ItemPose, type StationFrame, type StationModel, type UnitForm, type WorkPose } from './stations';
import { PALLET_X } from './stations/endOfLine';

// ---------------------------------------------------------------- pacing
/** Cases per second on screen at the target rate. */
const ARRIVALS = 0.6;
const TRAVEL = 1.7;
const CASES_PER_PALLET = 12;
const CASE_GAP = 0.69;
const PALLET_GAP = 1.55;
/** Belt between two stations, and the extra belt that makes a queue visible. */
const LANE = 0.62;
const QUEUE_ROOM = 3.1;
const QUEUE_SHOWN = 8;
const SLAT_GAP = 0.3;
const SWAP_SECONDS = 1.15;
const SWAP_STAGGER = 0.42;
/** Give up waiting for the graphics driver after this long and draw anyway. */
const COMPILE_LIMIT_MS = 8000;

export const VIEWS = {
  hero: { az: 42, el: 33, fov: 24 },
  analysis: { az: 14, el: 37, fov: 24 },
};

const WHITE = new Color('#ffffff');
const STEEL = new Color(C.steel);
const ZONE = new Color(C.zone);
const TONE = { good: new Color(C.good), warn: new Color(C.warn), bad: new Color(C.bad) };
const toneOf = (u: number) => (u >= 1 ? TONE.bad : u >= 0.85 ? TONE.warn : TONE.good);

interface Entry {
  now: SceneStation;
  later: SceneStation;
  at: PlacedStation;
  group: Group;
  today: StationModel;
  /** Model with the new technology, when it looks different. */
  after: StationModel | null;
  /** 0 = today, 1 = after automation. */
  mix: number;
  goal: number;
  delay: number;
  retuned: boolean;
  frame: StationFrame;
  edge: MeshBasicMaterial;
  floor: MeshStandardMaterial;
  lamp: { mesh: Mesh; mat: MeshBasicMaterial };
  tone: Color;
  heat: number;
  box: Box3;
  hover: number;
}

/** Appearance of units on their way to (or at) each station. */
interface Stage {
  form: UnitForm;
  full: boolean;
  lid: boolean;
  label: boolean;
  film: boolean;
}

const _m = new Matrix4();
const _q = new Quaternion();
const _up = new Vector3(0, 1, 0);
const _v = new Vector3();
const _s = new Vector3();
const _look = new Vector3();
const _pose: ItemPose = { x: 0, y: 0, z: 0, yaw: 0, scale: 1, visible: true, form: null, full: null, film: null };
const _work: WorkPose = { reach: 0, lean: 0, dx: 0, dz: 0, dyaw: 0, bob: 0 };

/** Lets the browser paint and react between two pieces of work. */
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

const roundedRect = (w: number, d: number, r: number) => {
  const s = new Shape();
  const x = -w / 2, y = -d / 2, k = Math.min(r, w / 2, d / 2);
  s.moveTo(x + k, y).lineTo(x + w - k, y).quadraticCurveTo(x + w, y, x + w, y + k).lineTo(x + w, y + d - k).quadraticCurveTo(x + w, y + d, x + w - k, y + d)
    .lineTo(x + k, y + d).quadraticCurveTo(x, y + d, x, y + d - k).lineTo(x, y + k).quadraticCurveTo(x, y, x + k, y);
  return s;
};

/** Soft studio light for reflections, built from a few glowing panels. */
function studioLight(renderer: WebGLRenderer): Texture {
  const s = new Scene();
  const bin: { dispose(): void }[] = [];
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, power: number) => {
    const g = new BoxGeometry(w, h, d);
    const m = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: BackSide });
    const mesh = new Mesh(g, m);
    mesh.position.set(x, y, z);
    s.add(mesh);
    bin.push(g, m);
  };
  add(24, 16, 24, 0, 6, 0, '#d6d3c8', 0.62);
  add(23, 0.1, 23, 0, -1.8, 0, '#a19b88', 0.5);
  add(11, 0.1, 8, -1, 12.5, 1, '#fffcf4', 5.5);
  add(0.1, 6, 9, -11, 5, 2, '#fff7e8', 3.2);
  add(0.1, 4, 5, 11, 5, -3, '#eef3e0', 1.8);
  add(8, 3.5, 0.1, 3, 5, 11, '#fffaf0', 1.6);
  const pm = new PMREMGenerator(renderer);
  const t = pm.fromScene(s, 0.035).texture;
  pm.dispose();
  for (const x of bin) x.dispose();
  return t;
}

export class LineScene implements SceneHandle {
  readonly canvas: HTMLCanvasElement;
  /** Resolves when the model is built and its shaders are compiled. */
  readonly prepared: Promise<void>;
  private opts: SceneOptions;
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera: PerspectiveCamera;
  private sun = new DirectionalLight('#fff7ea', 2.15);
  private env: Texture | null = null;
  private data: SceneData;
  private mode: SceneMode;

  // While the first model is being built, changes are noted here and applied afterwards.
  private making = true;
  private nextData: SceneData | null = null;
  private nextMode: SceneMode | null = null;
  private held: boolean;

  // Rebuilt whenever the line changes
  private kit: Kit | null = null;
  private content!: Group;
  private layout!: LineLayout;
  private entries: Entry[] = [];
  private flowIndex: number[] = [];
  private flow!: FlowState;
  private stages: Stage[] = [];
  private products!: ProductLayer;
  private people!: PeopleLayer;
  private slats: { mesh: InstancedMesh; from: number; len: number; shift: number } | null = null;
  private pulses: { mesh: Mesh; mat: MeshBasicMaterial; t: number }[] = [];
  private fitPoints: Vector3[] = [];

  // Camera
  private target = new Vector3();
  private dist = 30;
  private userAz = 0;
  private userEl = 0;
  private wantAz = 0;
  private wantEl = 0;
  private lookX = 0;
  private lookY = 0;
  private pointerX = 0;
  private pointerY = 0;
  private entrance: number;
  /** 0 = whole line, 1 = close to the chosen machine. */
  private focus = 0;
  private focusAt = new Vector3();
  private focusGoal = new Vector3();

  // Loop
  private raf = 0;
  private last = 0;
  private clock = 0;
  private running = true;
  private onScreen = true;
  private dirty = true;
  private started = false;
  private disposed = false;
  private settle = 0;
  private w = 0;
  private h = 0;
  private quality: number;
  private watch = { skip: 1.5, n: 0, sum: 0 };
  private lastProduced = -1;
  private hovered: string | null = null;
  private selected: string | null = null;
  private labels = new Map<string, HTMLElement>();
  private cleanups: (() => void)[] = [];

  constructor(private host: HTMLElement, opts: SceneOptions) {
    this.opts = { ...opts };
    this.data = opts.data;
    this.mode = opts.data.after ? opts.mode : 'today';
    this.held = !!opts.hold;
    this.quality = opts.lowPower ? 1 : 2;
    this.entrance = opts.animate ? 0 : 1;

    this.canvas = document.createElement('canvas');
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block', touchAction: 'pan-y', outline: 'none' });
    this.canvas.setAttribute('aria-hidden', 'true');
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.debug.checkShaderErrors = false; // asking for errors makes the browser wait for every shader
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    host.appendChild(this.canvas);

    this.camera = new PerspectiveCamera(VIEWS[opts.view].fov, 1, 1, 200);
    this.scene.environmentIntensity = 0.55;
    this.scene.add(new HemisphereLight('#fbfaf4', '#a9a48e', 0.5), this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3.5;

    this.measure();
    this.listen();
    this.prepared = this.prepare();
    this.prepared.catch((e) => {
      console.warn('3D line could not be built', e);
      if (!this.disposed) this.opts.onFail?.('error');
    });
  }

  /** Builds the first model in small steps and lets the graphics driver compile in the background, so the page never freezes. */
  private async prepare() {
    await breathe();
    if (this.disposed) return;
    this.env = studioLight(this.renderer);
    this.scene.environment = this.env;
    await breathe();
    if (this.disposed) return;
    for (const _step of this.assemble()) {
      await breathe();
      if (this.disposed) return;
    }
    this.applyQuality();
    this.update(0);
    await breathe();
    if (this.disposed) return;
    await this.compile();
    if (this.disposed) return;

    // Catch up with whatever changed in the meantime.
    this.making = false;
    if (this.nextData) this.setData(this.nextData);
    if (this.nextMode) this.setMode(this.nextMode);
    this.renderer.setPixelRatio(this.sharpness());
    this.renderer.setSize(this.w, this.h, false);
    if (this.pickLayout().rows !== this.layout.rows) this.build();
    else this.refit();
    // One unseen picture uploads all shapes, so the first visible one is instant.
    this.aim(0);
    this.camera.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
    this.wake();
  }

  /** Starts compiling every shader and waits without blocking until the driver is done. */
  private async compile() {
    const r = this.renderer;
    r.compile(this.scene, this.camera);
    // Shadows use a shader of their own that compile() does not know about.
    const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: BackSide });
    const box = tinted(new BoxGeometry(1, 1, 1), '#ffffff');
    const one = new InstancedMesh(box, depth, 1);
    const probe = new Scene();
    probe.add(new Mesh(box, depth), one);
    const target = new WebGLRenderTarget(1, 1);
    r.setRenderTarget(target);
    r.compile(probe, this.camera, this.scene);
    r.setRenderTarget(null);
    this.cleanups.push(() => depth.dispose()); // keeps that shader alive for as long as the scene needs it
    const t0 = performance.now();
    const ready = () => (r.info.programs ?? []).every((p) => (p as unknown as { isReady?: () => boolean }).isReady?.() ?? true);
    while (!this.disposed && !ready() && performance.now() - t0 < COMPILE_LIMIT_MS) await new Promise((next) => setTimeout(next, 30));
    one.dispose();
    box.dispose();
    target.dispose();
  }

  // ================================================================ public
  /** Shows the scene that was prepared with `hold`. */
  begin() {
    this.held = false;
    this.wake();
  }

  setMode(mode: SceneMode) {
    if (this.making) { this.nextMode = mode; return; }
    if (mode === this.mode || (mode === 'after' && !this.data.after)) return;
    this.mode = mode;
    const goal = mode === 'after' ? 1 : 0;
    const n = this.data.order.length;
    const rank = new Map(this.data.order.map((id, i) => [id, i]));
    for (const e of this.entries) {
      const i = rank.get(e.now.id) ?? 0;
      e.goal = goal;
      e.delay = (goal ? i : Math.max(0, n - 1 - i)) * SWAP_STAGGER * (n > 4 ? 0.6 : 1);
      if (!this.opts.animate) { e.delay = 0; e.mix = goal; this.retune(e); }
    }
    this.wake();
  }

  setRunning(running: boolean) {
    this.running = running;
    // Visitors who prefer reduced motion start with a still model; pressing play is a clear request to see it move.
    if (running && this.opts.view === 'analysis') this.opts.animate = true;
    this.wake();
  }

  setData(data: SceneData) {
    if (this.making) { this.nextData = data; return; }
    this.data = data;
    if (!data.after) this.mode = 'today';
    this.build();
    this.wake();
  }

  setSelected(id: string | null) {
    this.selected = id;
    this.wake();
  }

  /** Starts in the final position instead of gliding in. */
  skipEntrance() {
    this.entrance = 1;
  }

  bindLabel(id: string, el: HTMLElement | null) {
    if (el) this.labels.set(id, el);
    else this.labels.delete(id);
    this.wake();
  }

  /** Moves scene time forward at once (used for still pictures and tests). */
  advance(seconds: number) {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 60) this.update(1 / 60);
    this.draw();
  }

  stats() {
    const { render, memory, programs } = this.renderer.info;
    return { calls: render.calls, triangles: render.triangles, programs: programs?.length ?? 0, geometries: memory.geometries, textures: memory.textures, rows: this.layout.rows, quality: this.quality };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    for (const f of this.cleanups) f();
    this.clear();
    this.env?.dispose();
    this.sun.shadow.map?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // free the graphics context now, browsers only allow a few
    this.canvas.remove();
    this.labels.clear();
  }

  // ================================================================ building
  private clear() {
    if (!this.kit) return;
    this.scene.remove(this.content);
    this.kit.dispose();
    this.kit = null;
    this.entries = [];
    this.pulses = [];
    this.slats = null;
  }

  private slots(state: SceneState): StationSlot[] {
    return state.stations.map((s) => {
      const f = FOOTPRINT[s.type];
      return { flow: s.inFlow, before: f.before + LANE, after: f.after, queue: s.inFlow && s.utilization >= 1 ? QUEUE_ROOM : 0 };
    });
  }

  /** Tries different row lengths and keeps the one that shows the line largest in the space available. */
  private pickLayout(): LineLayout {
    const slots = this.slots(this.data.today);
    const flow = slots.filter((s) => s.flow);
    const total = flow.reduce((a, s) => a + s.before + s.after + s.queue, 0) + 2;
    const shortest = Math.max(4, ...flow.map((s) => s.before + s.after));
    let best: LineLayout | null = null;
    let bestDist = Infinity;
    for (let len = Math.min(shortest + 1, total); len <= total + 0.8; len += 0.75) {
      const l = buildLayout(slots, len);
      const d = this.fit(this.cornersOf(l)).dist * (1 + 0.015 * l.rows);
      if (d < bestDist - 0.05) { bestDist = d; best = l; }
    }
    return best ?? buildLayout(slots, total);
  }

  private plate(l: LineLayout) {
    return { x0: l.minX - 1, x1: l.maxX + 1, z0: l.minZ - 1.7, z1: l.maxZ + 1.85 };
  }

  private cornersOf(l: LineLayout): Vector3[] {
    const p = this.plate(l);
    const pts: Vector3[] = [];
    for (const x of [p.x0, p.x1]) for (const z of [p.z0, p.z1]) pts.push(new Vector3(x, -0.25, z));
    this.data.today.stations.forEach((s, i) => {
      const at = l.placed[i], h = FOOTPRINT[s.type].tall;
      pts.push(new Vector3(at.x - 0.5, h, at.z - 0.4), new Vector3(at.x + 0.5, h, at.z - 0.4));
    });
    return pts;
  }

  private build() {
    for (const _step of this.assemble());
  }

  /** Creates the model piece by piece; every yield is a chance to let the page breathe. */
  private *assemble(): Generator<void> {
    this.clear();
    const kit = (this.kit = new Kit());
    const root = (this.content = new Group());
    this.scene.add(root);
    const l = (this.layout = this.pickLayout());
    this.fitPoints = this.cornersOf(l);
    this.buildFloor(l, kit);
    yield;
    this.products = new ProductLayer(kit, this.data.sector);
    yield;
    this.people = new PeopleLayer(kit);
    root.add(this.products.group, this.people.group);
    yield;

    const later = this.data.after?.stations;
    const goal = this.mode === 'after' ? 1 : 0;
    const lens = kit.own(tinted(new CylinderGeometry(0.052, 0.052, 0.13, 14), '#ffffff'));
    lens.translate(0, 0.065, 0);
    const stations = this.data.today.stations;
    const flowLast = stations.map((s) => s.inFlow).lastIndexOf(true);
    const pal = stations.findIndex((s) => s.inFlow && s.type === 'palletizing');
    for (let i = 0; i < stations.length; i++) {
      const now = stations[i];
      const next = later?.find((s) => s.id === now.id) ?? now;
      const at = l.placed[i];
      const group = new Group();
      group.position.set(at.x, 0, at.z);
      group.scale.x = at.dir;
      root.add(group);
      // A forklift only makes sense where the line ends; further up, transport is handled at a workplace.
      const type = now.type === 'internal_transport' && i !== flowLast ? 'manual_other' : now.type;
      const loadY = pal >= 0 && i > pal ? LOW_Y : BELT_Y;
      const today = buildStation(kit, { type, level: now.level, tech: null, loadY });
      group.add(today.root);
      yield;
      const after = techShows(next.tech, type) ? buildStation(kit, { type, level: now.level, tech: next.tech, loadY }) : null;
      if (after) {
        after.root.visible = goal === 1;
        group.add(after.root);
        yield;
      }

      const foot = FOOTPRINT[now.type];
      const w = foot.before + foot.after - 0.12, cx = (foot.after - foot.before) / 2;
      const edge = kit.flat(C.good);
      const floor = kit.matt(C.zone, 0.85);
      const flat = (gw: number, gd: number, r: number, y: number, m: Material) => {
        const mesh = new Mesh(kit.own(tinted(new ShapeGeometry(roundedRect(gw, gd, r), 6), '#ffffff')), m);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(at.x + at.dir * cx, y, at.z);
        mesh.receiveShadow = true;
        root.add(mesh);
      };
      flat(w + 0.09, foot.depth + 0.09, 0.3, 0.006, edge);
      flat(w - 0.03, foot.depth - 0.03, 0.25, 0.012, floor);
      const lampMat = kit.flat('#ffffff');
      const lamp = new Mesh(lens, lampMat);
      lamp.visible = false;
      root.add(lamp);
      const box = new Box3(new Vector3(at.x - w / 2 + at.dir * cx, 0, at.z - foot.depth / 2), new Vector3(at.x + w / 2 + at.dir * cx, Math.max(1.6, today.top), at.z + foot.depth / 2));
      this.entries.push({
        now, later: next, at, group, today, after, mix: goal, goal, delay: 0, retuned: goal === 1,
        frame: { t: 0, dt: 0, progress: -1, active: now.inFlow ? 1 : 0.6, acc: 0, batch: 1 },
        edge, floor, lamp: { mesh: lamp, mat: lampMat }, tone: toneOf((goal ? next : now).utilization).clone(), heat: 0, box, hover: 0,
      });
    }

    this.buildFlow(l);
    this.buildBelts(l, kit);
    yield;
    this.buildDecor(l, kit);
    for (let i = 0; i < 4; i++) {
      const mat = kit.flat(C.good, 0);
      mat.depthWrite = false;
      const mesh = new Mesh(kit.own(tinted(new RingGeometry(0.86, 1, 48), '#ffffff')), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.03;
      mesh.visible = false;
      root.add(mesh);
      this.pulses.push({ mesh, mat, t: 1 });
    }
    this.placeSun(l);
    this.refit();
    this.dirty = true;
  }

  private buildFloor(l: LineLayout, kit: Kit) {
    const p = this.plate(l);
    const w = p.x1 - p.x0, d = p.z1 - p.z0, cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2;
    const g = new ExtrudeGeometry(roundedRect(w - 0.12, d - 0.12, 0.85), { depth: 0.2, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.06, bevelSegments: 3, curveSegments: 12 });
    g.rotateX(-Math.PI / 2);
    const slab = new Mesh(kit.own(tinted(g, '#ffffff')), kit.matt(C.plate, 0.82));
    slab.position.set(cx, -0.25, cz);
    slab.receiveShadow = true;

    // Painted walkway along the front edge
    const n = Math.floor((w - 2.4) / 0.95);
    const dashes: Shape[] = [];
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 0.95;
      dashes.push(new Shape([new Vector2(x - 0.29, -0.045), new Vector2(x + 0.29, -0.045), new Vector2(x + 0.29, 0.045), new Vector2(x - 0.29, 0.045)]));
    }
    const lines = new Mesh(kit.own(tinted(new ShapeGeometry(dashes), '#ffffff')), kit.matt(C.sand, 0.8));
    lines.rotation.x = -Math.PI / 2;
    lines.position.set(cx, 0.01, p.z1 - 0.19);
    lines.receiveShadow = true;

    // Soft shadow under the whole model, so it appears to float on the page
    const blob = kit.own(canvasTexture(256, 256, (c) => {
      const grad = c.createRadialGradient(128, 128, 30, 128, 128, 128);
      grad.addColorStop(0, 'rgba(53,48,32,0.50)');
      grad.addColorStop(0.55, 'rgba(53,48,32,0.20)');
      grad.addColorStop(1, 'rgba(53,48,32,0)');
      c.fillStyle = grad;
      c.fillRect(0, 0, 256, 256);
    }));
    const shade = new Mesh(kit.own(new PlaneGeometry(w * 1.24, d * 1.36)), kit.own(new MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, toneMapped: false })));
    shade.rotation.x = -Math.PI / 2;
    shade.position.set(cx - w * 0.01, -0.6, cz + d * 0.03);
    shade.renderOrder = -1;
    this.content.add(slab, lines, shade);
  }

  private service(state: SceneState, s: SceneStation) {
    return serviceSeconds(s.effRate, state.targetRate, ARRIVALS, s.inFlow);
  }

  private buildFlow(l: LineLayout) {
    const st = this.data.today.stations;
    const idx = (this.flowIndex = st.map((s, i) => (s.inFlow ? i : -1)).filter((i) => i >= 0));
    const state = this.mode === 'after' && this.data.after ? this.data.after : this.data.today;
    const byId = new Map(state.stations.map((s) => [s.id, s]));
    const types = idx.map((i) => st[i].type);
    const pal = types.indexOf('palletizing');
    const pack = types.indexOf('case_packing');
    const wrap = types.indexOf('stretch_wrapping');
    const fill = types.indexOf('filling');
    const cap = types.indexOf('capping');
    const lab = types.indexOf('labelling');
    const lidFrom = cap >= 0 ? cap : fill;
    this.stages = idx.map((_, k) => ({
      form: pal >= 0 && k > pal ? 'pallet' : (pack >= 0 && k > pack) || (pack < 0 && k === pal) ? 'case' : 'unit',
      full: k > fill,
      lid: k > lidFrom,
      label: lab < 0 || (pack >= 0 && lab > pack) || k > lab,
      film: wrap >= 0 && k > wrap,
    }));
    const head: number[] = [], center: number[] = [], places: number[] = [], spacing: number[] = [], batch: number[] = [], loadPos: number[] = [], service: number[] = [];
    idx.forEach((i, k) => {
      const f = FOOTPRINT[st[i].type];
      const s = l.placed[i].s;
      const pallets = this.stages[k].form === 'pallet';
      const gap = pallets ? PALLET_GAP : CASE_GAP;
      const h = s - f.before - (pallets ? 0.5 : 0.12);
      const prev = k > 0 ? l.placed[idx[k - 1]].s + FOOTPRINT[st[idx[k - 1]].type].after - 0.1 : 0;
      head.push(h);
      center.push(s);
      spacing.push(gap);
      places.push(Math.max(1, Math.min(10, Math.floor((h - prev) / gap) + 1)));
      batch.push(k === pal ? CASES_PER_PALLET : 1);
      loadPos.push(k === pal ? s + PALLET_X : s);
      service.push(this.service(state, byId.get(st[i].id) ?? st[i]));
    });
    this.flow = createFlow({
      geometry: { start: Math.min(0, head[0] ?? 0), end: l.path.length - 0.35, head, center, cap: places, spacing, rows: 1, speed: TRAVEL },
      service, batch, loadPos, lastConsumes: types[types.length - 1] === 'internal_transport', arrivalsPerSec: ARRIVALS,
    });
    if (pal >= 0) this.flow.acc[pal] = 5;
    if (!idx.length) return;
    // Start with a line that is already running, including the queue in front of every station that cannot keep up.
    const jam = () => idx.forEach((i, k) => { if ((byId.get(st[i].id)?.utilization ?? 0) >= 1) fillLane(this.flow, k, QUEUE_SHOWN); });
    jam();
    warmUp(this.flow, 34);
    jam();
    warmUp(this.flow, 1.5);
  }

  private buildBelts(l: LineLayout, kit: Kit) {
    const st = this.data.today.stations;
    const idx = this.flowIndex;
    if (!idx.length) return;
    const first = l.placed[idx[0]], firstType = st[idx[0]].type;
    const lastIdx = idx[idx.length - 1];
    const palK = idx.findIndex((i) => st[i].type === 'palletizing');
    const s0 = firstType === 'depalletizing' ? first.s - 0.62 : 0;
    const endS = st[lastIdx].type === 'internal_transport' ? l.placed[lastIdx].s + 0.72 : l.path.length - 0.2;
    const s1 = palK >= 0 ? l.placed[idx[palK]].s + 0.42 : endS;

    const b = new Builder(kit);
    const half = BELT_W / 2;
    const solid = (g: BufferGeometry, color: string) => b.add(g, color);
    solid(sweep(l.path, s0, s1, [[-half, BELT_Y - 0.12], [half, BELT_Y - 0.12], [half, BELT_Y - 0.006], [-half, BELT_Y - 0.006]], C.belt), C.belt);
    for (const s of [1, -1]) {
      const [lo, hi] = [s * half, s * (half + 0.05)].sort((x, y) => x - y);
      solid(sweep(l.path, s0, s1, [[lo, BELT_Y - 0.16], [hi, BELT_Y - 0.16], [hi, BELT_Y + 0.02], [lo, BELT_Y + 0.02]], C.creamDark), C.creamDark);
    }
    const legs = (from: number, to: number, y: number, reach: number) => {
      const n = Math.max(1, Math.round((to - from) / 1.5));
      for (let i = 0; i <= n; i++) {
        const p = l.path.at(lerp(from + 0.12, to - 0.12, i / n));
        for (const side of [1, -1]) b.box(0.055, y, 0.055, C.steelDark, { x: p.x - p.tz * side * reach, z: p.z + p.tx * side * reach }, { r: 0.012, seg: 1, mat: 'metal' });
      }
    };
    legs(s0, s1, BELT_Y - 0.14, half - 0.03);

    // Low roller conveyor for full pallets
    if (palK >= 0 && endS > s1) {
      const from = l.placed[idx[palK]].s + PALLET_X - 0.78;
      for (const s of [1, -1]) {
        const o = [s * 0.6, s * 0.66].sort((x, y) => x - y);
        solid(sweep(l.path, from, endS, [[o[0], LOW_Y - 0.13], [o[1], LOW_Y - 0.13], [o[1], LOW_Y - 0.01], [o[0], LOW_Y - 0.01]], C.creamDark), C.creamDark);
      }
      for (let s = from + 0.08; s < endS; s += 0.17) {
        const p = l.path.at(s);
        const g = new CylinderGeometry(0.042, 0.042, 1.18, 10);
        g.rotateX(Math.PI / 2);
        b.add(g, C.steel, { x: p.x, y: LOW_Y - 0.05, z: p.z, ry: Math.atan2(-p.tz, p.tx) }, 'metal');
      }
      legs(from, endS, LOW_Y - 0.12, 0.62);
    }
    this.content.add(b.build());

    // Moving slats on the belt
    const len = s1 - s0;
    const slat = new Builder(kit);
    slat.box(0.045, 0.007, BELT_W - 0.04, '#5c5647', { y: BELT_Y - 0.007 }, { r: 0.003, seg: 1 });
    const mesh = kit.copies(slat.geometry(), kit.mats.paint, Math.max(1, Math.floor(len / SLAT_GAP)));
    mesh.castShadow = false;
    this.content.add(mesh);
    this.slats = { mesh, from: s0, len, shift: 0 };
  }

  /** Fills free corners, never near a machine or the belt. */
  private buildDecor(l: LineLayout, kit: Kit) {
    const p = this.plate(l);
    const steps = Math.ceil(l.path.length / 0.5);
    const route = this.flowIndex.length ? Array.from({ length: steps + 1 }, (_, i) => l.path.at((l.path.length * i) / steps)) : [];
    const free = (x: number, z: number, r: number) =>
      this.entries.every((e) => x + r < e.box.min.x || x - r > e.box.max.x || z + r < e.box.min.z || z - r > e.box.max.z) &&
      route.every((q) => Math.hypot(q.x - x, q.z - z) > r + 0.75);
    const spots: [number, number][] = [
      [p.x0 + 0.8, (p.z0 + p.z1) / 2], [p.x0 + 0.8, p.z1 - 1.3], [p.x1 - 0.75, p.z0 + 0.75], [p.x1 - 0.75, p.z1 - 0.8], [p.x0 + 0.75, p.z0 + 0.75], [(p.x0 + p.x1) / 2, p.z1 - 1.3],
    ];
    const things = [() => oliveTree(kit), () => palletStack(kit, 5), () => oliveTree(kit)];
    const taken: [number, number][] = [];
    for (const [x, z] of spots) {
      if (!things.length) break;
      const r = things.length === 2 ? 0.85 : 0.4;
      if (!free(x, z, r) || taken.some(([a, b]) => Math.hypot(a - x, b - z) < 1.7)) continue;
      const g = things.shift()!();
      g.position.set(x, 0, z);
      this.content.add(g);
      taken.push([x, z]);
    }
  }

  private placeSun(l: LineLayout) {
    const p = this.plate(l);
    const cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2;
    const r = Math.hypot(p.x1 - p.x0, p.z1 - p.z0) / 2 + 0.6;
    this.sun.target.position.set(cx, 0, cz);
    this.sun.position.set(cx - r * 0.75, r * 1.55, cz + r * 0.72);
    const c = this.sun.shadow.camera;
    c.left = -r; c.right = r; c.top = r; c.bottom = -r;
    c.near = r * 0.4; c.far = r * 3.4;
    c.updateProjectionMatrix();
  }

  // ================================================================ camera
  private basis(az: number, el: number) {
    const a = MathUtils.degToRad(az), e = MathUtils.degToRad(el);
    const back = new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
    const right = new Vector3(Math.cos(a), 0, -Math.sin(a));
    const up = new Vector3().crossVectors(back, right);
    return { back, right, up };
  }

  /** Distance and aim that show all points inside the free part of the canvas. */
  private fit(points: Vector3[]) {
    const v = VIEWS[this.opts.view];
    const { back, right, up } = this.basis(v.az, v.el);
    const pad = { top: 0, right: 0, bottom: 0, left: 0, ...this.opts.padding };
    const W = Math.max(1, this.w), H = Math.max(1, this.h);
    const tanV = Math.tan(MathUtils.degToRad(v.fov / 2));
    const tanH = tanV * (W / H);
    const nx0 = -1 + (2 * pad.left) / W, nx1 = 1 - (2 * pad.right) / W;
    const ny0 = -1 + (2 * pad.bottom) / H, ny1 = 1 - (2 * pad.top) / H;
    const target = new Vector3();
    for (const p of points) target.addScaledVector(p, 1 / points.length);
    let dist = 20;
    for (let k = 0; k < 14; k++) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of points) {
        _v.copy(p).sub(target);
        const depth = Math.max(0.5, dist - _v.dot(back));
        const x = _v.dot(right) / (depth * tanH), y = _v.dot(up) / (depth * tanV);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      const k1 = Math.max((x1 - x0) / Math.max(0.2, nx1 - nx0), (y1 - y0) / Math.max(0.2, ny1 - ny0));
      target.addScaledVector(right, ((x0 + x1) / 2 - ((nx0 + nx1) / 2) * k1) * dist * tanH);
      target.addScaledVector(up, ((y0 + y1) / 2 - ((ny0 + ny1) / 2) * k1) * dist * tanV);
      dist *= lerp(1, k1, 0.85);
    }
    return { dist, target };
  }

  private refit() {
    const f = this.fit(this.fitPoints);
    this.dist = f.dist * 1.02;
    this.target.copy(f.target);
    this.dirty = true;
  }

  /** The chosen machine, if this view moves the camera to it. */
  private chosen() {
    return this.selected && this.opts.animate && this.opts.view === 'analysis' ? this.entries.find((e) => e.now.id === this.selected) : undefined;
  }

  private aim(dt: number) {
    const v = VIEWS[this.opts.view];
    const live = this.opts.animate ? 1 : 0;
    this.userAz = damp(this.userAz, this.wantAz, 9, dt);
    this.userEl = damp(this.userEl, this.wantEl, 9, dt);
    this.lookX = damp(this.lookX, this.pointerX * live, 3, dt);
    this.lookY = damp(this.lookY, this.pointerY * live, 3, dt);
    const e = 1 - Math.pow(1 - this.entrance, 3);
    const { back, right } = this.basis(v.az + this.userAz + this.lookX * 3.2 + (1 - e) * 16, v.el + this.userEl - this.lookY * 1.8 + (1 - e) * 7);
    let d = this.dist * (1 + (1 - e) * 0.24);

    const chosen = this.chosen();
    if (chosen) {
      const model = this.activeModel(chosen);
      this.focusGoal.set(chosen.at.x + chosen.at.dir * (model.anchor ?? 0) * 0.7, 0.95, chosen.at.z);
      if (this.focus < 0.02) this.focusAt.copy(this.focusGoal);
      this.focusAt.lerp(this.focusGoal, 1 - Math.exp(-5 * dt));
    }
    this.focus = damp(this.focus, chosen ? 1 : 0, 4.2, dt);
    _look.copy(this.target);
    if (this.focus > 0.001) {
      const tanV = Math.tan(MathUtils.degToRad(v.fov / 2));
      const near = Math.min(this.dist * 0.8, 3.5 / tanV);
      _look.lerp(this.focusAt, this.focus);
      // Leave room for the info card on wide screens.
      if (this.w >= 700) _look.addScaledVector(right, near * tanV * this.camera.aspect * 0.24 * this.focus);
      d = lerp(d, near, this.focus);
    }
    this.camera.position.copy(_look).addScaledVector(back, d);
    this.camera.near = Math.max(0.5, d * 0.35);
    this.camera.far = d * 2.4;
    this.camera.lookAt(_look);
    this.camera.updateProjectionMatrix();
  }

  // ================================================================ per frame
  private retune(e: Entry) {
    const after = e.mix > 0.5;
    if (e.retuned === after) return;
    e.retuned = after;
    const k = this.flowIndex.indexOf(this.entries.indexOf(e));
    if (k < 0) return;
    const state = after && this.data.after ? this.data.after : this.data.today;
    this.flow.cfg.service[k] = this.service(state, after ? e.later : e.now);
    if (e.now.utilization >= 1 && e.later.utilization < 1) {
      if (after) clearLane(this.flow, k, 1);
      else fillLane(this.flow, k, QUEUE_SHOWN);
      if (!this.running || !this.opts.animate) settleFades(this.flow); // time stands still: show the result right away
    }
  }

  private update(dt: number) {
    this.clock += dt;
    if (this.entrance < 1) this.entrance = Math.min(1, this.entrance + dt / 2.4);
    const simDt = this.running && this.opts.animate ? dt : 0;
    if (simDt && this.flowIndex.length) stepFlow(this.flow, simDt);

    this.entries.forEach((e, i) => {
      if (e.mix !== e.goal) {
        if (e.delay > 0) e.delay -= dt;
        else {
          const before = e.mix;
          e.mix = clamp01(e.mix + (Math.sign(e.goal - e.mix) * dt) / SWAP_SECONDS);
          this.retune(e);
          if (e.after && before < 0.82 && e.mix >= 0.82 && e.goal === 1) this.pulse(e);
        }
      }
      const k = this.flowIndex.indexOf(i);
      const f = e.frame;
      f.t = this.clock;
      f.dt = simDt;
      f.progress = k >= 0 ? progressAt(this.flow, k) : -1;
      f.active = damp(f.active, k < 0 ? 0.6 : f.progress >= 0 && !this.flow.blocked[k] ? 1 : 0, 4, simDt);
      f.acc = k >= 0 ? this.flow.acc[k] : 0;
      f.batch = k >= 0 ? this.flow.cfg.batch?.[k] ?? 1 : 1;
      this.swap(e, f);
      this.colour(e, dt);
    });

    for (const p of this.pulses) {
      if (p.t >= 1) { p.mesh.visible = false; continue; }
      p.t = Math.min(1, p.t + dt / 0.85);
      p.mesh.visible = true;
      p.mesh.scale.setScalar(0.5 + p.t * 2.1);
      p.mat.opacity = 0.75 * (1 - p.t);
    }
    this.drawSlats(simDt);
    this.drawUnits();
    this.drawPeople();
    this.aim(dt);
  }

  /** Lets the old machine shrink away and the new one drop in. */
  private swap(e: Entry, f: StationFrame) {
    const showToday = !e.after || e.mix < 0.4;
    e.today.root.visible = showToday;
    if (showToday) {
      const s = e.after ? 1 - ramp(e.mix, 0.02, 0.38) : 1;
      e.today.root.scale.set(lerp(0.86, 1, s), Math.max(0.001, s), lerp(0.86, 1, s));
      e.today.update?.(f);
    }
    if (!e.after) return;
    e.after.root.visible = e.mix > 0.22;
    if (!e.after.root.visible) return;
    const u = clamp01((e.mix - 0.22) / 0.78);
    e.after.root.position.y = (1 - easeOutBack(u)) * 2.1;
    e.after.root.scale.setScalar(lerp(0.72, 1, ramp(u, 0, 0.55)));
    e.after.update?.(f);
  }

  private colour(e: Entry, dt: number) {
    const u = lerp(e.now.utilization, e.later.utilization, ramp(e.mix, 0.35, 0.9));
    e.tone.lerp(toneOf(u), dt ? 1 - Math.exp(-6 * dt) : 1);
    const state = e.mix > 0.5 && this.data.after ? this.data.after : this.data.today;
    const hot = e.now.inFlow && state.bottleneckId === e.now.id && state.short ? 1 : 0;
    e.heat = dt ? damp(e.heat, hot, 5, dt) : hot;
    e.hover = damp(e.hover, this.selected === e.now.id ? 1 : this.hovered === e.now.id ? 0.6 : 0, 12, dt);
    const beat = this.opts.animate ? 0.5 + 0.5 * Math.sin(this.clock * 3.6) : 0.7;
    e.edge.color.copy(e.now.inFlow ? e.tone : STEEL).lerp(WHITE, e.heat * 0.16 * (1 - beat) + e.hover * 0.3);
    e.floor.color.copy(ZONE).lerp(TONE.bad, e.heat * (0.14 + 0.12 * beat)).lerp(WHITE, e.hover * 0.4);

    const model = this.activeModel(e);
    const lamp = e.lamp.mesh;
    lamp.visible = !!model.lamp && e.now.inFlow;
    if (!model.lamp) return;
    const [x, y, z] = model.lamp;
    lamp.position.set(e.at.x + e.at.dir * x, y + (e.after && e.mix > 0.5 ? e.after.root.position.y : 0), e.at.z + z);
    e.lamp.mat.color.copy(e.tone).multiplyScalar(e.heat > 0.4 && this.opts.animate ? 0.65 + 0.45 * Math.sin(this.clock * 7) : 1);
  }

  private pulse(e: Entry) {
    const p = this.pulses.find((x) => x.t >= 1) ?? this.pulses[0];
    p.t = 0;
    p.mesh.position.set(e.at.x, 0.03, e.at.z);
  }

  private activeModel(e: Entry) {
    return e.after && e.mix > 0.5 ? e.after : e.today;
  }

  private matrix(x: number, y: number, z: number, yaw: number, scale: number) {
    return _m.compose(_v.set(x, y, z), _q.setFromAxisAngle(_up, yaw), _s.setScalar(scale)).clone();
  }

  private drawSlats(simDt: number) {
    const b = this.slats;
    if (!b || (!simDt && b.mesh.count)) return;
    b.shift = (b.shift + simDt * TRAVEL) % SLAT_GAP;
    const max = b.mesh.instanceMatrix.count;
    let n = 0;
    for (let s = b.shift + 0.02; s < b.len - 0.02 && n < max; s += SLAT_GAP) {
      const p = this.layout.path.at(b.from + s);
      b.mesh.setMatrixAt(n++, _m.compose(_v.set(p.x, 0, p.z), _q.setFromAxisAngle(_up, Math.atan2(-p.tz, p.tx)), _s.setScalar(1)));
    }
    b.mesh.count = n;
    b.mesh.instanceMatrix.needsUpdate = true;
  }

  private drawUnits() {
    const P = this.products;
    P.begin();
    const flow = this.flow;
    const st = this.data.today.stations;
    const paint = (form: UnitForm, x: number, y: number, z: number, yaw: number, scale: number, weight: number, stage: Stage, full: number, film: number) => {
      const m = this.matrix(x, y, z, yaw, scale);
      if (form === 'pallet') P.pallet(m, Math.round(weight), film);
      else if (form === 'case') P.case(m);
      else P.unit(m, { full, lid: stage.lid, label: stage.label });
    };
    for (const it of flow.items.values()) {
      const k = it.st;
      const stage = this.stages[k];
      if (!stage) continue;
      const i = this.flowIndex[k];
      const e = this.entries[i];
      const alive = ramp(it.age, 0, 0.28) * (1 - ramp(it.dying, 0, 1));
      if (it.phase === 'proc') {
        const prog = e.frame.progress;
        const p = this.layout.path.at(it.pos);
        Object.assign(_pose, { x: (p.x - e.at.x) * e.at.dir, y: stage.form === 'pallet' ? LOW_Y : BELT_Y, z: 0, yaw: 0, scale: 1, visible: true, form: null, full: null, film: null });
        this.activeModel(e).item?.(e.frame, _pose);
        if (!_pose.visible) continue;
        const type = st[i].type;
        const look: Stage = {
          ...stage,
          lid: stage.lid || ((type === 'capping' || (type === 'filling' && this.stages[k + 1]?.lid)) && prog > 0.8),
          label: stage.label || (type === 'labelling' && prog > 0.6),
        };
        paint(_pose.form ?? stage.form, e.at.x + e.at.dir * _pose.x, _pose.y, e.at.z + _pose.z, _pose.yaw, _pose.scale * alive, it.weight, look, _pose.full ?? (stage.full ? 1 : 0), _pose.film ?? (stage.film ? 1 : 0));
      } else {
        if (k === 0 && st[i].type === 'depalletizing' && it.phase === 'lane') continue; // still on the pallet
        const p = this.layout.path.at(it.pos);
        const done = it.phase === 'exit';
        const next: Stage = done ? this.leaving(k) : stage;
        const out = done ? 1 - ramp(it.pos, flow.cfg.geometry.end - 0.7, flow.cfg.geometry.end - 0.05) : 1;
        paint(next.form, p.x, next.form === 'pallet' ? LOW_Y : BELT_Y, p.z, Math.atan2(-p.tz, p.tx), alive * out, it.weight, next, next.full ? 1 : 0, next.film ? 1 : 0);
      }
    }
    for (const e of this.entries) {
      const model = this.activeModel(e);
      if (!model.extras) continue;
      const { x: ox, z: oz, dir } = e.at;
      const squash = e.after ? (e.mix > 0.5 ? ramp(e.mix, 0.5, 0.75) : 1 - ramp(e.mix, 0.05, 0.4)) : 1;
      const at = (x: number, y: number, z: number, yaw: number) => this.matrix(ox + dir * x, y, oz + z, yaw * dir, Math.max(0.001, squash));
      model.extras(e.frame, {
        unit: (x, y, z, full = 0) => P.unit(at(x, y, z, 0), { full, lid: false, label: false }),
        case: (x, y, z, yaw = 0) => P.case(at(x, y, z, yaw)),
        emptyCase: (x, y, z, yaw = 0) => P.emptyCase(at(x, y, z, yaw)),
        // The pallet being filled is real stock and must not blink while the machine is swapped.
        pallet: (x, y, z, count, film = 0, yaw = 0) => P.pallet(this.matrix(ox + dir * x, y, oz + z, yaw * dir, 1), count, film),
      });
    }
    P.end();
  }

  /** Look of units that have passed station k. */
  private leaving(k: number): Stage {
    const cur = this.stages[k];
    const type = this.data.today.stations[this.flowIndex[k]].type;
    return {
      form: type === 'palletizing' ? 'pallet' : type === 'case_packing' && cur.form === 'unit' ? 'case' : cur.form,
      full: true, lid: true, label: true,
      film: cur.film || type === 'stretch_wrapping',
    };
  }

  private drawPeople() {
    const L = this.people;
    L.begin();
    for (const e of this.entries) {
      const mix = ramp(e.mix, 0.15, 0.95);
      const early = mix < 0.5;
      const ops = lerp(e.now.operators, e.later.operators, mix);
      const shown = Math.min(3, Math.ceil(Math.max(e.now.operators, e.later.operators) - 1e-6));
      const a = e.today, b = e.after ?? e.today;
      const model = this.activeModel(e);
      const spare = (n: number, x: number, k: number) => x + Math.max(0, k - (n - 1)) * 0.66 * (x < 0 ? -1 : 1);
      for (let k = 0; k < shown; k++) {
        const here = clamp01(ops - k);
        if (here <= 0.001) continue;
        const s0 = a.spots[Math.min(k, a.spots.length - 1)], s1 = b.spots[Math.min(k, b.spots.length - 1)];
        if (early ? !s0 : !s1) continue; // the driver sits in the vehicle
        const from = s0 ?? s1, to = s1 ?? s0;
        const x0 = spare(a.spots.length, from.x, k), x1 = spare(b.spots.length, to.x, k);
        // Nobody walks through a running belt: people changing sides leave here and turn up there.
        const crosses = from.z * to.z < 0;
        const t = crosses ? (early ? 0 : 1) : mix;
        const moving = !!e.after && e.mix > 0.05 && e.mix < 0.95;
        Object.assign(_work, { reach: 0.1, lean: 0, dx: 0, dz: 0, dyaw: 0, bob: 0 });
        if (!moving) model.work?.(e.frame, k, _work);
        const yaw = lerp(from.yaw, to.yaw, t) + _work.dyaw;
        L.add({
          x: e.at.x + e.at.dir * (lerp(x0, x1, t) + _work.dx),
          z: e.at.z + lerp(from.z, to.z, t) + _work.dz,
          yaw: e.at.dir === 1 ? yaw : -yaw,
          reach: _work.reach, lean: _work.lean,
          bob: _work.bob + (moving && !crosses ? Math.abs(Math.sin(this.clock * 9 + k)) * 0.05 : 0) + (this.opts.animate ? Math.sin(this.clock * 1.6 + e.at.x + k * 2) * 0.006 : 0),
          partTime: here < 0.98,
          scale: crosses ? Math.min(1, Math.abs(mix - 0.5) * 5) : 1,
          manual: e.now.level === 'manual' && (early || !e.later.tech),
        });
      }
    }
    L.end();
  }

  private draw() {
    this.camera.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
    for (const e of this.entries) {
      const el = this.labels.get(e.now.id);
      if (!el) continue;
      const model = this.activeModel(e);
      _v.set(e.at.x + e.at.dir * (model.anchor ?? 0), model.top + 0.28, e.at.z).project(this.camera);
      const x = ((_v.x + 1) / 2) * this.w, y = ((1 - _v.y) / 2) * this.h;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      el.style.zIndex = String(Math.round((1 - _v.z) * 1e5) % 1000);
    }
    const made = Math.floor(this.flow.produced);
    if (made !== this.lastProduced) { this.lastProduced = made; this.opts.onProduced?.(made); }
    if (!this.started) {
      this.started = true;
      this.opts.onReady?.();
    }
  }

  // ================================================================ loop and input
  private wake() {
    this.dirty = true;
    if (this.raf || this.disposed || this.making || this.held || !this.onScreen || document.hidden) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private busy() {
    if (this.running && this.opts.animate) return true;
    if (this.entrance < 1 || this.pulses.some((p) => p.t < 1)) return true;
    if (this.entries.some((e) => e.mix !== e.goal)) return true;
    const chosen = this.chosen();
    if (Math.abs(this.focus - (chosen ? 1 : 0)) > 0.002) return true;
    if (chosen && this.focusAt.distanceTo(this.focusGoal) > 0.01) return true;
    const live = this.opts.animate ? 1 : 0;
    return Math.abs(this.userAz - this.wantAz) > 0.02 || Math.abs(this.userEl - this.wantEl) > 0.02
      || Math.abs(this.lookX - this.pointerX * live) > 0.01 || Math.abs(this.lookY - this.pointerY * live) > 0.01;
  }

  private tick = (now: number) => {
    this.raf = 0;
    if (this.disposed) return;
    const real = (now - this.last) / 1000;
    this.last = now;
    const dt = Math.min(0.05, Math.max(0, real));
    this.update(dt);
    this.draw();
    this.judge(real);
    if (this.disposed) return;
    if (this.busy() || this.dirty) this.settle = 0.5;
    else this.settle -= dt; // a few more frames so colours finish fading
    this.dirty = false;
    if (this.settle > 0 && this.onScreen && !document.hidden) this.raf = requestAnimationFrame(this.tick);
  };

  /** Lowers the detail on slow devices, and gives up in favour of the flat version if that is not enough. */
  private judge(real: number) {
    const w = this.watch;
    if (real > 0.5) return; // tab was in the background
    if (w.skip > 0) { w.skip -= real; return; }
    w.n++;
    w.sum += real;
    if (w.sum < 2) return;
    const avg = w.sum / w.n;
    w.n = 0;
    w.sum = 0;
    // Browsers may hold the rate at 30 per second to save power, so only react clearly below that.
    if (avg > 1 / 24 && this.quality > 0) {
      this.quality--;
      this.applyQuality();
      w.skip = 1;
    } else if (avg > 1 / 13 && this.quality === 0) {
      this.opts.onFail?.('slow');
    }
  }

  private applyQuality() {
    const q = this.quality;
    this.renderer.setPixelRatio(this.sharpness());
    const size = q === 2 ? 2048 : 1024;
    // Shadows are faded out rather than switched off: switching would recompile every shader.
    this.sun.shadow.intensity = q > 0 ? 1 : 0;
    this.renderer.shadowMap.autoUpdate = q > 0;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.renderer.setSize(Math.max(1, this.w), Math.max(1, this.h), false);
    this.dirty = true;
  }

  /** Pixel ratio within a pixel budget: small pictures on phones stay crisp, large ones on weak laptops stay fast. */
  private sharpness() {
    const budget = [0.7e6, 1.5e6, 2.6e6][this.quality];
    return Math.max(0.75, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(budget / (this.w * this.h))));
  }

  private measure() {
    const r = this.host.getBoundingClientRect();
    this.w = Math.max(1, Math.round(r.width));
    this.h = Math.max(1, Math.round(r.height));
    this.camera.aspect = this.w / this.h;
  }

  private resize() {
    const w = this.w, h = this.h;
    this.measure();
    if (this.making || (w === this.w && h === this.h) || this.w < 8 || this.h < 8) return; // still being built, or hidden
    this.renderer.setPixelRatio(this.sharpness());
    this.renderer.setSize(this.w, this.h, false);
    if (this.pickLayout().rows !== this.layout.rows) this.build();
    else this.refit();
    // Redraw at once: resizing clears the canvas.
    if (this.started) { this.update(0); this.draw(); }
    this.wake();
  }

  private listen() {
    const on = <K extends keyof HTMLElementEventMap>(type: K, f: (e: HTMLElementEventMap[K]) => void) => {
      this.canvas.addEventListener(type, f as EventListener);
      this.cleanups.push(() => this.canvas.removeEventListener(type, f as EventListener));
    };
    const lost = (e: Event) => { e.preventDefault(); cancelAnimationFrame(this.raf); this.raf = 0; this.opts.onFail?.('lost'); };
    this.canvas.addEventListener('webglcontextlost', lost);
    this.cleanups.push(() => this.canvas.removeEventListener('webglcontextlost', lost));

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.host);
    this.cleanups.push(() => ro.disconnect());
    const io = new IntersectionObserver(([e]) => { this.onScreen = e.isIntersecting; if (this.onScreen) this.wake(); }, { rootMargin: '80px' });
    io.observe(this.host);
    this.cleanups.push(() => io.disconnect());
    const vis = () => { if (!document.hidden) this.wake(); };
    document.addEventListener('visibilitychange', vis);
    this.cleanups.push(() => document.removeEventListener('visibilitychange', vis));

    // Drag turns the model; vertical swipes still scroll the page.
    let down: { x: number; y: number; az: number; el: number; id: number } | null = null;
    let moved = false;
    const rest = () => { down = null; this.canvas.style.cursor = 'grab'; };
    on('pointerdown', (e) => {
      if (e.button !== 0) return;
      down = { x: e.clientX, y: e.clientY, az: this.wantAz, el: this.wantEl, id: e.pointerId };
      moved = false;
    });
    on('pointermove', (e) => {
      const r = this.canvas.getBoundingClientRect();
      const mouse = e.pointerType === 'mouse';
      if (mouse && down && !(e.buttons & 1)) rest(); // let go outside the canvas
      if (mouse) {
        this.pointerX = ((e.clientX - r.left) / r.width) * 2 - 1;
        this.pointerY = ((e.clientY - r.top) / r.height) * 2 - 1;
      }
      if (down && e.pointerId === down.id) {
        const dx = e.clientX - down.x, dy = e.clientY - down.y;
        if (!moved && Math.hypot(dx, dy) > 6) {
          moved = true;
          this.canvas.setPointerCapture(e.pointerId);
          this.canvas.style.cursor = 'grabbing';
        }
        if (moved) {
          this.wantAz = MathUtils.clamp(down.az - (dx / r.width) * 95, -62, 46);
          if (mouse) this.wantEl = MathUtils.clamp(down.el + (dy / r.height) * 45, -13, 24);
        }
      } else if (mouse && this.opts.onSelect) {
        const id = this.pick(e.clientX - r.left, e.clientY - r.top);
        if (id !== this.hovered) { this.hovered = id; this.canvas.style.cursor = id ? 'pointer' : 'grab'; }
      }
      this.wake();
    });
    const up = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      rest();
      if (!moved && e.type === 'pointerup' && this.opts.onSelect) {
        const r = this.canvas.getBoundingClientRect();
        this.opts.onSelect(this.pick(e.clientX - r.left, e.clientY - r.top));
      }
    };
    on('pointerup', up);
    on('pointercancel', up);
    on('pointerleave', () => { this.pointerX = this.pointerY = 0; this.hovered = null; this.wake(); });
    this.canvas.style.cursor = 'grab';
  }

  private ray = new Raycaster();
  private pick(x: number, y: number): string | null {
    this.ray.setFromCamera(new Vector2((x / this.w) * 2 - 1, 1 - (y / this.h) * 2), this.camera);
    let best: string | null = null;
    let near = Infinity;
    for (const e of this.entries) {
      const hit = this.ray.ray.intersectBox(e.box, _v);
      if (!hit) continue;
      const d = hit.distanceToSquared(this.camera.position);
      if (d < near) { near = d; best = e.now.id; }
    }
    return best;
  }
}

/** Entry point of the separately loaded 3D bundle. */
export function createLineScene(host: HTMLElement, opts: SceneOptions): SceneHandle {
  return new LineScene(host, opts);
}
