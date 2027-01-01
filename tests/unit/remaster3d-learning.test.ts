import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createLearning } from '@/app/remaster3d/learning';
import { wheelPose } from '@/app/remaster3d/learnRhythm';
import { parseDiscoveryFile, spotsOf } from '@/domain/discovery';
import { parseInstallation } from '@/domain/installation';
import { strikePlan } from '@/domain/play';
import type { StoneMark } from '@/domain/timelineStones';
import { wheelOf } from '@/domain/waterwheel';
import { parseRegion, WorldMap } from '@/domain/world';
import { WorldBridge, type InstallationView } from '@/platform/bridge';
import type { StartWorldOptions } from '@/world/start';
import { quest } from './controller-rig';

const installations = Object.entries(import.meta.glob('/content/installations/*.json', { eager: true, import: 'default' })).map(
  ([name, raw]) => parseInstallation(raw, name).installation!,
);
const files = Object.entries(import.meta.glob('/content/discoveries/*.json', { eager: true, import: 'default' })).map(
  ([name, raw]) => parseDiscoveryFile(raw, name).file!,
);
const regions = Object.entries(import.meta.glob('/content/regions/*.json', { eager: true, import: 'default' })).map(
  ([name, raw]) => parseRegion(raw, name).region!,
);
const play = files.flatMap((f) => f.playInstruments ?? []);
const byCode = (code: string) => installations.find((i) => i.stationCode === code)!;

function setup(all = false) {
  const scene = new THREE.Scene();
  const bridge = new WorldBridge({ x: 4056, y: 3081, facing: 'down' });
  const app = createLearning(scene, {
    bridge,
    installations,
    map: new WorldMap(all ? regions : []),
    spots: all ? spotsOf(files.flatMap((f) => f.items)) : [],
    play,
  } as unknown as StartWorldOptions);
  const root = scene.children[0];
  const batches = () => root.children.filter((c) => c.visible) as THREE.InstancedMesh[];
  const batch = (name: string) => batches().find((m) => m.name === 'Learning/' + name);
  const enter = (stationId: string, view: Partial<InstallationView> = {}) => {
    const { installationId } = byCode(stationId);
    bridge.installationMode.set({ stationId, installationId });
    bridge.installationViews.set([{ installationId, slots: [], ...view }]);
    app.update(0, false);
  };
  const center = (x: number, y: number) =>
    bridge.view.set({
      view: { x: x - 320, y: y - 320, width: 640, height: 640 },
      screen: { width: 640, height: 640 },
    });
  return { scene, bridge, app, batches, batch, enter, center };
}

