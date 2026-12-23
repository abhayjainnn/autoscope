import { Group } from 'three';
import { Builder, C, Kit } from './kit';

export interface ArmOptions {
  /** Lengths of the two main links. */
  a: number;
  b: number;
  /** Height of the shoulder above the arm's mounting point. */
  shoulder?: number;
  /** Thickness factor: 1 = cobot, 1.6 = industrial robot. */
  thick?: number;
  body?: string;
  joint?: string;
  tool: Group;
  /** Distance from the wrist to the tool's contact surface. */
  toolLen: number;
}

/** Jointed robot arm. `reach` solves the joint angles so the tool really arrives at the given point. */
export class RobotArm {
  readonly root = new Group();
  private yaw = new Group();
  private shoulder = new Group();
  private elbow = new Group();
  private wrist = new Group();
  private flange = new Group();
  private sh: number;

  constructor(kit: Kit, private o: ArmOptions) {
    const k = o.thick ?? 1;
    const body = o.body ?? C.white;
    const joint = o.joint ?? C.olive;
    this.sh = o.shoulder ?? 0.26 * k;
    const r = 0.085 * k;

    const base = new Builder(kit);
    base.cyl(0.15 * k, 0.18 * k, 0.08 * k, C.inkSoft, {}, { seg: 24 });
    base.cyl(0.125 * k, 0.14 * k, this.sh * 0.52, body, { y: 0.08 * k }, { seg: 24 });
    this.root.add(base.build(), this.yaw);

    // Shoulder block turns with the yaw axis.
    const sb = new Builder(kit);
    sb.capsule(0.13 * k, this.sh * 0.95, body, { y: this.sh * 0.42 }, { seg: 18 });
    this.drum(sb, 0, this.sh, r * 1.42, 0.3 * k, body, joint);
    this.yaw.add(sb.build(), this.shoulder);
    this.shoulder.position.y = this.sh;

    const side = 0.135 * k; // links sit beside each other like on a real arm
    const upper = new Builder(kit);
    upper.capsule(r, o.a + r * 1.2, body, { x: -r * 0.6, z: side, rz: -Math.PI / 2 }, { seg: 16 });
    this.drum(upper, o.a, 0, r * 1.26, 0.27 * k, body, joint, side * 0.45);
    this.shoulder.add(upper.build(), this.elbow);
    this.elbow.position.x = o.a;

    const fore = new Builder(kit);
    fore.capsule(r * 0.86, o.b + r, body, { x: -r * 0.5, z: -0.012 * k, rz: -Math.PI / 2 }, { seg: 16 });
    fore.cyl(r * 0.92, r * 0.92, 0.07 * k, joint, { x: o.b * 0.42, z: -0.012 * k, rz: -Math.PI / 2 }, { seg: 18 });
    this.elbow.add(fore.build(), this.wrist);
    this.wrist.position.x = o.b;

    const wr = new Builder(kit);
    this.drum(wr, 0, 0, r * 0.98, 0.2 * k, body, joint);
    wr.cyl(r * 0.72, r * 0.72, 0.1 * k, body, { y: -0.14 * k }, { seg: 16 });
    this.wrist.add(wr.build(), this.flange);
    this.flange.add(o.tool);
  }

  /** Horizontal joint housing with coloured end caps. */
  private drum(b: Builder, x: number, y: number, r: number, len: number, body: string, joint: string, z = 0) {
    b.cyl(r, r, len, body, { x, y, z: z - len / 2, rx: Math.PI / 2 }, { seg: 22 });
    b.cyl(r * 0.8, r * 0.98, len * 0.09, joint, { x, y, z: z + len / 2, rx: Math.PI / 2 }, { seg: 22 });
    b.cyl(r * 0.98, r * 0.8, len * 0.09, joint, { x, y, z: z - len / 2 - len * 0.09, rx: Math.PI / 2 }, { seg: 22 });
  }

  /** Moves the tool's contact point to x/y/z (in the arm's own space); toolYaw turns the gripper itself. */
  reach(x: number, y: number, z: number, toolYaw = 0) {
    const { a, b, toolLen } = this.o;
    const yaw = Math.atan2(-z, x);
    const max = (a + b) * 0.995;
    let r = Math.hypot(x, z);
    let h = y + toolLen - this.sh;
    const d = Math.hypot(r, h);
    if (d > max) { r *= max / d; h *= max / d; }
    const min = Math.abs(a - b) + 0.08;
    if (d < min) r = Math.sqrt(Math.max(0, min * min - h * h)) || min;
    const cos = Math.max(-1, Math.min(1, (r * r + h * h - a * a - b * b) / (2 * a * b)));
    const elbow = -Math.acos(cos);
    const shoulder = Math.atan2(h, r) - Math.atan2(b * Math.sin(elbow), a + b * Math.cos(elbow));
    this.yaw.rotation.y = yaw;
    this.shoulder.rotation.z = shoulder;
    this.elbow.rotation.z = elbow;
    this.wrist.rotation.z = -(shoulder + elbow);
    this.flange.rotation.y = toolYaw - yaw;
  }
}

/** Vacuum gripper: a plate with suction cups. */
export function vacuumTool(kit: Kit, l: number, w: number, nx: number, nz: number, len: number): Group {
  const b = new Builder(kit);
  b.cyl(0.05, 0.05, len - 0.13, C.steelDark, { y: -(len - 0.13) }, { mat: 'metal', seg: 14 });
  b.box(l, 0.05, w, C.inkSoft, { y: -len + 0.075 }, { r: 0.018 });
  b.box(l * 0.7, 0.045, w * 0.42, C.olive, { y: -len + 0.12 }, { r: 0.018 });
  for (let i = 0; i < nx; i++) {
    for (let k = 0; k < nz; k++) {
      b.cyl(0.018, 0.034, 0.075, C.ink, { x: (i - (nx - 1) / 2) * (l / nx), y: -len, z: (k - (nz - 1) / 2) * (w / nz) }, { seg: 8 });
    }
  }
  return b.build();
}
