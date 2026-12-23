import { IcosahedronGeometry, type Group } from 'three';
import { Builder, C, Kit, PALLET } from './kit';

/** Potted olive tree, a small nod to the brand colour. */
export function oliveTree(kit: Kit): Group {
  const b = new Builder(kit);
  b.lathe([[0, 0], [0.24, 0], [0.33, 0.36], [0.36, 0.38], [0.36, 0.44], [0.3, 0.44], [0.29, 0.38], [0, 0.38]], C.creamDark, {}, { seg: 24 });
  b.cyl(0.28, 0.28, 0.02, C.inkSoft, { y: 0.37 }, { seg: 20 });
  b.capsule(0.05, 0.62, '#8a7453', { y: 0.32, rz: 0.1 }, { seg: 8 });
  b.capsule(0.034, 0.42, '#8a7453', { x: -0.05, y: 0.78, rz: -0.45 }, { seg: 8 });
  b.capsule(0.034, 0.4, '#8a7453', { x: -0.05, y: 0.78, rz: 0.5 }, { seg: 8 });
  const leaf = (r: number, x: number, y: number, z: number, color: string) => {
    const g = new IcosahedronGeometry(r, 1);
    g.scale(1, 0.84, 1);
    b.add(g, color, { x, y, z, ry: x * 9 });
  };
  leaf(0.3, 0.02, 1.4, 0, C.olive);
  leaf(0.24, 0.26, 1.24, 0.07, C.oliveLight);
  leaf(0.23, -0.27, 1.2, 0.03, C.oliveLight);
  leaf(0.2, 0.04, 1.2, 0.26, '#8b9a4b');
  leaf(0.2, 0.0, 1.22, -0.25, C.oliveDark);
  leaf(0.17, 0.1, 1.64, 0.05, C.oliveLight);
  return b.build();
}

/** Spare empty pallets. */
export function palletStack(kit: Kit, n: number): Group {
  const b = new Builder(kit);
  for (let i = 0; i < n; i++) {
    const y = i * (PALLET.h + 0.012), ry = Math.sin(i * 2.1) * 0.05;
    b.box(PALLET.l, 0.035, PALLET.w, i % 2 ? C.wood : '#d8b377', { y: y + PALLET.h - 0.035, ry }, { r: 0.008, seg: 1 });
    for (const s of [-1, 0, 1]) b.box(PALLET.l, PALLET.h - 0.035, 0.12, C.woodDark, { y, z: s * (PALLET.w / 2 - 0.07), ry }, { r: 0.008, seg: 1 });
  }
  return b.build();
}
