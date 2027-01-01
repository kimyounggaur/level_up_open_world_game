import { bellCellOf } from '../../domain/bells';
import { musicianSpots, stageFloorOf } from '../../domain/festival';
import type { InstallationDef } from '../../domain/installation';
import {
  bridgeBounds,
  FLAG_CLOTH_H,
  FLAG_CLOTH_W,
  FLAG_POLE_H,
  flagPoleOf,
  flagRackSpotOf,
  flagStackOf,
  isBlackRect,
  stakeTopOf,
  tagBoxOf,
  type KeyBridgeView,
} from '../../domain/keyBridge';
import { terraceColumnX, terraceFieldWalls, terraceLedgerSteps, terraceYOfStep, type TerraceView } from '../../domain/terrace';
import type { FestivalWorld, InstallationView } from '../../platform/bridge';
import { C, TAU, type LearningBrush } from './learnPrimitives';

type Pulse = (slot: number) => number;
function marker(selected: boolean, flagged: boolean, fallback: number) {
  return flagged ? C.coral : selected ? C.mint : fallback;
}

export function drawStones(
  b: LearningBrush,
  inst: InstallationDef,
  view: InstallationView | undefined,
  festival: FestivalWorld,
  pulse: Pulse,
) {
  const stage = inst.slotMap.kind === 'stageCells';
  const floor = stage ? stageFloorOf([inst]) : null;
  if (floor) {
    const cx = (floor.x0 + floor.x1) / 2;
    const width = floor.x1 - floor.x0 + 28;
    b.put('slab', cx, floor.y0 + 40, 2, width, 212, 7, C.walnut);
    for (let i = 0; i < 12; i++)
      b.put('beam', cx + ((i - 5.5) * width) / 12, floor.y0 + 40, 6, width / 12 - 1, 208, 4, i % 3 ? C.cedar : C.honey);
    for (const side of [-1, 1]) {
      b.put('beam', cx + side * (width / 2 - 6), floor.y0 + 40, 9, 6, 204, 4, C.brass);
      b.put('stud', cx + side * (width / 2 - 6), floor.y0 - 54, 14, 17, 17, 11, C.gold);
    }
    if (festival.active) {
      for (const s of musicianSpots(floor, festival.musicians.length)) {
        b.put('hoop', s.x, s.y, 10, 42, 30, 36, C.gold);
        b.put('lit', s.x, s.y + 14, 11, 11, 7, 5, C.sun);
      }
    }
  }
  const compare = view?.slots.some((m) => m.playing) ?? false;
  for (const r of inst.slots) {
    const mark = view?.slots.find((m) => m.slot === r.slot);
    const x = r.x + r.w / 2,
      z = r.y + r.h / 2;
    const active = mark?.playing || pulse(r.slot) > 0;
    const inset = mark?.fill === 'unused';
    const rim = marker(!!mark?.selected, !!mark?.flagged, active ? C.sun : inset ? C.ink : C.brass);
    const h = stage ? 12 : 6;
    b.put('slab', x, z, h, r.w, r.h, 10, stage ? C.walnut : C.stone);
    b.put('slab', x, z, h + 5, r.w - 3, r.h - 3, 5, rim);
    const color = stage
      ? inset
        ? C.walnut
        : mark?.fill === 'full'
          ? C.mint
          : mark?.fill === 'partial'
            ? C.honey
            : C.oak
      : mark?.name
        ? C.chalk
        : C.ivory;
    b.put('slab', x, z, h + 8, r.w - 11, r.h - 11, 6, color);
    for (const side of [-1, 1]) {
      const edge = z + side * (r.h / 2 - 9);
      b.put(active ? 'lit' : 'stud', x, edge, h + 11, r.w * 0.56, 5, 3, rim);
      if (!stage) {
        b.put('slab', x + side * (r.w / 2 - 4), z, 9, 7, r.h * 0.72, 10, C.cedar);
        b.put('beam', x + side * (r.w / 2 - 4), z, 14, 5, r.h * 0.47, 3, rim);
      }
    }
    if (stage || !mark?.name) continue;
    const alteration = mark.name.includes('♯') ? 1 : mark.name.includes('♭') ? -1 : 0;
    const plateZ = z + r.h / 2 - 29 - (inst.stationCode === 'S2' ? alteration * 8 : 0);
    b.put('slab', x, plateZ, h + 12, 34, 12, 3, alteration ? C.brass : C.oak);
    if (!compare) continue;
    if (inst.stationCode === 'S3') {
      const n = ((r.slot - 1) % 5) + 2;
      for (let i = 0; i < n; i++) {
        const a = (i * TAU) / n;
        b.put('bud', x + 9 * Math.sin(a), z - 40 - 9 * Math.cos(a), h + 12, 6, 12, 3, C.teal, a);
      }
      if (r.slot === 6) b.put('hoop', x, z - 40, h + 12, 38, 38, 36, C.brass);
    } else {
      const prev = view?.slots.find((m) => m.slot === r.slot - 1);
      if (prev?.midi == null || mark.midi == null) continue;
      const steps = Math.min(6, Math.abs(prev.midi - mark.midi));
      for (let j = 0; j < steps; j++) b.put('beam', x - 29, z + 5 * j, h + 12, 8, 2, 2, C.ink);
    }
  }
}

