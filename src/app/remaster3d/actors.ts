// 월드 좌표와 배우의 발점을 일치시킨다. 이동, 대화, 잔치 상태는 기존 월드에서만 읽는다.
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { musicianSpots, stageFloorOf, type MusicianPart } from '../../domain/festival';
import { WALK_SPEED, type Facing } from '../../domain/world';
import { BAR_SEC } from '../../domain/worldsound';
import { WALK_CYCLE_SEC } from '../../world/playerSprite';
import type { StartWorldOptions, WorldHandle } from '../../world/start';

const MODEL: Record<MusicianPart, string> = {
  bed: 'C002',
  melody: 'C003',
  percussion: 'C004',
  bass: 'C005',
  runner: 'C006',
  ornament: 'C007',
  pulse: 'C008',
};
const YAW: Record<Facing, number> = { down: 0, right: Math.PI / 2, up: Math.PI, left: -Math.PI / 2 };
const BEAT_SEC = BAR_SEC / 4;
const CYCLE_PX = WALK_SPEED * WALK_CYCLE_SEC;
type Rect = { x: number; y: number; w: number; h: number };
type Pose = 'idle' | 'walk' | 'talk' | 'strike';

interface Actor {
  source: GLTF;
  root: THREE.Group;
  rig: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  action?: THREE.AnimationAction;
  note?: THREE.Mesh;
  seen: boolean;
}

// 같은 성부의 주민과 무대 악사가 동시에 보여도 각자 다른 자세로 서야 한다.
// 스킨과 뼈만 복제하고 메시, 재질, 클립은 모델 풀의 원본을 공유한다.
function makeActor(key: string, source: GLTF, size: number): Actor {
  const root = new THREE.Group();
  root.name = key;
  const rig = clone(source.scene);
  rig.scale.multiplyScalar(size);
  rig.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      node.castShadow = true;
      // 매 프레임 스킨의 경계 상자를 다시 계산하지 않는다. 발점으로 직접 거른다.
      node.frustumCulled = false;
    }
  });
  root.add(rig);
  return { source, root, rig, mixer: new THREE.AnimationMixer(rig), seen: true };
}

function release(a: Actor) {
  a.root.removeFromParent();
  a.mixer.stopAllAction();
  a.mixer.uncacheRoot(a.rig);
  a.rig.traverse((node) => {
    // 복제된 스켈레톤의 전용 뼈 텍스처만 반납한다.
    if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose();
  });
}

function pose(a: Actor, name: Pose, phase: number) {
  if (a.action?.getClip().name !== name) {
    const clip = THREE.AnimationClip.findByName(a.source.animations, name);
    if (!clip) return;
    a.action?.stop();
    a.action = a.mixer.clipAction(clip).reset().play();
    a.action.paused = true;
  }
  // 가변 프레임 속도나 비동기 로딩에 상관없이, 지정한 동작의 정확한 시점을 샘플링한다.
  a.action.time = phase * a.action.getClip().duration;
  a.mixer.update(0);
}

function noteGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0.03, -0.04);
  shape.lineTo(0.03, 0.21);
  shape.lineTo(0.21, 0.14);
  shape.lineTo(0.21, 0.07);
  shape.lineTo(0.08, 0.11);
  shape.lineTo(0.08, -0.08);
  shape.bezierCurveTo(0.08, -0.2, -0.17, -0.24, -0.17, -0.12);
  shape.bezierCurveTo(-0.17, -0.04, -0.07, 0.0, 0.03, -0.04);
  return new THREE.ShapeGeometry(shape, 8);
}

