import * as T from 'three';
import type Phaser from 'phaser';
import type { StartWorldOptions, WorldHandle } from '../../world/start';
import type { ViewRect } from '../../world/chunks';
import { chunkRange, chunkName } from '../../world/chunks';
import { CHUNK_SIZE, CHUNK_PAD } from '../../domain/world';
import { createLearning } from './learning';
import { createActors } from './actors';
import { createPlaces } from './places';
import { ModelPool } from './models';

type Ground = T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>;
function ground(scene: T.Scene, world: WorldHandle) {
  const patches = new Map<string, Ground>();
  const n = CHUNK_SIZE / 32;
  const plane = new T.PlaneGeometry(n, n).rotateX(-Math.PI / 2);
  function drop(key: string, mesh: Ground) {
    mesh.removeFromParent();
    mesh.material.map?.dispose();
    mesh.material.dispose();
    patches.delete(key);
  }
  return {
    update(view: ViewRect) {
      const { c0, c1, r0, r1 } = chunkRange(view, 0);
      const want = new Set<string>();
      const manager = world.scene.textures;
      for (let r = r0; r <= r1; r++)
        for (let c = c0; c <= c1; c++) {
          const key = chunkName(c, r);
          if (!manager.exists(key)) continue;
          want.add(key);
          if (patches.has(key)) continue;
          const map = new T.Texture(manager.get(key).getSourceImage() as HTMLImageElement);
          map.colorSpace = T.SRGBColorSpace;
          map.generateMipmaps = false;
          map.minFilter = T.LinearFilter;
          const span = CHUNK_SIZE + CHUNK_PAD * 2;
          map.offset.setScalar(CHUNK_PAD / span);
          map.repeat.setScalar(CHUNK_SIZE / span);
          map.needsUpdate = true;
          const tile = new T.Mesh(plane, new T.MeshBasicMaterial({ map }));
          tile.position.set((c + 0.5) * n, -0.025, (r + 0.5) * n);
          patches.set(key, tile);
          scene.add(tile);
        }
      for (const [key, mesh] of patches) if (!want.has(key)) drop(key, mesh);
      return patches.size;
    },
    dispose() {
      patches.forEach((mesh, key) => drop(key, mesh));
      plane.dispose();
    },
  };
}