export function drawTerrace(
  b: LearningBrush,
  inst: InstallationDef,
  tl: TerraceView | undefined,
  walls: boolean,
  active: boolean,
  pulse: Pulse,
) {
  const map = inst.slotMap;
  if (map.kind !== 'staffField') return;
  const x0 = inst.slots[0].x;
  const x1 = inst.slots.at(-1)!.x + inst.slots.at(-1)!.w;
  if (walls) {
    for (const wall of terraceFieldWalls(active ? map.clefs : ['treble', 'bass'])) {
      const z = terraceYOfStep(map, wall.step);
      const middle = wall.kind === 'middle';
      if (!middle) b.put('beam', (x0 + x1) / 2, z, 3, x1 - x0 + 20, 16, 6, C.ink);
      const blocks = middle ? 28 : 12;
      const d = (x1 - x0 + 20) / blocks;
      for (let i = 0; i < blocks; i++)
        b.put(
          'slab',
          x0 - 10 + d * (i + 0.5),
          z,
          7,
          middle ? d * 0.52 : d - 2,
          middle ? 7 : 12,
          7,
          middle ? C.oak : i % 3 ? C.stone : C.ivory,
        );
    }
    if (!active || map.clefs.includes('bass')) {
      const z = terraceYOfStep(map, -4); // F3
      for (const side of [-1, 1]) b.put('stud', x0 - 22, z + side * 22, 10, 14, 14, 11, C.brass);
    }
  }
  if (!tl) return;
  const level = new Map<number, number>();
  for (const col of tl.columns) {
    const x = terraceColumnX(inst, col.column);
    if (x === null) continue;
    const selected = col.draft === tl.cursor;
    if (selected && tl.cursorStep !== null) {
      b.put('hoop', x, terraceYOfStep(map, tl.cursorStep), 20, 74, 57, 47, C.mint);
    }
    if (col.step === null) continue;
    const z = terraceYOfStep(map, col.step);
    const lit = col.playing || pulse(col.column) > 0;
    const tint = marker(selected, col.flagged, lit ? C.sun : C.brass);
    for (const step of terraceLedgerSteps(col.clef, col.step)) {
      b.put('slab', x, terraceYOfStep(map, step), 11, 89, 13, 7, C.ivory);
    }
    if (map.clefs.length === 2) {
      const prev = level.get(col.step);
      if (prev !== undefined) {
        for (let p = prev + 32; p < x - 28; p += 17) b.put('beam', p, z, 15, 10, 3, 3, C.gold);
      }
      level.set(col.step, x);
    }
    b.put('disc', x, z, 16, 60, 43, 9, C.walnut);
    b.put('hoop', x, z, 23, 57, 41, 65, tint);
    b.put(lit ? 'lit' : 'bud', x, z, 22, 48, 33, 24, col.flagged ? C.coral : lit ? C.sun : C.oak);
    for (const side of [-1, 1]) b.put('beam', x + side * 12, z, 33, 2, 24, 2, C.brass);
    if (col.accidental) b.put('slab', x - 39, z, 21, 16, 32, 6, C.oak);
  }
}

