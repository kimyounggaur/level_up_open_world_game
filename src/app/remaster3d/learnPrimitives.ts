// 학습 도형만 월드 픽셀 단위로 조립한다. Three 축은 X=동, Y=높이, Z=남.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const C = {
  ink: 0x243345,
  walnut: 0x653b30,
  cedar: 0xa96035,
  honey: 0xda9552,
  oak: 0xf0c183,
  stone: 0x899c99,
  ivory: 0xffe9bf,
  chalk: 0xfff5d9,
  brass: 0xd59742,
  gold: 0xffcf58,
  mint: 0x8be6bf,
  teal: 0x1b918e,
  jade: 0x276453,
  lake: 0x2b8199,
  ice: 0xafeeea,
  moss: 0x84a759,
  leaf: 0x488260,
  coral: 0xe95539,
  plum: 0x814a69,
  sun: 0xfff899,
} as const;

export const TAU = Math.PI * 2;
type Shape = 'beam' | 'slab' | 'disc' | 'hoop' | 'stud' | 'bud' | 'bell' | 'lit' | 'prism' | 'rim' | 'peg1' | 'peg2' | 'peg3';
type Batch = THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>;

// 12시에서 시작하는 한 덩이의 못. 음의 길이가 늘어나도 이음새가 생기지 않는다.
function arc(cells: number, rim: boolean) {
  const shape = new THREE.Shape();
  const inner = rim ? 0.92 : 0.52;
  const outer = rim ? 1 : 0.88;
  const span = (cells * TAU) / 6;
  const gap = rim ? 0.006 : 0.017;
  const n = cells * 12;
  for (let i = 0; i <= n; i++) {
    const a = gap + ((span - 2 * gap) * i) / n;
    if (i === 0) shape.moveTo(outer * Math.sin(a), outer * Math.cos(a));
    else shape.lineTo(outer * Math.sin(a), outer * Math.cos(a));
  }
  for (let i = n; i >= 0; i--) {
    const a = gap + ((span - 2 * gap) * i) / n;
    shape.lineTo(inner * Math.sin(a), inner * Math.cos(a));
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateX(-Math.PI / 2);
}

function geometry(key: Shape): THREE.BufferGeometry {
  switch (key) {
    case 'beam':
      return new THREE.BoxGeometry();
    case 'slab':
      return new RoundedBoxGeometry(1, 1, 1, 1, 0.095);
    case 'disc':
      return new THREE.CylinderGeometry(0.48, 0.5, 1, 24);
    case 'hoop':
      return new THREE.TorusGeometry(0.46, 0.04, 6, 32).rotateX(-Math.PI / 2);
    case 'stud':
    case 'lit':
    case 'bud':
      return new THREE.SphereGeometry(0.5, 12, 8);
    case 'prism':
      return new THREE.OctahedronGeometry(0.5);
    case 'bell':
      return new THREE.LatheGeometry(
        [
          [0, -0.43],
          [0.42, -0.43],
          [0.46, -0.5],
          [0.5, -0.48],
          [0.5, -0.41],
          [0.38, -0.25],
          [0.32, 0.14],
          [0.28, 0.29],
          [0.18, 0.42],
          [0.07, 0.47],
          [0.07, 0.5],
          [0, 0.5],
        ].map(([x, y]) => new THREE.Vector2(x, y)),
        20,
      );
    case 'rim':
      return arc(1, true);
    case 'peg1':
      return arc(1, false);
    case 'peg2':
      return arc(2, false);
    case 'peg3':
      return arc(3, false);
  }
}

export class LearningBrush {
  private readonly root = new THREE.Group();
  private readonly meshes = new Map<Shape, Batch>();
  private readonly matte = new THREE.MeshStandardMaterial({ roughness: 0.75 });
  private readonly metal = new THREE.MeshStandardMaterial({ metalness: 0.44, roughness: 0.29 });
  private readonly light = new THREE.MeshBasicMaterial({ toneMapped: false });
  private readonly pose = new THREE.Object3D();
  private readonly color = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.root.name = 'Learning mechanisms';
    this.root.scale.setScalar(1 / 32);
    scene.add(this.root);
  }

  begin() {
    for (const mesh of this.meshes.values()) mesh.count = 0;
  }

  private allocate(key: Shape, old?: Batch) {
    const capacity = old ? old.instanceMatrix.count * 2 : key.startsWith('peg') || key === 'rim' ? 6 : 64;
    const material =
      key === 'lit' ? this.light : key === 'hoop' || key === 'stud' || key === 'bell' || key === 'prism' ? this.metal : this.matte;
    const mesh = new THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>(old?.geometry ?? geometry(key), material, capacity);
    mesh.name = 'Learning/' + key;
    mesh.frustumCulled = false; // 상위에서 WorldBridge.view의 가시 영역으로 걸러 낸다.
    mesh.castShadow = key === 'bell' || key === 'slab' || key === 'prism';
    mesh.receiveShadow = material !== this.light;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    mesh.count = old?.count ?? 0;
    if (old) {
      mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      if (old.instanceColor) mesh.instanceColor.array.set(old.instanceColor.array);
      old.removeFromParent();
      old.dispose();
    }
    this.meshes.set(key, mesh);
    this.root.add(mesh);
    return mesh;
  }

  // 화면 좌표에서 양의 angle은 시계 방향. pitch는 +Z 쪽 끝을 아래로 누른다.
  put(key: Shape, x: number, z: number, y: number, w: number, d: number, h: number, hex: number, angle = 0, pitch = 0) {
    if (!(w > 0 && d > 0 && h > 0)) return;
    let mesh = this.meshes.get(key);
    if (!mesh || mesh.count === mesh.instanceMatrix.count) mesh = this.allocate(key, mesh);
    this.pose.position.set(x, y, z);
    this.pose.scale.set(w, h, d);
    this.pose.rotation.set(pitch, -angle, 0, 'YXZ');
    this.pose.updateMatrix();
    const i = mesh.count++;
    mesh.setMatrixAt(i, this.pose.matrix);
    mesh.setColorAt(i, this.color.setHex(hex));
  }

  line(x: number, z: number, x2: number, z2: number, y: number, width: number, hex: number) {
    this.put('beam', (x + x2) / 2, (z + z2) / 2, y, Math.hypot(x2 - x, z2 - z), width, width, hex, Math.atan2(z2 - z, x2 - x));
  }

  end() {
    for (const mesh of this.meshes.values()) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      for (const attribute of [mesh.instanceMatrix, mesh.instanceColor!]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, mesh.count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }
  }

  dispose() {
    this.root.removeFromParent();
    for (const mesh of this.meshes.values()) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.meshes.clear();
    this.root.clear();
    this.matte.dispose();
    this.metal.dispose();
    this.light.dispose();
  }
}
