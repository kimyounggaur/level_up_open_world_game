import type { WorldSpot } from '../../domain/discovery';
import { PAD_RADIUS, type PadSite, type PlayInstrumentDef } from '../../domain/play';
import type { LanternState } from '../../domain/reaction';
import { C, TAU, type LearningBrush } from './learnPrimitives';

export function drawLamp(b: LearningBrush, x: number, z: number, state: LanternState, small: boolean) {
  const r = small ? 9 : 14,
    h = small ? 27 : 48;
  b.put('disc', x, z, 4, 2 * r, 2 * r, 8, C.stone);
  b.put('beam', x, z, h / 2, 6, 6, h, C.walnut);
  b.put('disc', x, z, h - r, 2 * r, 2 * r, 5, C.brass);
  b.put(state === 'off' ? 'bud' : 'lit', x, z, h, r * 1.7, r * 1.7, r * 2, state === 'off' ? C.stone : C.sun);
  for (const s of [-1, 1]) b.put('beam', x + s * r * 0.83, z, h, 2, 2, r * 2, C.brass);
  b.put('disc', x, z, h + r, r * 1.85, r * 1.85, 4, C.jade);
  b.put('stud', x, z, h + r + 4, 7, 7, 8, C.brass);
  if (state === 'off') return;
  b.put('hoop', x, z, 9, r * 3, r * 3, r * 3, C.gold);
  if (state !== 'flower') return;
  for (let j = 0; j < 7; j++) {
    const a = (j * TAU) / 7;
    b.put('bud', x + Math.sin(a) * 17, z - Math.cos(a) * 17, h + 14, 13, 22, 10, C.coral, a, -0.34);
  }
  b.put('lit', x, z, h + 17, 21, 21, 10, C.sun);
}

export function drawSpot(b: LearningBrush, spot: WorldSpot, found: boolean, songs: number, t: number) {
  const { x, y: z } = spot;
  if (spot.kind === 'board') {
    for (const s of [-1, 1]) b.put('slab', x + 45 * s, z, 34, 10, 12, 68, C.walnut);
    b.put('slab', x, z - 6, 50, 110, 12, 63, C.cedar, 0, -0.2);
    b.put('slab', x, z - 15, 84, 122, 26, 11, C.jade);
    for (let j = 0; j < Math.min(songs, 8); j++) {
      const dx = ((j % 4) - 1.5) * 23,
        row = Math.floor(j / 4);
      b.put('slab', x + dx, z - 1 + row * 5, 63 - row * 26, 20, 3, 23, j % 2 ? C.ivory : C.mint, 0, -0.2);
      b.put('stud', x + dx, z + 1 + row * 5, 71 - row * 26, 4, 4, 4, C.coral);
    }
    return;
  }
  if (spot.kind !== 'discovery') return;
  const h = found ? 21 : 34 + 3 * Math.sin(t * 2.3 + x);
  b.put('disc', x, z, 4, 43, 43, 8, C.jade);
  b.put('hoop', x, z, 9, 40, 40, 36, found ? C.mint : C.brass);
  if (spot.discovery === 'soundPiece') {
    b.put('prism', x, z, h, 28, 29, 43, found ? C.teal : C.gold, found ? 0 : t * 0.8);
    b.put('hoop', x, z, h, 41, 41, 29, found ? C.mint : C.brass, 0.32, 0.45);
    if (!found) b.put('lit', x + 5, z + 7, h + 6, 6, 6, 9, C.sun);
  } else {
    b.put('slab', x, z, h, 29, 34, 4, found ? C.stone : C.chalk, -0.18, 0.6);
    for (const s of [-1, 1]) b.put('slab', x + s * 2, z + s * 13, h - s * 9, 36, 7, 7, C.honey, -0.18, 0.6);
    b.put('stud', x, z + 3, h + 3, 11, 11, 5, found ? C.mint : C.coral, -0.18, 0.6);
  }
}