export function drawBells(
  b: LearningBrush,
  inst: InstallationDef,
  view: InstallationView | undefined,
  time: number,
  reduce: boolean,
  pulse: Pulse,
) {
  const map = inst.slotMap;
  if (map.kind !== 'bellTree') return;
  const tree = view?.bells;
  for (const r of inst.slots) {
    const cell = bellCellOf(map, r.slot);
    if (!cell) continue;
    const x = r.x + r.w / 2,
      z = r.y + r.h / 2;
    const enabled = !tree || tree.usable.includes(cell.octave);
    const chosen = tree?.cursor === cell.draft && tree.cursorOctave === cell.octave;
    const mark = tree?.bells.find((m) => m.slot === r.slot);
    if (cell.column === 0) {
      const width = map.columns * r.w;
      b.put('slab', r.x + width / 2, r.y + 3, 12, width + 18, 13, 13, enabled ? C.cedar : C.walnut);
      if (cell.row === 0) {
        const length = r.h * map.octaves.length;
        for (const side of [-1, 1]) {
          const bx = r.x + width / 2 + side * (width / 2 + 9);
          b.put('slab', bx, r.y + length / 2, 11, 22, length + 20, 18, C.walnut);
          for (const dir of [-1, 1]) b.put('bud', bx + dir * 12, r.y - 8, 22, 20, 47, 14, C.leaf, dir * 0.68);
          b.put('stud', bx, r.y + length, 21, 21, 21, 14, C.brass);
        }
        const lit = tree?.bells.some((m) => m.tree === cell.tree && !m.muted && m.playing);
        b.put('beam', r.x + width / 2, r.y + length, 6, width, 9, 8, lit ? C.sun : C.brass);
      }
    }
    b.put('beam', x, r.y + 12, 16, 4, 20, 4, enabled ? C.oak : C.ink);
    b.put('hoop', x, z - 10, 18, 28, 28, 42, chosen ? C.mint : enabled ? C.brass : C.ink);
    if (!mark) continue;
    const energy = mark.muted ? 0 : mark.playing ? 1 : pulse(r.slot);
    const angle = reduce ? 0 : energy * Math.sin(time * 22) * 0.18;
    const tint = marker(chosen, mark.flagged, energy > 0 ? C.sun : mark.muted ? C.stone : C.gold);
    const bodyX = x - 23 * Math.sin(angle);
    const bodyZ = z - 17 + 23 * Math.cos(angle);
    b.put('beam', x - 5, z - 20 - (cell.row * r.h) / 2, 12, 3, cell.row * r.h + 18, 3, C.oak);
    b.put('bell', bodyX, bodyZ, 34, 45, 40, 45, tint, angle, -1.28);
    b.put('stud', x - 47 * Math.sin(angle), z - 17 + 47 * Math.cos(angle), 28, 12, 12, 12, C.walnut);
    if (mark.muted) b.put('slab', x, z + 15, 53, 47, 20, 9, C.plum);
    if (mark.lowest && !mark.muted) {
      for (const sign of [-1, 1]) b.put('bud', x + sign * 6, z - 22, 50, 10, 22, 9, C.coral, sign * 0.91);
    }
    if (/[♯♭]/u.test(mark.name)) b.put('slab', x + 25, z, 46, 14, 29, 5, C.oak);
  }
}

