// 월드의 충돌, 텍스트, 음악 시계는 그대로 두고 166개 사물과 11개 코드 배치를 표시한다.
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { wheelTurnDeg } from '../../domain/waterwheel';
import type { ViewRect } from '../../world/chunks';
import { WORLD_OBJECTS } from '../../world/generated/worldData';
import type { StartWorldOptions, WorldHandle } from '../../world/start';
import { BUILDING_ART_PLACEMENTS, EXTRA_ART_PLACEMENTS, objectArtwork, type ArtPlacement } from '../../world/remaster';
import { C, LearningBrush, TAU } from './learnPrimitives';

const MODEL = {
  'bld-h1-pitch-workshop': 'B001',
  'bld-h2-rhythm-workshop': 'B002',
  'bld-h3-harmony-workshop': 'B003',
  'bld-ensemble-stage': 'B004',
  'lm-scale-trail-gazebo': 'B005',
  'lm-staff-hill-windvane': 'L001',
  'lm-key-marsh-tuning-tower': 'L002',
  'lm-bell-grove-echo-wall': 'L003',
  'lm-beat-river-waterwheel-shell': 'L004',
  'lm-bell-grove-bell-tower-shell': 'L005',
  'prop-village-tree': 'P001',
  'prop-bell-grove-tree': 'P002',
  'prop-limestone-rock': 'P003',
  'prop-wayfinding-sign': 'P004',
  'prop-stone-footbridge': 'P005',
  'prop-brass-lantern': 'P006',
} as const;
type Model = (typeof MODEL)[keyof typeof MODEL] | 'ENV09' | 'ENV10' | 'ENV11';
export interface Place extends ViewRect {
  id: string;
  model: Model;
  rotation: number;
  label?: string;
  stem?: 'up' | 'down';
  // 이동·속도에 관계없이 같은 지역에 돌아오면 같은 수관이 자란다.
  variation: number;
}
function fraction(key: string) {
  let hash = 2166136261;
  for (const c of key) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  return (hash >>> 0) / 4294967296;
}
function artwork(id: string, p: ArtPlacement): Place {
  const model = MODEL[p.asset as keyof typeof MODEL];
  const tree = model === 'P001' || model === 'P002';
  const bearing = fraction(id + '.yaw');
  // 보행교의 65px 보정은 remasterLayer의 2D 배치와 마찬가지로 한 번만 적용한다.
  return {
    id,
    model,
    x: p.x,
    y: p.y - (model === 'P005' ? 65 : 0),
    w: p.w,
    h: p.h,
    label: p.label,
    variation: fraction(id + '.crown'),
    rotation: p.rotation ?? (tree ? bearing * TAU : model === 'P003' ? bearing * 1.2 - 0.6 : 0),
  };
}
export const places: readonly Place[] = [
  ...WORLD_OBJECTS.map((ob): Place => {
    const p = objectArtwork(ob);
    if (p) return artwork(ob.id, p);
    const { id, x, y, w, h, file } = ob;
    const base = { id, x, y, w, h, rotation: 0, variation: fraction(id) };
    if (id.startsWith('waysign-')) return { ...base, model: 'ENV09' };
    if (file.includes('scarecrow-')) return { ...base, model: 'ENV10', stem: file.includes('scarecrow-up') ? 'up' : 'down' };
    if (file.includes('field-rope')) return { ...base, model: 'ENV11' };
    throw new Error('Missing 3D placement for ' + id);
  }),
  ...[...BUILDING_ART_PLACEMENTS, ...EXTRA_ART_PLACEMENTS].map((p) => artwork(p.asset + '.' + p.x + '.' + p.y, p)),
];

