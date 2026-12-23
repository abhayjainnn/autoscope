import { Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, MeshStandardMaterial, SphereGeometry, Vector3, type BufferGeometry, type Material } from 'three';
import { Builder, C, Kit, lerp } from './kit';

export interface PersonPose {
  x: number;
  z: number;
  /** Direction the person faces; 0 looks towards the viewer (+z). */
  yaw: number;
  /** 0 = arms down, 1 = arms stretched forward. */
  reach: number;
  /** Forward bend, 0..1. */
  lean: number;
  /** Up/down bob in units. */
  bob?: number;
  /** Needed for only part of the shift: drawn as a pale, see-through figure. */
  partTime: boolean;
  scale: number;
  /** Orange vest for manual work, olive for supervising a machine. */
  manual: boolean;
}

const MAX = 48;
const SHOULDER = 1.0;
const HIP = 0.52;
const WHITE = new Color('#ffffff');
const _root = new Matrix4();
const _a = new Matrix4();
const _b = new Matrix4();
const _scale = new Vector3();

/** Legs, head and cap in their own colours. */
function addFixed(b: Builder) {
  for (const s of [1, -1]) {
    b.capsule(0.088, 0.56, C.trousers, { x: s * 0.098, y: 0.05 });
    b.box(0.15, 0.085, 0.25, C.ink, { x: s * 0.1, y: 0, z: 0.035 }, { r: 0.04 });
  }
  b.cyl(0.206, 0.212, 0.042, '#fdf6e4', { y: 0.66 }, { seg: 18 }); // reflective strip
  b.cyl(0.066, 0.07, 0.1, C.skin, { y: 1.06 }, { seg: 10 });
  b.ball(0.152, C.skin, { y: 1.265 }, { seg: 18 });
  const dome = new SphereGeometry(0.163, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.46);
  dome.translate(0, 1.285, 0);
  b.add(dome, C.oliveDark);
  b.box(0.2, 0.022, 0.13, C.oliveDark, { y: 1.315, z: 0.165, rx: 0.12 }, { r: 0.01, seg: 1 });
}
const addTorso = (b: Builder) => b.capsule(0.2, 0.66, '#ffffff', { y: 0.46 }, { seg: 16 });
/** Arms hang from the shoulder, which is the origin. */
const addSleeves = (b: Builder) => { for (const s of [1, -1]) b.capsule(0.062, 0.4, '#ffffff', { x: s * 0.235, y: -0.36 }, { seg: 10 }); };
const addHands = (b: Builder) => { for (const s of [1, -1]) b.ball(0.058, C.skin, { x: s * 0.235, y: -0.4 }, { seg: 10 }); };

/** All operators in a few instanced draw calls. Filled anew each frame. */
export class PeopleLayer {
  readonly group = new Group();
  private fixed: InstancedMesh;
  private cloth: InstancedMesh;
  private sleeves: InstancedMesh;
  private hands: InstancedMesh;
  private paleBody: InstancedMesh;
  private paleArms: InstancedMesh;
  private all: InstancedMesh[];
  private vest = new Color(C.vest);
  private staff = new Color(C.staff);
  private solid = 0;
  private pale = 0;

  constructor(kit: Kit) {
    const make = (fill: (b: Builder) => void, mat: Material = kit.mats.paint) => {
      const b = new Builder(kit);
      fill(b);
      const g: BufferGeometry = b.geometry();
      const im = new InstancedMesh(g, mat, MAX);
      im.instanceMatrix.setUsage(DynamicDrawUsage);
      im.frustumCulled = false;
      im.castShadow = true;
      im.receiveShadow = mat === kit.mats.paint;
      im.count = 0;
      kit.own(im);
      this.group.add(im);
      return im;
    };
    this.fixed = make(addFixed);
    this.cloth = make(addTorso);
    this.sleeves = make(addSleeves);
    this.hands = make(addHands);
    this.cloth.setColorAt(0, WHITE);
    this.sleeves.setColorAt(0, WHITE);
    const pale = kit.own(new MeshStandardMaterial({ color: '#f3f5ea', roughness: 0.35, transparent: true, opacity: 0.62 }));
    this.paleBody = make((b) => { addFixed(b); addTorso(b); }, pale);
    this.paleArms = make((b) => { addSleeves(b); addHands(b); }, pale);
    this.all = [this.fixed, this.cloth, this.sleeves, this.hands, this.paleBody, this.paleArms];
  }

  begin() {
    this.solid = this.pale = 0;
  }

  add(p: PersonPose) {
    if (p.scale <= 0.01 || this.solid >= MAX || this.pale >= MAX) return;
    _root.makeRotationY(p.yaw).scale(_scale.setScalar(p.scale)).setPosition(p.x, p.bob ?? 0, p.z);
    // The upper body bends at the hip; the whole figure tips slightly with it.
    _a.makeRotationX(p.lean * 0.34);
    _a.multiply(_b.makeTranslation(0, -HIP, 0)).premultiply(_b.makeTranslation(0, HIP, 0)).premultiply(_root);
    _b.makeRotationX(-lerp(0.05, 1.42, p.reach)).setPosition(0, SHOULDER, 0).premultiply(_a);
    if (p.partTime) {
      const i = this.pale++;
      this.paleBody.setMatrixAt(i, _a);
      this.paleArms.setMatrixAt(i, _b);
      return;
    }
    const i = this.solid++;
    this.fixed.setMatrixAt(i, _a);
    this.cloth.setMatrixAt(i, _a);
    this.sleeves.setMatrixAt(i, _b);
    this.hands.setMatrixAt(i, _b);
    const c = p.manual ? this.vest : this.staff;
    this.cloth.setColorAt(i, c);
    this.sleeves.setColorAt(i, c);
  }

  end() {
    for (const im of this.all) {
      im.count = im === this.paleBody || im === this.paleArms ? this.pale : this.solid;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  }
}