export function createActors(scene: THREE.Scene, opts: StartWorldOptions, handle: WorldHandle, get: (id: string) => GLTF | undefined) {
  const { bridge } = opts;
  const live = new Map<string, Actor>();
  const stage = opts.installations?.find((i) => i.slotMap.kind === 'stageCells');
  const floor = stageFloorOf(opts.installations ?? []);
  const shadowShape = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
  const shadowInk = new THREE.MeshBasicMaterial({ color: 0x372335, transparent: true, opacity: 0.21, depthWrite: false });
  const noteShape = noteGeometry();
  const noteInk = new THREE.MeshBasicMaterial({ color: 0x40263e, side: THREE.DoubleSide, toneMapped: false });
  let lastX = handle.runtime.player.x;
  let lastY = handle.runtime.player.y;
  let stride = 0;
  let talking: string | null = null;
  let disposed = false;
  const offEvent = bridge.events.subscribe((event) => {
    if (event.type === 'open-resident') talking = event.residentId;
  });
  const offPause = bridge.pause.subscribe((paused) => {
    if (!paused) talking = null;
  });

  function place(rect: Rect, key: string, id: string, x: number, z: number, y: number, yaw: number, size: number) {
    if (x < rect.x - 40 || x > rect.x + rect.w + 40 || z < rect.y - 28 || z > rect.y + rect.h + 105) return;
    const source = get(id);
    if (!source) return;
    let a = live.get(key);
    if (a?.source !== source) {
      if (a) release(a);
      a = makeActor(key, source, size);
      const shadow = new THREE.Mesh(shadowShape, shadowInk);
      shadow.position.y = 0.008;
      shadow.scale.set(size * 0.34, 1, size * 0.22);
      a.root.add(shadow);
      scene.add(a.root);
      live.set(key, a);
    }
    a.seen = true;
    a.root.position.set(x / 32, y / 32, z / 32);
    a.rig.rotation.y = yaw;
    return a;
  }

  function update(time: number, reduce: boolean, rect: Rect) {
    if (disposed) return;
    for (const actor of live.values()) actor.seen = false;
    const mode = bridge.installationMode.get();
    const p = handle.runtime.player;
    const distance = Math.hypot(p.x - lastX, p.y - lastY);
    lastX = p.x;
    lastY = p.y;
    const idle = reduce ? 0 : (time / 3.4) % 1;
    // 연주는 월드의 한 박에 한 동작이다. 이 레이어에서는 소리나 별도 음 사건을 만들지 않는다.
    const strike = reduce ? 0.5 : (time / BEAT_SEC + 0.5) % 1;
    if (!mode) {
      const walking = p.moving && !reduce && !handle.runtime.paused;
      stride = walking ? (stride + distance / CYCLE_PX) % 1 : 0;
      let height = 0;
      if (floor && p.x >= floor.x0 - 14 && p.x <= floor.x1 + 14 && p.y >= floor.y0 - 64 && p.y <= floor.y0 + 144) {
        height = stage?.slots.some((s) => p.x >= s.x && p.x < s.x + s.w && p.y >= s.y && p.y < s.y + s.h) ? 23 : 8;
      }
      const player = place(rect, 'player', 'C001', p.x, p.y, height, YAW[p.facing], 1.42);
      if (player) pose(player, walking ? 'walk' : 'idle', walking ? stride : idle);
      const playing = bridge.residents.get();
      for (const resident of opts.residents ?? []) {
        const { residentId, part, x, y } = resident;
        const active = playing.includes(residentId);
        const talk = talking === residentId && handle.runtime.paused && !reduce;
        const a = place(rect, residentId, MODEL[part], x, y, 0, talk ? Math.atan2(p.x - x, p.y - y) : 0, 1.3);
        if (!a) continue;
        if (active && !a.note) {
          a.note = new THREE.Mesh(noteShape, noteInk);
          a.note.position.set(-0.46, 2.5, 0);
          a.note.rotation.x = -Math.PI / 4;
          a.root.add(a.note);
        }
        if (a.note) a.note.visible = active;
        if (talk) pose(a, 'talk', (time / 1.02) % 1);
        else pose(a, active ? 'strike' : 'idle', active ? strike : idle);
      }
    }
    const festival = bridge.festival.get();
    if (floor && festival.active && (!mode || mode.installationId === stage?.installationId)) {
      const spots = musicianSpots(floor, festival.musicians.length);
      festival.musicians.forEach((part, i) => {
        const { x, y } = spots[i];
        // learnStations의 무대 마룻장 중심은 6 px이고 두께는 4 px이다.
        const a = place(rect, 'stage.' + part, MODEL[part], x, y, 8, 0, 1.23);
        if (a) pose(a, 'strike', strike);
      });
    }
    for (const [key, a] of live) {
      if (a.seen) continue;
      release(a);
      live.delete(key);
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    offEvent();
    offPause();
    for (const a of live.values()) release(a);
    live.clear();
    shadowShape.dispose();
    shadowInk.dispose();
    noteShape.dispose();
    noteInk.dispose();
  }
  return {
    update,
    dispose,
    talking: () => !!talking,
    onStage: () => [...live.keys()].filter((key) => key.startsWith('stage.')).length,
  };
}