function fieldProp(b: LearningBrush, p: Place) {
  const { x, y } = p;
  if (p.model === 'ENV09') {
    // 번호 없는 길 표지. 안내판의 굽은 세 줄은 같은 지역의 지도 그림에서 가져왔다.
    b.put('slab', x, y, 47, 11, 12, 94, C.cedar);
    b.put('slab', x, y + 3, 87, 95, 11, 51, C.walnut);
    b.put('slab', x, y + 10, 87, 86, 4, 43, C.oak);
    for (let i = -1; i <= 1; i++) {
      for (let j = 0; j < 6; j++) {
        b.put('beam', x - 25 + j * 10, y + 12, 85 + 9 * i + (j % 2) * 2, 10, 2, 2, C.walnut);
      }
    }
  } else if (p.model === 'ENV10') {
    // 머리를 음높이 좌표에 맞추기 위해 카메라에서 위로 투영되는 길이를 보정한다.
    const dir = p.stem === 'up' ? 1 : -1;
    const z = y + 13;
    b.put('slab', x + 28 * dir, z - 59 * dir, 7, 8, 126, 8, C.cedar);
    b.put('bud', x + 28 * dir, z - 117 * dir, 8, 19, 19, 14, C.chalk);
    for (let i = -3; i <= 3; i++) b.put('beam', x + i * 6, z + 19, 12, 2, 20, 2, C.oak, -0.1 * i);
    b.put('bud', x, z, 16, 62, 43, 31, C.ivory, -0.26);
    for (const side of [-1, 1]) {
      b.put('bud', x + side * 8, z + 10, 29, 6, 6, 6, C.ink);
      b.put('bud', x + side * 14, z + 15, 23, 6, 4, 5, C.coral);
      b.put('beam', x + side * 3, z + 17, 24, 7, 2, 3, C.walnut, -0.22 * side);
    }
    b.put('bud', x - 2, z - 13, 25, 54, 23, 8, C.honey, -0.13);
    b.put('bud', x - 3, z - 17, 32, 37, 16, 18, C.oak);
    b.put('slab', x - 2, z - 10, 32, 39, 5, 5, C.coral, -0.13);
  } else {
    // 관찰용 기준선은 양끝 말뚝의 높이에서 수평을 유지한다.
    b.put('beam', x, y + 7, 9, 660, 6, 6, C.honey);
    for (const s of [-1, 1]) {
      b.put('slab', x + s * 330, y + 7, 11, 13, 18, 22, C.walnut);
      b.put('disc', x + s * 330, y + 7, 23, 13, 13, 3, C.oak);
    }
    for (let a = -320; a <= 320; a += 10) b.put('beam', x + a, y + 7, 12, 2, 7, 1, C.cedar, -0.59);
  }
}

function pose(obj: THREE.Object3D, p: Place, bounds: THREE.Box3) {
  const span = bounds.getSize(new THREE.Vector3());
  const width = p.w / 32;
  const scale = width / span.x;
  obj.rotation.y = -p.rotation;
  obj.scale.setScalar(scale);
  obj.position.set(p.x / 32, 0, p.y / 32);
  if (p.model === 'P001' || p.model === 'P002') {
    obj.scale.y *= 0.945 + p.variation * 0.163;
    obj.scale.z *= 1.07 - p.variation * 0.14;
  } else if (p.model === 'P005') {
    obj.scale.z = p.h / (32 * span.z);
  } else if (p.model === 'P004') {
    // Keep the raised face under the existing Phaser station label at y - 52.
    obj.scale.y *= 1.28;
    obj.position.z -= 0.48;
  } else if (p.model === 'B004') {
    // The eight interactive cells and player feet belong to the existing stage.
    // Leave the deck beneath the 8 px playing surface and the canopy above it.
    obj.scale.z *= 0.63;
    obj.position.y = 3 / 32 - 0.677 * scale;
    obj.position.z -= 98 / 32;
  } else if (p.model.startsWith('B')) {
    // Workshops retain the 66px gap between their front steps and H1–H3.
    obj.position.z -= bounds.max.z * scale;
  } else if (p.model === 'L001' || p.model === 'L002' || p.model === 'L005' || p.model === 'P006') {
    obj.scale.setScalar(Math.min(scale, (p.h * 1.16) / (32 * span.y)));
    obj.position.z -= (p.model === 'L001' ? 0.127 : bounds.max.z) * obj.scale.z;
  }
  obj.updateMatrix();
}

interface BatchPart {
  mesh: THREE.InstancedMesh;
  local: THREE.Matrix4;
  crown: boolean;
}
interface Batch {
  source: GLTF;
  bounds: THREE.Box3;
  parts: BatchPart[];
}
function makeBatch(scene: THREE.Scene, source: GLTF, model: Model): Batch {
  const parts: BatchPart[] = [];
  const capacity = places.filter((p) => p.model === model).length;
  source.scene.updateMatrixWorld(true);
  source.scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const mesh = new THREE.InstancedMesh(node.geometry, node.material, capacity);
    mesh.name = model + '/' + node.name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    let crown = false;
    for (let a: THREE.Object3D | null = node; a; a = a.parent) {
      if (a.name === 'leaves' || a.name.startsWith('ornament_')) crown = true;
    }
    parts.push({ mesh, local: node.matrixWorld.clone(), crown });
    scene.add(mesh);
  });
  return { source, bounds: new THREE.Box3().setFromObject(source.scene), parts };
}
function dropBatch(batch: Batch) {
  for (const { mesh } of batch.parts) {
    mesh.removeFromParent();
    mesh.dispose(); // Only instance buffers. Geometry and materials belong to ModelPool.
  }
}

