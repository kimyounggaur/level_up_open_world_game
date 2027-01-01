// vite-node tools/remaster3d/assemblies.ts — 월드 학습 장치를 정지된 편집용 조립 견본으로 내보낸다.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { Document, NodeIO, type Mesh } from '@gltf-transform/core';
import * as THREE from 'three';
import { createLearning } from '../../src/app/remaster3d/learning';
import { bellSlotOf } from '../../src/domain/bells';
import { parseDiscoveryFile } from '../../src/domain/discovery';
import { parseInstallation, type InstallationDef } from '../../src/domain/installation';
import type { PlayInstrumentDef } from '../../src/domain/play';
import { WorldMap } from '../../src/domain/world';
import { WorldBridge, type InstallationView } from '../../src/platform/bridge';

const validator = createRequire(import.meta.url)('gltf-validator');
const out = resolve(process.env.ASSEMBLY_DIR ?? '../assemblies');
const io = new NodeIO();
const rows = [];

// 견본 전용으로 배치한 부품이다. 사용자의 저장이나 과제 정답을 읽지 않는다.
function sample(inst: InstallationDef): InstallationView {
  const { slotMap: m, stationCode: code, installationId } = inst;
  const v: InstallationView = { installationId, slots: [] };
  const idle = { flagged: false, playing: false };
  if (m.kind === 'bellTree') {
    v.bells = {
      form: m.form,
      cursor: null,
      cursorOctave: null,
      usable: m.octaves,
      bells: Array.from({ length: m.columns * m.trees }, (_, draft) => {
        const tree = Math.floor(draft / m.columns);
        const slot = bellSlotOf(m, tree, m.octaves[1 + (draft % 2)], draft % m.columns)!;
        return { slot, draft, tree, name: '', midi: 60, muted: false, lowest: false, ...idle };
      }),
    };
  } else if (m.kind === 'timelineStones') {
    const measureTicks = inst.slots.length * m.cellTicks;
    const count = m.wheel ? 6 : code === 'E3' ? 12 : Math.min(8, inst.slots.length);
    const ticks = measureTicks / count;
    v.timeline = {
      measureTicks,
      gridTicks: m.cellTicks,
      beatTicks: m.wheel ? 1440 : 960,
      water: [],
      waterEmphasis: false,
      cursor: null,
      playTick: null,
      stones: Array.from({ length: count }, (_, i) => ({
        startTick: i * ticks,
        endTick: (i + 1) * ticks,
        kind: i % 4 === 3 ? 'rest' : 'note',
        name: null,
        midi: null,
        dotted: false,
        ...idle,
        ...(code === 'E3' ? { groupId: 'raft' + Math.floor(i / 3) } : {}),
      })),
    };
  } else if (m.kind === 'staffField') {
    v.terrace = {
      cursor: null,
      cursorStep: null,
      free: true,
      columns: inst.slots.map((r, i) => ({
        column: r.slot,
        draft: i,
        label: '',
        clef: m.clefs[0],
        step: i + (code === 'N1' ? 1 : code === 'N2' ? -8 : -4),
        accidental: null,
        minStep: -14,
        maxStep: 14,
        name: null,
        midi: null,
        ...idle,
      })),
    };
  } else if (m.kind === 'keyBridge') {
    const plain = { selected: false, flagged: false };
    v.bridge = {
      cursor: null,
      playing: [],
      sign: null,
      free: true,
      task: code === 'K2' ? 'interval' : code === 'K3' ? 'flags' : 'names',
      tags:
        code === 'K1'
          ? [
              { draft: 0, plank: 2, side: 'raised', text: null, ...plain },
              { draft: 1, plank: 2, side: 'lowered', text: null, ...plain },
            ]
          : [],
      ropes: code === 'K2' ? [{ qid: 'sample', from: 1, to: 10, text: null, ...plain }] : [],
      flags: code === 'K3' ? [1, 4, 7, 11].map((plank, i) => ({ draft: i, order: i + 1, plank, ...plain })) : [],
    };
  }
  return v;
}

