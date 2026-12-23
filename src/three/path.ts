/** Belt route: straight rows joined by U-turns. Pure geometry, no drawing. */

export interface PathPoint {
  x: number;
  z: number;
  /** Travel direction (unit vector). */
  tx: number;
  tz: number;
}

interface Segment {
  len: number;
  curved: boolean;
  at(d: number): PathPoint;
}

export class LinePath {
  private segs: Segment[] = [];
  length = 0;

  line(x0: number, z0: number, x1: number, z1: number) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 1e-6) return this;
    const tx = (x1 - x0) / len;
    const tz = (z1 - z0) / len;
    this.segs.push({ len, curved: false, at: (d) => ({ x: x0 + tx * d, z: z0 + tz * d, tx, tz }) });
    this.length += len;
    return this;
  }

  arc(cx: number, cz: number, r: number, a0: number, a1: number) {
    const len = Math.abs(a1 - a0) * r;
    const sign = Math.sign(a1 - a0);
    this.segs.push({
      len,
      curved: true,
      at: (d) => {
        const a = a0 + sign * (d / r);
        return { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, tx: -Math.sin(a) * sign, tz: Math.cos(a) * sign };
      },
    });
    this.length += len;
    return this;
  }

  at(s: number): PathPoint {
    let d = s;
    for (let i = 0; i < this.segs.length; i++) {
      const seg = this.segs[i];
      if (d <= seg.len || i === this.segs.length - 1) return seg.at(d); // the last straight simply continues
      d -= seg.len;
    }
    return { x: 0, z: 0, tx: 1, tz: 0 };
  }

  /** Points between two distances: only the ends of straights, but dense in curves. */
  sample(s0: number, s1: number, curveStep = 0.16): { s: number; p: PathPoint }[] {
    const marks = [s0];
    let base = 0;
    for (const seg of this.segs) {
      const a = Math.max(base, s0);
      const b = Math.min(base + seg.len, s1);
      if (b > a) {
        if (a > s0) marks.push(a);
        if (seg.curved) {
          const steps = Math.max(1, Math.ceil((b - a) / curveStep));
          for (let k = 1; k < steps; k++) marks.push(a + ((b - a) * k) / steps);
        }
      }
      base += seg.len;
    }
    marks.push(s1);
    const uniq = marks.sort((a, b) => a - b).filter((m, i, all) => i === 0 || m - all[i - 1] > 1e-4);
    return uniq.map((s) => ({ s, p: this.at(s) }));
  }
}

export interface StationSlot {
  /** On the belt, or beside it (paperwork). */
  flow: boolean;
  /** Space needed before and after the working position. */
  before: number;
  after: number;
  /** Extra belt in front of the station so a queue is visible. */
  queue: number;
}

export interface PlacedStation {
  s: number;
  x: number;
  z: number;
  /** 1 when the row runs left to right, -1 when it runs back. */
  dir: 1 | -1;
  row: number;
}

export interface LineLayout {
  path: LinePath;
  placed: PlacedStation[];
  rows: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const ROW_GAP = 4.7;
const TURN_R = 1.05;
const LEAD_IN = 0.5;
const LEAD_OUT = 1.1;
const DESK_W = 2.6;

/** Places the stations along a serpentine belt whose rows are `rowLen` long. */
export function buildLayout(slots: StationSlot[], rowLen: number): LineLayout {
  type Cell = { index: number; x: number };
  const rows: Cell[][] = [[]];
  let cursor = LEAD_IN;
  slots.forEach((sl, index) => {
    if (!sl.flow) return;
    const row = rows[rows.length - 1];
    const need = sl.queue + sl.before + sl.after;
    if (row.length && cursor + need > rowLen) {
      rows.push([]);
      // The U-turn itself already offers room for a queue.
      cursor = Math.max(0, sl.queue - (ROW_GAP + 0.6)) + sl.before * 0.55;
    } else {
      cursor += sl.queue + sl.before;
    }
    rows[rows.length - 1].push({ index, x: cursor });
    cursor += sl.after;
  });

  const width = Math.max(rowLen, ...rows.map((r) => (r.length ? r[r.length - 1].x + slots[r[r.length - 1].index].after : 0)));
  const path = new LinePath();
  const placed: PlacedStation[] = slots.map(() => ({ s: 0, x: 0, z: 0, dir: 1, row: 0 }));
  let base = 0;
  rows.forEach((cells, r) => {
    const dir: 1 | -1 = r % 2 === 0 ? 1 : -1;
    const z = r * ROW_GAP;
    const last = r === rows.length - 1;
    const tail = cells.length ? cells[cells.length - 1].x + slots[cells[cells.length - 1].index].after + LEAD_OUT : rowLen;
    const len = last ? tail : width;
    const from = dir === 1 ? 0 : width;
    path.line(from, z, from + dir * len, z);
    for (const c of cells) placed[c.index] = { s: base + c.x, x: from + dir * c.x, z, dir, row: r };
    base += len;
    if (!last) {
      const ex = from + dir * len;
      const straight = ROW_GAP - 2 * TURN_R;
      if (dir === 1) {
        path.arc(ex, z + TURN_R, TURN_R, -Math.PI / 2, 0);
        path.line(ex + TURN_R, z + TURN_R, ex + TURN_R, z + TURN_R + straight);
        path.arc(ex, z + TURN_R + straight, TURN_R, 0, Math.PI / 2);
      } else {
        path.arc(ex, z + TURN_R, TURN_R, -Math.PI / 2, -Math.PI);
        path.line(ex - TURN_R, z + TURN_R, ex - TURN_R, z + TURN_R + straight);
        path.arc(ex, z + TURN_R + straight, TURN_R, Math.PI, Math.PI / 2);
      }
      base = path.length;
    }
  });

  // Paperwork stations sit at a desk: after the last machine if there is room, otherwise in a row of their own.
  const lastRow = rows.length - 1;
  const lastDir: 1 | -1 = lastRow % 2 === 0 ? 1 : -1;
  const lastCells = rows[lastRow];
  let used = lastCells.length ? lastCells[lastCells.length - 1].x + slots[lastCells[lastCells.length - 1].index].after + LEAD_OUT : 0;
  let deskZ = lastRow * ROW_GAP;
  let deskRow = lastRow;
  slots.forEach((sl, index) => {
    if (sl.flow) return;
    if (used + DESK_W > width + 0.8) {
      deskRow += 1;
      deskZ += ROW_GAP * 0.82;
      used = 0;
    }
    const x = lastDir === 1 ? used + DESK_W / 2 : width - used - DESK_W / 2;
    placed[index] = { s: -1, x, z: deskZ, dir: 1, row: deskRow };
    used += DESK_W;
  });

  const turns = rows.length > 1 ? TURN_R : 0;
  return {
    path,
    placed,
    rows: Math.max(rows.length, deskRow + 1),
    minX: rows.length > 2 ? -turns : 0,
    maxX: width + turns,
    minZ: 0,
    maxZ: deskZ,
  };
}