interface Prop {
  source: GLTF;
  root: THREE.Group;
  parts: Map<string, THREE.Object3D>;
  seen: boolean;
  sounding?: string;
  onset?: number;
}

// 물받이가 수면을 빠져나오는 각도에서만 물방울을 낸다. 학습 고리와 무관한 장식이다.
function splash(brush: LearningBrush, p: Place, prop: Prop, angle: number, reduce: boolean) {
  const rotor = prop.parts.get('rotor'),
    water = prop.parts.get('waterline'),
    edge = prop.parts.get('drip_edge');
  if (!rotor || !water || !edge) return;
  const unit = prop.root.scale.y * 32;
  const radius = Math.abs(edge.position.y);
  const depth = rotor.position.y - water.position.y;
  if (radius <= depth || depth <= 0) return;
  const surface = water.position.y * unit;
  brush.put('disc', p.x, p.y, surface * 0.5, unit * 5.26, unit * 1.96, surface, C.lake);
  const crossing = Math.acos(depth / radius);
  const step = TAU / 20;
  const phase = ((((angle - crossing) % step) + step) % step) / step;
  const point = p.x + unit * radius * Math.sin(crossing);
  const ripple = reduce ? 0.32 : phase;
  brush.put('hoop', point, p.y, surface + 0.4, 7 + 25 * ripple, 6 + 16 * ripple, 13, C.ice);
  if (reduce || phase > 0.53) return;
  for (let j = -1; j <= 1; j++) {
    const u = phase / (0.53 - 0.07 * Math.abs(j));
    if (u > 1) continue;
    brush.put('bud', point + (16 + j * 4) * u, p.y + j * (4 + u * 5), surface + 4 * u * (1 - u) * (j ? 7 : 12), 3, 3, 5, C.ice);
  }
}

function makeProp(scene: THREE.Scene, p: Place, source: GLTF): Prop {
  const root = new THREE.Group();
  root.name = p.id;
  const body = source.scene.clone();
  const parts = new Map<string, THREE.Object3D>();
  body.traverse((node) => {
    if (node.name) parts.set(node.name, node);
  });
  if (p.model === 'L004') {
    // The six-cell lesson has its own input-driven ring. Never display sample pegs in play.
    for (const key of ['beat_ring', 'mallet_pivot']) {
      const child = parts.get(key);
      if (child) child.visible = false;
    }
  }
  pose(root, p, new THREE.Box3().setFromObject(body));
  if (p.model === 'L003') {
    // Match the wall's five keys to the five floor pads at 104px intervals.
    for (let i = 1; i <= 5; i++) {
      const key = parts.get('pad_0' + i);
      if (key) key.position.x = ((i - 3) * p.w) / (5 * 32 * root.scale.x);
    }
  }
  root.add(body);
  scene.add(root);
  return { source, root, parts, seen: true };
}