async function exportAssembly(id: string, def: InstallationDef | PlayInstrumentDef) {
  const inst = 'installationId' in def ? def : null;
  const play = 'playId' in def ? def : null;
  const start = inst?.interactPoint ?? play!;
  const bridge = new WorldBridge({ x: start.x, y: start.y, facing: 'down' });
  if (inst) {
    bridge.installationMode.set({ installationId: inst.installationId, stationId: inst.stationCode });
    bridge.installationViews.set([sample(inst)]);
  }
  const scene = new THREE.Scene();
  const app = createLearning(scene, {
    parent: {} as HTMLElement,
    map: new WorldMap([]),
    bridge,
    start,
    installations: inst ? [inst] : [],
    play: play ? [play] : [],
  });
  app.update(0, true);
  scene.updateMatrixWorld(true);
  const doc = new Document();
  const buffer = doc.createBuffer();
  const model = doc.createScene(id);
  const bounds = new THREE.Box3();
  const point = new THREE.Vector3();
  const parts: { matrix: THREE.Matrix4; mesh: Mesh; name: string }[] = [];
  // 한 부품마다 glTF 노드 한 개. 같은 모양은 좌표·법선 버퍼를, 같은 색은 메시도 공유한다.
  scene.traverseVisible((batch) => {
    if (!(batch instanceof THREE.InstancedMesh) || !batch.count) return;
    const g = batch.geometry;
    g.normalizeNormals(); // LatheGeometry의 끝단 법선까지 glTF의 단위 길이 규격을 맞춘다.
    const attr = (key: string) =>
      doc
        .createAccessor()
        .setType('VEC3')
        .setArray(new Float32Array(g.getAttribute(key).array))
        .setBuffer(buffer);
    const positions = attr('position'),
      normals = attr('normal');
    const indices = g.index ? doc.createAccessor().setType('SCALAR').setArray(g.index.array).setBuffer(buffer) : null;
    const meshes = new Map<string, Mesh>();
    for (let i = 0; i < batch.count; i++) {
      const matrix = new THREE.Matrix4();
      const color = new THREE.Color();
      batch.getMatrixAt(i, matrix);
      batch.getColorAt(i, color);
      matrix.premultiply(batch.matrixWorld);
      const key = color.getHexString();
      let mesh = meshes.get(key);
      if (!mesh) {
        const mat = doc
          .createMaterial(key)
          .setBaseColorFactor([color.r, color.g, color.b, 1])
          .setMetallicFactor(batch.material.metalness ?? 0)
          .setRoughnessFactor(batch.material.roughness ?? 1);
        if (batch.material.isMeshBasicMaterial) mat.setEmissiveFactor([color.r, color.g, color.b]);
        const prim = doc
          .createPrimitive()
          .setAttribute('POSITION', positions)
          .setAttribute('NORMAL', normals)
          .setIndices(indices)
          .setMaterial(mat);
        mesh = doc.createMesh(batch.name + '-' + key).addPrimitive(prim);
        meshes.set(key, mesh);
      }
      parts.push({ matrix, mesh, name: batch.name + '-' + i });
      const pos = g.getAttribute('position');
      for (let j = 0; j < pos.count; j++) bounds.expandByPoint(point.fromBufferAttribute(pos, j).applyMatrix4(matrix));
    }
  });
  app.dispose();
  if (!parts.length || bounds.isEmpty()) throw Error(id + ' empty');
  const origin = bounds.getCenter(new THREE.Vector3()).setY(0);
  const originPx = { x: origin.x * 32, y: origin.z * 32 };
  bounds.translate(origin.clone().negate());
  const boundsM = { min: bounds.min.toArray(), max: bounds.max.toArray() };
  const meta = {
    id,
    file: id + '.glb',
    name: def.name,
    stationCode: inst?.stationCode ?? null,
    installationId: inst?.installationId ?? null,
    playId: play?.playId ?? null,
    regionId: def.regionId,
    originPx,
    boundsM,
    parts: parts.length,
  };
  model.setExtras(meta);
  for (const { matrix, mesh, name } of parts) {
    matrix.setPosition(point.setFromMatrixPosition(matrix).sub(origin));
    const node = doc.createNode(name).setMesh(mesh);
    model.addChild(node.setMatrix(matrix.toArray()));
  }
  const bytes = await io.writeBinary(doc);
  const { issues } = await validator.validateBytes(bytes, { uri: meta.file });
  if (issues.numErrors || issues.numWarnings) throw Error(id + JSON.stringify(issues.messages.slice(0, 5)));
  writeFileSync(join(out, meta.file), bytes);
  return { ...meta, bytes: bytes.length, errors: issues.numErrors, warnings: issues.numWarnings };
}

function files(folder: string) {
  return readdirSync(folder)
    .filter((f) => f.endsWith('.json'))
    .map((file) => ({ file, raw: JSON.parse(readFileSync(join(folder, file), 'utf8')) }));
}
const installations = files('content/installations').map(({ raw, file }) => parseInstallation(raw, file).installation!);
const plays = files('content/discoveries').flatMap(({ raw, file }) => parseDiscoveryFile(raw, file).file!.playInstruments ?? []);
mkdirSync(out, { recursive: true });
for (const [i, code] of 'H4 H5 N1 N2 N3 E1 E2 E3 E4 W1 W2 W3 W4 S1 S2 S3 K1 K2 K3 K4'.split(' ').entries()) {
  rows.push(await exportAssembly('T' + String(i + 1).padStart(3, '0'), installations.find((v) => v.stationCode === code)!));
}
for (const [i, ground] of ['slope', 'pool', 'none', 'rope', 'lilies'].entries()) {
  rows.push(await exportAssembly('F00' + (i + 1), plays.find((v) => v.ground === ground)!));
}
writeFileSync(join(out, 'index.json'), JSON.stringify(rows, null, 2) + '\n');
console.log(rows.length, 'GLB validated', out);
