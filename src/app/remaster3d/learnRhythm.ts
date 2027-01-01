import type { InstallationDef, WorldRect } from '../../domain/installation';
import { laneOf, laneRect, type TimelineView } from '../../domain/timelineStones';
import { tickToDeg, wheelOf, wheelPoint, wheelTurnDeg, type WheelGeometry } from '../../domain/waterwheel';
import { C, type LearningBrush } from './learnPrimitives';

// 시간은 기존 재생기의 마디 틱만 쓴다. 건너뛴 프레임의 타격을 나중에 몰아서 치지 않는다.
export function wheelPose(w: WheelGeometry, tl: Pick<TimelineView, 'stones' | 'playTick'> | undefined, reduce: boolean) {
  const t = tl?.playTick ?? null;
  const turn = reduce ? 0 : wheelTurnDeg(w, t);
  const note = t === null ? undefined : tl?.stones.find((s) => s.kind === 'note' && t >= s.startTick && t < s.endTick);
  const age = t === null || !note ? Infinity : t - note.startTick;
  const strike = age < w.cellTicks / 3 ? 1 - (3 * age) / w.cellTicks : 0;
  return { turn, strike, dip: reduce ? 0 : strike * strike };
}

function wheel(b: LearningBrush, w: WheelGeometry, tl: TimelineView | undefined, reduce: boolean) {
  const { turn, strike, dip } = wheelPose(w, tl, reduce);
  const { cx: x, cy: z, r, hubR, ringIn, ringOut } = w;
  const rad = Math.PI / 180;
  b.put('disc', x, z, 5, 2 * r + 12, 2 * r + 12, 9, C.walnut);
  b.put('disc', x, z, 11, 2 * r, 2 * r, 6, C.ink);
  b.put('disc', x, z, 14, 2 * ringIn, 2 * ringIn, 3, C.jade);
  for (let i = 0; i < w.cells; i++) {
    const start = i * w.cellDeg - turn;
    const middle = start + w.cellDeg / 2;
    const first = i < 3;
    const spoke = wheelPoint(w, start, ringOut * 0.53);
    b.put('slab', spoke.x, spoke.y, 17, 14, ringOut * 0.98, 9, C.honey, start * rad);
    const pin = wheelPoint(w, start, ringOut);
    b.put('stud', pin.x, pin.y, 22, 12, 12, 8, C.brass);
    b.put('rim', x, z, 18, r, r, 10, first ? C.honey : C.teal, start * rad);
    for (let j = -2; j <= 2; j++) {
      const a = middle + j * 10;
      const p = wheelPoint(w, a, (w.rimIn + r) / 2);
      b.put(first ? 'beam' : 'stud', p.x, p.y, 24, first ? 4 : 8, first ? 12 : 8, 3, C.ivory, a * rad);
    }
    const p = wheelPoint(w, middle, (ringIn + ringOut) / 2);
    const from = i * w.cellTicks;
    const current = tl?.playTick != null && tl.playTick >= from && tl.playTick < from + w.cellTicks;
    const focus = tl?.cursor && tl.cursor.startTick <= from && from < tl.cursor.endTick;
    const tag = wheelPoint(w, middle, (hubR + ringIn) / 2);
    b.put('disc', tag.x, tag.y, 19, 42, 42, 6, current ? C.sun : focus ? C.mint : C.oak);
    b.put('hoop', p.x, p.y, 18, 54, 54, 54, focus ? C.mint : C.brass);
    b.put('disc', p.x, p.y, 15, 42, 42, 1, C.walnut);
  }
  for (const s of tl?.stones ?? []) {
    const cells = (s.endTick - s.startTick) / w.cellTicks;
    const start = tickToDeg(w, s.startTick) - turn;
    const rest = s.kind === 'rest';
    const color = s.flagged ? C.coral : s.playing ? C.sun : rest ? C.moss : C.ivory;
    b.put(cells === 1 ? 'peg1' : cells === 2 ? 'peg2' : 'peg3', x, z, 28, r, r, 11, color, start * rad);
    const cap = wheelPoint(w, start + w.cellDeg * 0.115, (ringIn + ringOut) / 2);
    b.put(rest ? 'slab' : 'stud', cap.x, cap.y, 35, 17, rest ? 7 : 17, 7, rest ? C.jade : C.brass, start * rad);
    if (s.dotted) {
      const dot = wheelPoint(w, start + (cells - 0.2) * w.cellDeg, (ringIn + ringOut) / 2);
      b.put('stud', dot.x, dot.y, 36, 10, 10, 8, C.ink);
    }
  }
  b.put('disc', x, z, 23, 2 * hubR, 2 * hubR, 15, C.cedar);
  b.put('hoop', x, z, 32, 1.9 * hubR, 1.9 * hubR, hubR, C.brass);
  b.put('disc', x, z, 33, hubR, hubR, 9, C.honey);
  b.put('stud', x, z, 39, hubR * 0.68, hubR * 0.68, 25, C.gold);
  for (let i = 0; i < 6; i++) {
    const p = wheelPoint(w, i * 60 - turn, hubR * 0.73);
    b.put('stud', p.x, p.y, 32, 9, 9, 6, C.brass);
  }
  // 방망이 축은 항상 12시 방향. 아래쪽 끝이 축을 중심으로 회전해 못을 친다.
  const pivot = z - r - 8;
  const shaft = r - ringOut + 36;
  const pitch = -0.31 + 0.47 * dip;
  const end = pivot + shaft * Math.cos(pitch);
  b.put('disc', x, pivot, 25, 36, 36, 49, C.walnut);
  b.put('slab', x, (pivot + end) / 2, 58 - (Math.sin(pitch) * shaft) / 2, 13, shaft, 12, C.oak, 0, pitch);
  b.put('stud', x, pivot, 65, 16, 16, 11, C.gold);
  b.put('slab', x, end, 58 - shaft * Math.sin(pitch), 51, 28, 26, strike > 0 ? C.sun : C.coral, 0, pitch);
}