export function createPlaces(scene: THREE.Scene, opts: StartWorldOptions, handle: WorldHandle, get: (id: string) => GLTF | undefined) {
  const brush = new LearningBrush(scene);
  const singles = new Map<string, Prop>();
  const batches = new Map<Model, Batch>();
  const drawn = new Set<Model>();
  const temp = new THREE.Object3D();
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();
  const shadow = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x402b28, transparent: true, opacity: 0.16, depthWrite: false }),
    places.length,
  );
  shadow.name = 'Place contact shadows';
  shadow.frustumCulled = false;
  shadow.count = 0;
  scene.add(shadow);
  let clock = 0,
    disposed = false;
  const struck = [-Infinity, -Infinity, -Infinity, -Infinity, -Infinity];
  const off = opts.bridge.events.subscribe((e) => {
    if (e.type === 'pad-struck' && e.playId === 'play.bell-grove.echo-wall' && e.pad >= 1 && e.pad <= 5) struck[e.pad - 1] = clock;
  });

  function update(time: number, reduce: boolean, rect: ViewRect) {
    if (disposed) return;
    const t = reduce ? 0 : time;
    clock = time;
    const player = handle.runtime.player;
    const views = opts.bridge.installationViews.get();
    const studying = !!opts.bridge.installationMode.get();
    brush.begin();
    drawn.clear();
    shadow.count = 0;
    for (const s of singles.values()) s.seen = false;
    for (const batch of batches.values()) for (const { mesh } of batch.parts) mesh.count = 0;
    for (const p of places) {
      if (studying) break;
      const half = (p.model === 'P005' ? p.h : p.w) * 0.59;
      if (p.x + half < rect.x || p.x - half > rect.x + rect.w || p.y - p.h * 1.64 > rect.y + rect.h || p.y + p.h * 0.85 < rect.y) continue;
      if (p.model.startsWith('ENV')) {
        fieldProp(brush, p);
        continue;
      }
      const source = get(p.model);
      if (!source) continue;
      const tree = p.model === 'P001' || p.model === 'P002';
      const overlaps = Math.abs(player.x - p.x) < p.w * 0.45 && player.y < p.y + p.h * 0.14 && player.y > p.y - p.h * 1.22;
      if (tree || p.model === 'P004') {
        let batch = batches.get(p.model);
        if (batch?.source !== source) {
          if (batch) dropBatch(batch);
          batch = makeBatch(scene, source, p.model);
          batches.set(p.model, batch);
        }
        drawn.add(p.model);
        pose(temp, p, batch.bounds);
        for (const { mesh, local, crown } of batch.parts) {
          if (crown && overlaps) continue;
          const index = mesh.count++;
          mesh.setMatrixAt(index, matrix.multiplyMatrices(temp.matrix, local));
          if (crown) mesh.setColorAt(index, tint.setRGB(0.84 + p.variation * 0.16, 0.94 + p.variation * 0.06, 1 - p.variation * 0.17));
        }
      } else {
        let prop = singles.get(p.id);
        if (prop?.source !== source) {
          prop?.root.removeFromParent();
          prop = makeProp(scene, p, source);
          singles.set(p.id, prop);
        }
        prop.seen = true;
        const { parts } = prop;
        const roof = parts.get('roof') ?? parts.get('canopy');
        // Keep the canopy when approaching the interaction point south of the stage.
        if (roof) roof.visible = !overlaps || player.y > p.y - p.h * 0.24;
        if (p.model === 'L001') {
          const vane = parts.get('vane');
          if (vane) vane.rotation.y = Math.sin(t * 0.53) * 0.41;
        } else if (p.model === 'L003') {
          for (let i = 0; i < 5; i++) {
            const pad = parts.get('pad_0' + (i + 1));
            const elapsed = time - struck[i];
            if (pad) pad.position.y = 0.214 - (reduce || elapsed < 0 ? 0 : 0.105 * Math.max(0, 1 - elapsed / 0.24));
          }
        } else if (p.model === 'L004') {
          const timeline = views.find((v) => v.installationId === 'inst.beat-river.waterwheel')?.timeline;
          const rotor = parts.get('rotor');
          if (rotor) {
            rotor.rotation.z = reduce
              ? 0
              : timeline?.playTick != null && timeline.measureTicks > 0
                ? (wheelTurnDeg({ turnTicks: timeline.measureTicks }, timeline.playTick) * TAU) / 360
                : t * 0.22;
            splash(brush, p, prop, rotor.rotation.z, reduce);
          }
        } else if (p.model === 'L005') {
          const bells = views.find((v) => v.installationId === 'inst.bell-grove.bell-tower')?.bells?.bells;
          const ringing = bells
            ?.filter((b) => b.playing && !b.muted)
            .map((b) => b.slot)
            .join(',');
          if (ringing && ringing !== prop.sounding) prop.onset = time;
          prop.sounding = ringing;
          const bell = parts.get('bell'),
            clapper = parts.get('clapper');
          const dt = Math.max(0, time - (prop.onset ?? -Infinity));
          const swing = reduce || dt > 1.6 ? 0 : Math.cos(dt * 12) * Math.exp(-dt * 2.85);
          if (bell) bell.rotation.x = 0.193 * swing;
          if (clapper) clapper.rotation.x = -0.31 * swing;
        }
        temp.position.copy(prop.root.position);
      }
      if (p.model !== 'P005') {
        const width = p.w / 32;
        const radius = tree ? 0.3 : p.model === 'P004' ? 0.19 : 0.51;
        matrix.makeScale(width * radius, 1, width * (tree ? 0.18 : p.model.startsWith('B') ? 0.29 : 0.132));
        matrix.setPosition(temp.position.x + width * 0.034, -0.011, temp.position.z + width * 0.026);
        shadow.setMatrixAt(shadow.count++, matrix);
      }
    }
    brush.end();
    shadow.instanceMatrix.needsUpdate = true;
    for (const [id, prop] of singles)
      if (!prop.seen) {
        prop.root.removeFromParent();
        singles.delete(id);
      }
    for (const [model, batch] of batches) {
      if (!drawn.has(model)) {
        dropBatch(batch);
        batches.delete(model);
        continue;
      }
      for (const { mesh } of batch.parts) {
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    off();
    for (const s of singles.values()) s.root.removeFromParent();
    singles.clear();
    for (const batch of batches.values()) dropBatch(batch);
    batches.clear();
    brush.dispose();
    shadow.removeFromParent();
    shadow.dispose();
    shadow.geometry.dispose();
    shadow.material.dispose();
  }
  return { update, dispose };
}