describe('3D 학습 장치의 읽기 전용 연동', () => {
  it('실제 20개 설치물을 개별 표시하고 인스턴스 수·좌표·해제를 확인한다', () => {
    const { scene, bridge, app, batches, enter, center } = setup(true);
    expect(installations).toHaveLength(20);
    expect(bridge.events.size).toBe(1);
    for (const inst of installations) {
      enter(inst.stationCode);
      expect(batches().length, inst.stationCode).toBeGreaterThan(0);
      expect(batches().length).toBeLessThanOrEqual(13);
      for (const mesh of batches()) {
        expect(mesh.count).toBeLessThanOrEqual(mesh.instanceMatrix.count);
        expect(mesh.instanceMatrix.array.subarray(0, mesh.count * 16).every(Number.isFinite)).toBe(true);
      }
    }
    bridge.installationMode.set(null);
    center(-2000, -2000);
    app.update(1, false);
    expect(batches()).toHaveLength(0);
    app.dispose();
    app.dispose();
    expect(scene.children).toHaveLength(0);
    expect(bridge.events.size).toBe(0);
  });

  it('E4는 두 판본 모두 네 번만 친다. 긴 못·쉼·정지·줄이기·건너뛰기를 구별한다', () => {
    const w = wheelOf(byCode('E4'))!;
    for (const v of Object.values(quest('rhythm.six-eight').variants)) {
      const stones: StoneMark[] = v.score.events.map((e) => ({
        startTick: e.onsetTicks,
        endTick: e.onsetTicks + e.durationTicks,
        kind: 'note',
        name: null,
        midi: null,
        flagged: false,
        playing: false,
        dotted: e.durationTicks === 1440,
      }));
      const pose = (playTick: number | null, reduce = false) => wheelPose(w, { stones, playTick }, reduce);
      expect([0, 720, 1440, 2160, 2880].map((t) => pose(t).turn)).toEqual([0, 90, 180, 270, 360]);
      expect([0, 480, 960, 1440, 1920, 2400].filter((t) => pose(t).strike === 1)).toHaveLength(4);
      expect(pose(1440, true)).toEqual({ turn: 0, dip: 0, strike: 1 });
      expect(pose(null)).toEqual({ turn: 0, dip: 0, strike: 0 });
      expect(pose(2180).strike).toBe(0);
      stones[0].kind = 'rest';
      expect(pose(0).strike).toBe(0);
    }
  });

  it('E3의 세 발판은 320틱마다 정확히 나뉘고 120틱 격자로 반올림하지 않는다', () => {
    const { enter, batch, app } = setup();
    const e3 = byCode('E3').slots[0];
    const stones: StoneMark[] = [0, 320, 640].map((startTick) => ({
      startTick,
      endTick: startTick + 320,
      groupId: 'raft',
      kind: 'note',
      name: null,
      midi: 60,
      flagged: false,
      playing: false,
      dotted: false,
    }));
    enter('E3', {
      timeline: {
        measureTicks: 3840,
        gridTicks: 120,
        beatTicks: 960,
        water: [],
        waterEmphasis: false,
        cursor: null,
        playTick: 480,
        stones,
      },
    });
    const mesh = batch('slab')!;
    const centers = Array.from({ length: 3 }, (_, i) => mesh.instanceMatrix.array[i * 16 + 14] - e3.y);
    expect(centers).toEqual([80, 240, 400]);
    app.dispose();
  });

  it('건반의 한 널만 뒤쪽 축을 중심으로 움직이고 움직임 줄이기에서는 멈춘다', () => {
    const { enter, batch, app, bridge } = setup();
    enter('K1');
    const m = batch('slab')!;
    const before = m.instanceMatrix.array.slice();
    bridge.events.send({ type: 'stepped', installationId: byCode('K1').installationId, slot: 2 });
    app.update(0.1, false);
    const changed = Array.from({ length: m.count }, (_, i) => i).filter((i) =>
      before.slice(i * 16, i * 16 + 16).some((v, j) => v !== m.instanceMatrix.array[i * 16 + j]),
    );
    expect(changed).toEqual([2]); // 맨 앞 인스턴스는 뒤축 공용 받침
    app.update(0.2, true);
    expect(m.instanceMatrix.array).toEqual(before);
    app.dispose();
  });

  it('놀이 5종의 24개 발판에서만 반응하고 메아리는 한 번으로 끝난다', () => {
    const { bridge, app, center, batch } = setup();
    expect(play).toHaveLength(5);
    expect(play.flatMap((item) => item.pads)).toHaveLength(24);
    let clock = 0;
    for (const p of play) {
      center(p.x, p.y);
      for (let pad = 1; pad <= p.pads.length; pad++) {
        clock += 2;
        app.update(clock, false);
        const idle = batch('hoop')?.count ?? 0;
        bridge.events.send({ type: 'pad-struck', playId: p.playId, pad });
        for (const note of strikePlan(p, pad)) {
          app.update(clock + note.delaySec + 0.02, false);
          expect(batch('hoop')!.count).toBeGreaterThan(idle);
        }
        app.update(clock + 1.6, false);
        expect(batch('hoop')?.count ?? 0).toBe(idle);
      }
    }
    expect(bridge.found.get().size).toBe(0);
    expect(bridge.installationViews.get()).toEqual([]);
    app.dispose();
  });

  it('잔치·꽃등·광장 수집등은 복구된 상태만 읽고, 잔치 취소 후 발등불을 지운다', () => {
    const { bridge, app, batch, center } = setup(true);
    center(4056, 3081);
    app.update(0, false);
    const idle = batch('lit')?.count ?? 0;
    bridge.festival.set({ active: true, musicians: ['pulse', 'bass'] });
    app.update(0.1, false);
    expect(batch('lit')!.count).toBe(idle + 2);
    bridge.festival.set({ active: false, musicians: [] });
    app.update(0.2, false);
    expect(batch('lit')?.count ?? 0).toBe(idle);
    bridge.found.set(
      new Set(
        files
          .flatMap((f) => f.items)
          .filter((d) => d.kind === 'soundPiece')
          .map((d) => d.discoveryId),
      ),
    );
    bridge.lanterns.set({ H5: 'flower' });
    app.update(0.3, true);
    expect(batch('lit')!.count).toBeGreaterThan(idle + 2);
    app.dispose();
  });
});