export function drawPlay(
  b: LearningBrush,
  def: PlayInstrumentDef,
  pads: readonly PadSite[],
  t: number,
  reduce: boolean,
  pulse: (slot: number) => number,
) {
  const diameter = PAD_RADIUS * 2;
  if (def.ground === 'pool' || def.ground === 'lilies') {
    const d = def.ground === 'pool' ? 301 : 351;
    b.put('disc', def.x, def.y, 1, d, d, 3, C.lake);
    b.put('hoop', def.x, def.y, 3, d, d, 48, C.teal);
  }
  if (def.ground === 'rope' && pads.length) {
    b.line(pads[0].x - 32, def.y - 46, pads.at(-1)!.x + 32, def.y - 46, 33, 5, C.walnut);
  }
  for (const p of pads) {
    const { x, y: z } = p;
    const value = pulse(p.pad);
    const motion = reduce ? 0 : value;
    const accent = value > 0 ? C.sun : C.brass;
    if (def.ground === 'pool') {
      b.put('disc', x, z, 11, diameter, diameter, 18, C.cedar);
      b.put('disc', x, z, 21 - motion * 7, diameter - 7, diameter - 7, 5, value > 0 ? C.sun : C.ivory);
      b.put('hoop', x, z, 23, diameter, diameter, 75, accent);
      for (let j = 0; j < 8; j++) {
        const a = (j * TAU) / 8;
        b.put('stud', x + Math.cos(a) * 40, z + Math.sin(a) * 40, 22, 6, 6, 7, C.gold);
        if (motion > 0) {
          const span = 23 + (1 - motion) * 41;
          const h = 9 + motion * 15 + motion * (1 - motion) * (j % 2 ? 203 : 150);
          b.put('bud', x + Math.cos(a) * span, z + Math.sin(a) * span, h, 9 * motion, 9 * motion, 16 * motion, C.ice);
        }
      }
    } else if (def.ground === 'lilies') {
      const h = 12 - motion * 7;
      b.put('disc', x, z, h, diameter, diameter, 7, value > 0 ? C.mint : C.leaf);
      for (let j = 0; j < 8; j++) {
        const a = (j * TAU) / 8 + p.pad;
        b.line(x, z, x + 37 * Math.cos(a), z + 37 * Math.sin(a), h + 4, j ? 2 : 5, j ? C.moss : C.jade);
      }
      b.put('stud', x, z, h + 5, 13, 13, 7, accent);
    } else if (def.ground === 'rope') {
      b.put('disc', x, z, 6, diameter, diameter, 10, C.cedar);
      b.put('hoop', x, z, 13, diameter, diameter, 63, accent);
      b.put('slab', x, z - 45, 33, 7, 8, 66, C.walnut);
      for (let j = 0; j < 4; j++) {
        const a = (j * TAU) / 4 + t * (0.6 + p.pad * 0.05) + motion * 2;
        b.put(
          'slab',
          x + Math.sin(a) * 16,
          z - 45 - Math.cos(a) * 12,
          65 + Math.cos(a) * 13,
          16,
          33,
          5,
          [C.coral, C.oak, C.teal, C.ice][j],
          a + 0.26,
          0.65,
        );
      }
      b.put('stud', x, z - 45, 65, 15, 15, 14, accent);
    } else if (def.ground === 'slope') {
      const h = 6 + p.pad * 3;
      b.put('slab', x, z, h / 2, diameter, diameter, h, C.walnut);
      b.put('slab', x, z, h + 1 - motion * 4, diameter - 6, diameter - 7, 7, value ? C.sun : C.oak);
      for (const s of [-1, 1]) b.put('beam', x + s * 32, z, h + 6, 4, 75, 3, accent);
      if (value > 0) b.put('beam', x, z + (reduce ? 0 : (value - 0.5) * 70), h + 9, 76, 5, 3, C.mint);
    } else {
      b.put('disc', x, z, 8, diameter, diameter, 12, C.stone);
      b.put('hoop', x, z, 15, diameter, diameter, 63, accent);
      b.put('disc', x, z, 15, 57, 57, 5, C.teal);
      b.put('stud', x, z, 19, 23, 23, 9, C.gold);
    }
    if (value > 0) {
      const wave = diameter + (reduce ? 7 : 40 * (1 - motion));
      b.put('hoop', x, z, 19, wave, wave, 27, C.sun);
      if (def.echo) b.put('hoop', x, z, 20, wave * 0.72, wave * 0.72, 29, C.mint);
    }
  }
}