export function drawKeys(b: LearningBrush, inst: InstallationDef, kb: KeyBridgeView | undefined, reduce: boolean, pulse: Pulse) {
  const frame = bridgeBounds(inst);
  const rect = (slot: number) => inst.slots.find((s) => s.slot === slot);
  const back = inst.slots[0].y;
  b.put('slab', frame.x + frame.w / 2, back - 3, 10, frame.w + 14, 25, 21, C.walnut);
  for (const r of inst.slots) {
    const black = isBlackRect(r);
    const x = r.x + r.w / 2;
    const down = kb?.playing.includes(r.slot) ? 1 : pulse(r.slot);
    const pitch = reduce ? 0 : down * (black ? 0.055 : 0.038);
    const h = black ? 32 : 14;
    // 힌지에서 거리를 따라 회전한다. 검은 널이 끝까지 눌려도 흰 널 위에 남는다.
    const at = (d: number) => ({ z: r.y + Math.cos(pitch) * d, y: h - Math.sin(pitch) * d });
    const center = at(r.h / 2);
    const tip = at(r.h - 14);
    const tint = kb?.cursor === r.slot ? C.teal : down > 0 ? C.gold : black ? C.ink : C.ivory;
    b.put('slab', x, center.z, center.y, r.w - 3, r.h - 2, 15, tint, 0, pitch);
    b.put('beam', x, tip.z, tip.y + 8, r.w - 12, 5, 3, down > 0 ? C.sun : C.brass, 0, pitch);
    b.put('stud', x, r.y + 7, h + 8, 15, 12, 7, C.brass);
  }
  if (!kb) return;
  for (const tag of kb.tags) {
    const r = rect(tag.plank);
    if (!r) continue;
    const p = tagBoxOf(r, tag.side);
    const x = p.x + p.w / 2;
    b.line(x, r.y, x, p.y + p.h / 2, 15, 3, C.brass);
    b.put('slab', x, p.y + p.h / 2, 25, p.w - 3, p.h - 3, 8, marker(tag.selected, tag.flagged, tag.text ? C.oak : C.stone));
  }
  for (const rope of kb.ropes) {
    const from = rect(rope.from),
      to = rope.to === null ? undefined : rect(rope.to);
    if (!from) continue;
    const a = stakeTopOf(from);
    const color = marker(rope.selected, rope.flagged, C.oak);
    b.line(a.x, from.y, a.x, a.y, 26, 7, C.walnut);
    b.put('slab', a.x, a.y, 32, 17, 17, 14, color);
    if (!to) continue;
    const c = stakeTopOf(to);
    b.line(c.x, to.y, c.x, c.y, 26, 7, C.walnut);
    b.put('stud', c.x, c.y, 37, 19, 19, 17, color);
    const sag = Math.min(26, Math.abs(c.x - a.x) * 0.12);
    const y = (t: number) => a.y + (c.y - a.y) * t + 4 * t * (1 - t) * sag;
    for (let i = 0; i < 8; i++)
      b.line(a.x + ((c.x - a.x) * i) / 8, y(i / 8), a.x + ((c.x - a.x) * (i + 1)) / 8, y((i + 1) / 8), 33, 5, color);
  }
  for (const flag of kb.flags) {
    const r = flag.plank === null ? undefined : rect(flag.plank);
    const rack = flagRackSpotOf(frame, kb.flags.length, flag.order);
    const { base, top } = r ? flagPoleOf(r, flagStackOf(kb.flags, flag)) : { base: rack, top: { x: rack.x, y: rack.y - FLAG_POLE_H } };
    b.line(base.x, base.y, top.x, top.y, 45, 5, C.brass);
    b.put(
      'slab',
      top.x + FLAG_CLOTH_W / 2,
      top.y + FLAG_CLOTH_H / 2,
      47,
      FLAG_CLOTH_W,
      FLAG_CLOTH_H,
      5,
      marker(flag.selected, flag.flagged, C.honey),
    );
    b.put('stud', top.x, top.y, 49, 8, 8, 8, C.gold);
  }
}