// Keep Phaser as the sole owner of pointer projection, text, hit targets and the music clock.
export function liveScene(opts: StartWorldOptions, world: WorldHandle, ready: () => void, fail: (err: unknown) => void) {
  const renderer = new T.WebGLRenderer({ alpha: false, antialias: true, powerPreference: 'low-power' });
  const canvas = renderer.domElement;
  const original = world.game.canvas;
  canvas.className = 'world-3d';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;pointer-events:none;width:100%;height:100%;visibility:hidden';
  const scene = new T.Scene();
  scene.background = new T.Color(0xdde5d3);
  const sky = new T.HemisphereLight(0xfff6e4, 0xe5c5a4, 1.83);
  const sun = new T.DirectionalLight(0xfff0d9, 2.02);
  sun.position.set(-4, 8, 5);
  const rim = new T.DirectionalLight(0xdeeeff, 0.84);
  rim.position.set(4, 3, -5);
  scene.add(sky, sun, rim);
  const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 520);
  cam.up.set(0, 0, -1);
  const pool = new ModelPool(fail);
  const floor = ground(scene, world);
  const learning = createLearning(scene, opts);
  const choose = (id: string) => pool.select(id, world.scene.cameras.main.zoom * (id.startsWith('C') ? 68 : 164));
  const actors = createActors(scene, opts, world, choose);
  const places = createPlaces(scene, opts, world, choose);
  const front = world.scene.cameras.main;
  let active = false,
    disposed = false,
    frames = 0,
    latency = 0,
    last = 0;
  let scale = 1;
  const restore = new Map<Phaser.GameObjects.GameObject, number>();
  const tint = new Map<Phaser.GameObjects.Graphics, number>();
  const savedPosition = original.style.position;
  const oldBackground = front.backgroundColor.color;
  const lost = (event: Event) => {
    event.preventDefault();
    if (!disposed) fail(new Error('WebGL context lost'));
  };
  canvas.addEventListener('webglcontextlost', lost);
  original.before(canvas);
  pool.get('C001');
  let wasPerforming = false;
  function render(t: number, reduced: boolean, rect: ViewRect) {
    if (disposed) return;
    // 잔치는 플레이어 이동만 잠근다. 다음 대화창이 열려도 퇴장 프레임까지 그린다.
    const performing = opts.bridge.festival.get().active;
    const changed = performing !== wasPerforming;
    if (active && opts.bridge.pause.get() && !actors.talking() && !performing && !changed) return;
    wasPerforming = performing;
    const now = performance.now();
    if (last && now - last < 250) latency = latency * 0.94 + (now - last) * 0.06;
    last = now;
    if (++frames % 90 === 0) scale = latency > 39 ? Math.max(0.65, scale - 0.15) : latency < 21 ? Math.min(1, scale + 0.1) : scale;
    const w = Math.max(1, Math.round(front.width * scale)),
      h = Math.max(1, Math.round(front.height * scale));
    if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
    const target = opts.bridge.installationMode.get();
    const studying = !!target;
    const waterwheel = target?.installationId === 'inst.beat-river.waterwheel';
    // 잔치 중에는 음표를 편집하지 않으므로 악사의 얼굴을 보여 준다.
    const elevation = studying && !performing ? Math.PI / 2 : Math.PI * 0.285;
    const s = Math.sin(elevation);
    cam.left = -rect.w / 64;
    cam.right = -cam.left;
    cam.top = (rect.h / 64) * s;
    cam.bottom = -cam.top;
    const x = (rect.x + rect.w / 2) / 32,
      z = (rect.y + rect.h / 2) / 32;
    cam.position.set(x, 250 * s, z + 250 * Math.cos(elevation));
    cam.lookAt(x, 0, z);
    cam.updateProjectionMatrix();
    const tiles = floor.update(rect);
    pool.begin(t);
    places.update(t, reduced, rect);
    actors.update(t, reduced, rect);
    learning.update(t, reduced);
    if (!active && (!pool.get('C001') || !tiles || world.scene.input.activePointer.isDown)) return;
    renderer.render(scene, cam);
    if (!active) {
      if (renderer.getContext().isContextLost()) throw Error('WebGL');
      original.style.position = 'relative';
      canvas.style.visibility = 'visible';
      front.setBackgroundColor('rgba(0,0,0,0)');
      opts.bridge.liveArtwork = true;
      active = true;
      ready();
    }
    for (const o of world.scene.children.list) {
      if (o.type === 'Image' || o.type === 'Container' || o.type === 'Sprite') {
        if (!restore.has(o)) restore.set(o, o.cameraFilter);
        o.cameraFilter |= front.id;
      } else if (o.type === 'Graphics') {
        const g = o as Phaser.GameObjects.Graphics;
        if (!tint.has(g)) tint.set(g, g.alpha);
        g.setAlpha((tint.get(g) ?? 1) * (waterwheel ? 0.32 : studying ? 0.5 : 0.32));
      }
    }
    for (const o of restore.keys()) if (!o.scene) restore.delete(o);
    for (const g of tint.keys()) if (!g.scene) tint.delete(g);
    if (changed || frames % 4 === 1 || !canvas.dataset.stats || canvas.dataset.place !== opts.bridge.status.get().near?.stationId) {
      canvas.dataset.place = opts.bridge.status.get().near?.stationId ?? '';
      const { triangles, calls } = renderer.info.render;
      canvas.dataset.stats = JSON.stringify({
        triangles,
        calls,
        models: pool.count(),
        stageActors: actors.onStage(),
        tiles,
        scale,
        textures: renderer.info.memory.textures,
        geometries: renderer.info.memory.geometries,
        studying,
      });
    }
  }
  world.scene.onWorldFrame = (t, reduce, view) => {
    try {
      render(t, reduce, view);
    } catch (err) {
      fail(err);
    }
  };
  return () => {
    if (disposed) return;
    disposed = true;
    opts.bridge.liveArtwork = false;
    delete world.scene.onWorldFrame;
    canvas.removeEventListener('webglcontextlost', lost);
    if (active) {
      front.setBackgroundColor(oldBackground);
      original.style.position = savedPosition;
      for (const [o, filter] of restore) if (o.scene) o.cameraFilter = filter;
      for (const [g, alpha] of tint) if (g.scene) g.setAlpha(alpha);
    }
    canvas.remove();
    floor.dispose();
    learning.dispose();
    places.dispose();
    actors.dispose();
    pool.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
}
