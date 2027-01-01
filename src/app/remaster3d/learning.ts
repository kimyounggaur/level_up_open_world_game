// 월드의 입력·판정·소리·저장은 기존 앱이 맡는다. 여기서는 보이는 시설과 반응만 복제한다.
import type * as THREE from 'three';
import { bellCellOf } from '../../domain/bells';
import { plazaLampSite } from '../../domain/discovery';
import { slotBounds } from '../../domain/installation';
import { PAD_VELOCITY, padSitesOf, strikePlan } from '../../domain/play';
import type { StartWorldOptions } from '../../world/start';
import { drawLamp, drawPlay, drawSpot } from './learnDiscovery';
import { LearningBrush } from './learnPrimitives';
import { drawRhythm } from './learnRhythm';
import { drawBells, drawKeys, drawStones, drawTerrace } from './learnStations';

interface Flash {
  id: string;
  slot: number;
  start: number;
  strength: number;
}

const DECAY = 0.45;
export function createLearning(scene: THREE.Scene, opts: StartWorldOptions) {
  const b = new LearningBrush(scene);
  const { bridge } = opts;
  const installations = (opts.installations ?? []).filter((i) => i.slots.length).map((inst) => ({ inst, rect: slotBounds(inst) }));
  const play = (opts.play ?? []).map((def) => ({ def, pads: padSitesOf(def) }));
  const stations = opts.map.stations;
  const spots = opts.spots ?? [];
  const lamps = spots
    .filter((s) => s.discovery === 'soundPiece')
    .map((s, i, all) => ({
      id: s.id,
      ...plazaLampSite(i, all.length),
    }));
  const flashes: Flash[] = [];
  let clock = 0;
  let disposed = false;
  const off = bridge.events.subscribe((event) => {
    if (event.type === 'pad-struck') {
      const p = play.find((item) => item.def.playId === event.playId);
      if (!p) return;
      for (const note of strikePlan(p.def, event.pad)) {
        flashes.push({ id: event.playId, slot: event.pad, start: clock + note.delaySec, strength: note.velocity / PAD_VELOCITY });
      }
    } else if (event.type === 'stepped') {
      const id = event.installationId;
      const map = installations.find((i) => i.inst.installationId === id)?.inst.slotMap;
      if (map?.kind === 'bellTree' && event.entered) {
        const cell = bellCellOf(map, event.slot);
        const tree = bridge.installationViews.get().find((v) => v.installationId === id)?.bells;
        for (const bell of tree?.bells ?? []) {
          if (!bell.muted && bell.tree === cell?.tree) flashes.push({ id, slot: bell.slot, start: clock, strength: 1 });
        }
      } else if (map) flashes.push({ id, slot: event.slot, start: clock, strength: 1 });
    }
  });

  function pulseAt(id: string, slot: number) {
    let value = 0;
    for (const flash of flashes) {
      if (flash.id === id && flash.slot === slot && clock >= flash.start) {
        value = Math.max(value, flash.strength * (1 - (clock - flash.start) / DECAY));
      }
    }
    return value;
  }

  function update(time: number, reduce: boolean) {
    if (disposed) return;
    if (time < clock || time - clock > 1.5) flashes.length = 0;
    clock = time;
    for (let i = flashes.length - 1; i >= 0; i--) if (clock - flashes[i].start >= DECAY) flashes.splice(i, 1);
    const t = reduce ? 0 : time;
    const pos = bridge.position.get();
    const view = bridge.view.get()?.view ?? { x: pos.x - 800, y: pos.y - 600, width: 1600, height: 1200 };
    const mode = bridge.installationMode.get();
    const margin = mode ? 96 : 160;
    const visible = (x: number, y: number, w = 0, h = 0) =>
      x + w >= view.x - margin && x <= view.x + view.width + margin && y + h >= view.y - margin && y <= view.y + view.height + margin;
    b.begin();
    let fieldDrawn = false;
    const views = bridge.installationViews.get();
    for (const { inst, rect } of installations) {
      const id = inst.installationId;
      if (mode ? mode.installationId !== id : !visible(rect.x, rect.y, rect.w, rect.h)) continue;
      const current = views.find((v) => v.installationId === id);
      const pulse = (slot: number) => pulseAt(id, slot);
      switch (inst.slotMap.kind) {
        case 'stageCells':
        case 'orderedPitches':
          drawStones(b, inst, current, bridge.festival.get(), pulse);
          break;
        case 'timelineStones':
          drawRhythm(b, inst, current?.timeline, !!mode, t, reduce, pulse);
          break;
        case 'bellTree':
          drawBells(b, inst, current, t, reduce, pulse);
          break;
        case 'keyBridge':
          drawKeys(b, inst, current?.bridge, reduce, pulse);
          break;
        case 'staffField':
          drawTerrace(b, inst, current?.terrace, !fieldDrawn, !!mode, pulse);
          fieldDrawn = true;
          break;
      }
    }
    if (!mode) {
      const found = bridge.found.get();
      const lanterns = bridge.lanterns.get();
      for (const s of stations) {
        if (visible(s.x, s.y)) drawLamp(b, s.x - 44, s.y - 30, lanterns[s.stationId] ?? 'off', false);
      }
      for (const l of lamps) if (visible(l.x, l.y)) drawLamp(b, l.x, l.y, found.has(l.id) ? 'on' : 'off', true);
      for (const spot of spots) {
        if (visible(spot.x, spot.y)) drawSpot(b, spot, found.has(spot.id), bridge.board.get().length, t);
      }
      for (const p of play) {
        if (!p.pads.some((s) => visible(s.x, s.y))) continue;
        drawPlay(b, p.def, p.pads, t, reduce, (slot) => pulseAt(p.def.playId, slot));
      }
    }
    b.end();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    off();
    flashes.length = 0;
    b.dispose();
  }

  return { update, dispose };
}