export function drawRhythm(
  b: LearningBrush,
  inst: InstallationDef,
  tl: TimelineView | undefined,
  active: boolean,
  time: number,
  reduce: boolean,
  pulse: (slot: number) => number,
) {
  const lane = laneOf(inst);
  if (!lane) return;
  const w = wheelOf(inst);
  if (active && w) wheel(b, w, tl, reduce);
  const vertical = lane.axis === 'y';
  const end = tl?.measureTicks ?? lane.laneTicks;
  const band = (r: WorldRect, height: number, depth: number, color: number, gap = 0) => {
    b.put('beam', r.x + r.w / 2, r.y + r.h / 2, height, r.w - gap, r.h - gap, depth, color);
  };
  const cross = (tick: number, offset: number, height: number, length: number, thickness: number, color: number) => {
    const a = lane.start + tick / lane.ticksPerPx;
    const c = lane.cross + lane.crossSize / 2 + offset;
    b.put('beam', vertical ? c : a, vertical ? a : c, height, vertical ? length : thickness, vertical ? thickness : length, 3, color);
  };
  const frame = laneRect(lane, 0, lane.laneTicks);
  band(frame, 2, 5, C.walnut, -14);
  band(frame, 5, 3, C.lake);
  for (const slot of inst.slots) {
    const t = (slot.slot - 1) * lane.cellTicks;
    if (t >= end) {
      b.put('slab', slot.x + slot.w / 2, slot.y + slot.h / 2, 9, slot.w - 1, slot.h - 1, 15, C.stone);
      continue;
    }
    const beat = t % (tl?.beatTicks ?? 960) === 0;
    cross(t, 0, 7, lane.crossSize + 8, beat ? 5 : 2, beat ? C.brass : C.ice);
    const stepped = pulse(slot.slot) > 0;
    if (stepped) cross(t + lane.cellTicks / 2, 0, 20, lane.crossSize, 5, C.sun);
    for (const edge of [-1, 1]) cross(t + lane.cellTicks / 2, edge * 52, 6, 5, 12, C.gold);
    const ripple = Math.sin(time * 2 + slot.slot);
    cross(t + lane.cellTicks * (0.48 + 0.11 * ripple), 19 * ripple, 7, 24, 2, C.ice);
  }
  if (!tl) return;
  for (const water of tl.water) {
    if (water.flagged || tl.waterEmphasis) band(laneRect(lane, water.from, water.to), 9, 2, water.flagged ? C.coral : C.ice, 7);
  }
  // 320·640틱 뗏목도 120틱 격자와 무관하게 구간 양 끝 좌표를 그대로 쓴다.
  for (const s of tl.stones) {
    const r = laneRect(lane, s.startTick, s.endTick, 2);
    const raft = !!s.groupId;
    const rest = s.kind === 'rest';
    const x = r.x + r.w / 2,
      z = r.y + r.h / 2;
    const lift = raft && !reduce ? Math.sin(time * 2.4) * 1.5 : 0;
    const color = s.flagged ? C.coral : s.playing ? C.sun : rest ? C.moss : raft ? C.oak : C.ivory;
    b.put('slab', x, z, 11 + lift, r.w - 3, r.h - 3, 8, raft ? C.cedar : C.stone);
    band(r, 15 + lift, 4, color, 9);
    for (const t of [s.startTick + 9 * lane.ticksPerPx, s.endTick - 9 * lane.ticksPerPx]) {
      cross(t, 0, 17 + lift, lane.crossSize - 18, 5, rest ? C.jade : raft ? C.honey : C.brass);
    }
    if (raft) {
      for (const off of [-34, 34]) {
        b.put(
          'beam',
          x + (vertical ? off : 0),
          z + (vertical ? 0 : off),
          19 + lift,
          vertical ? 4 : r.w + 4,
          vertical ? r.h + 4 : 4,
          4,
          C.walnut,
        );
      }
    }
    if (rest) {
      for (const side of [-1, 1]) b.put('bud', x + side * 8, z + 14, 18 + lift, 10, 18, 5, C.jade, side * 0.73);
    }
    if (s.dotted) {
      const split = s.startTick + ((s.endTick - s.startTick) * 2) / 3;
      cross(split, 0, 18, lane.crossSize - 16, 3, C.brass);
      const tail = laneRect(lane, split, s.endTick);
      b.put('stud', tail.x + tail.w / 2, tail.y + tail.h / 2, 19, 13, 13, 7, C.ink);
    }
  }
  if (tl.cursor) {
    const { startTick, endTick, ok } = tl.cursor;
    for (const t of [startTick, Math.min(end, endTick)]) cross(t, 0, 23, lane.crossSize + 12, 5, ok ? C.mint : C.coral);
  }
  if (tl.playTick !== null) cross(tl.playTick, 0, 26, lane.crossSize + 20, 5, C.sun);
}
