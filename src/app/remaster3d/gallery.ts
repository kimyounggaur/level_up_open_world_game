import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { freeModel, loadModel, type ModelId } from './models';

export interface Gallery {
  dispose(): void;
  pose(name: string): void;
  reset(): void;
}

function contactShadow() {
  const material = new THREE.ShaderMaterial({
    vertexShader: `
      varying vec2 at;
      void main() {
        at = 2.0 * uv - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 at;
      void main() {
        float shade = max(0.0, 1.0 - dot(at, at));
        gl_FragColor = vec4(0.18, 0.09, 0.07, 0.29 * shade * shade);
      }`,
    transparent: true,
    depthWrite: false,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material);
}

export function createGallery(host: HTMLElement, id: string, reduce: boolean, onError: (err: unknown) => void): Gallery {
  const abort = new AbortController();
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(32, 1, 0.01, 1000);
  const shadow = contactShadow();
  const key = new THREE.DirectionalLight(0xfff2dc, 2.05);
  const rim = new THREE.DirectionalLight(0xffefd4, 2.15);
  const fill = new THREE.DirectionalLight(0xe3efff, 0.65);
  key.position.set(-3, 6, 4);
  rim.position.set(4, 4, -4);
  fill.position.set(3, 2, 5);
  scene.add(shadow, key, rim, fill, new THREE.HemisphereLight(0xfff8eb, 0xffdcc1, 1.8));

  let renderer: THREE.WebGLRenderer | undefined;
  let orbit: OrbitControls | undefined;
  let resize: ResizeObserver | undefined;
  let model: GLTF | undefined;
  let mixer: THREE.AnimationMixer | undefined;
  let action: THREE.AnimationAction | undefined;
  let rotor: THREE.Object3D | undefined;
  let ring: THREE.Object3D | undefined;
  let poseName = 'idle';
  let disposed = false;
  let raf = 0;
  let clock = 0;
  let last = 0;
  const bounds = new THREE.Box3();
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  const isCharacter = id.startsWith('C');
  const isInstrument = id.startsWith('I');

  function schedule() {
    if (!disposed && !raf && model) raf = requestAnimationFrame(draw);
  }
  function error(err: unknown) {
    if (disposed) return;
    dispose();
    onError(err);
  }
  function lost(event: Event) {
    event.preventDefault();
    error(new Error('WebGL context lost'));
  }

  function fit() {
    if (!renderer || !orbit || !model || disposed) return;
    const w = Math.max(host.clientWidth, 1),
      h = Math.max(host.clientHeight, 1);
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    // 정면 기준의 가로·세로·깊이를 모두 반영해 긴 피리나 높은 건물도 같은 틀에 넣는다.
    const dir = new THREE.Vector3(isInstrument ? 0.26 : 0.39, isCharacter ? 0.14 : isInstrument ? 0.25 : 0.52, 1).normalize();
    const right = new THREE.Vector3().crossVectors(cam.up, dir).normalize();
    const up = new THREE.Vector3().crossVectors(dir, right);
    const hf = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const margin = isCharacter ? 1.15 : 1.09;
    let d = 0;
    for (const x of [-0.5, 0.5])
      for (const y of [-0.5, 0.5])
        for (const z of [-0.5, 0.5]) {
          const corner = new THREE.Vector3(x, y, z).multiply(size);
          const extent = Math.max(Math.abs(corner.dot(right)) / cam.aspect, Math.abs(corner.dot(up)));
          d = Math.max(d, corner.dot(dir) + (margin * extent) / hf);
        }
    orbit.minDistance = Math.max(size.length() * 0.31, d * 0.16);
    orbit.maxDistance = d * 3;
    orbit.target.copy(center);
    cam.position.copy(center).addScaledVector(dir, d);
    cam.near = Math.max(d / 1000, 0.0001);
    cam.far = d * 6;
    cam.updateProjectionMatrix();
    orbit.update();
    schedule();
  }

  function pose(name: string) {
    if (disposed) return;
    poseName = name;
    if (!model || !mixer) return;
    const clip = THREE.AnimationClip.findByName(model.animations, name);
    if (!clip) return;
    action?.stop();
    action = mixer.clipAction(clip).reset();
    if (['equip', 'stow', 'play_prepare', 'release'].includes(name)) {
      action.clampWhenFinished = true;
      action.setLoop(THREE.LoopOnce, 1);
    }
    action.play();
    if (reduce) {
      action.time = name === 'idle' ? 0 : clip.duration * (action.clampWhenFinished ? 1 : 0.5);
      action.paused = true;
    }
    mixer.update(0);
    schedule();
  }
  function reset() {
    if (disposed) return;
    clock = last = 0;
    pose('idle');
    fit();
  }

  function draw(t: number) {
    raf = 0;
    if (disposed || !renderer || !model) return;
    try {
      const dt = last ? Math.min(0.08, (t - last) / 1000) : 0;
      last = t;
      if (!reduce) {
        clock += dt;
        mixer?.update(dt);
        if (rotor) rotor.rotation.z = (clock * Math.PI) / 6;
        if (ring) ring.rotation.z = (clock * Math.PI) / 6;
      }
      renderer.render(scene, cam);
      if (renderer.getContext().isContextLost()) throw Error('WebGL context lost');
      if (host.dataset.loaded !== 'true') host.dataset.loaded = 'true';
      if (!reduce && (rotor || action?.isRunning())) schedule();
    } catch (err) {
      error(err);
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    abort.abort();
    cancelAnimationFrame(raf);
    resize?.disconnect();
    orbit?.removeEventListener('change', schedule);
    orbit?.dispose();
    mixer?.stopAllAction();
    if (model) {
      mixer?.uncacheRoot(model.scene);
      freeModel(model);
    }
    scene.clear();
    shadow.geometry.dispose();
    shadow.material.dispose();
    if (renderer) {
      const canvas = renderer.domElement;
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.remove();
      renderer.dispose();
      renderer.forceContextLoss();
    }
    delete host.dataset.loaded;
  }

  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.NeutralToneMapping;
    const canvas = renderer.domElement;
    canvas.style.cssText = 'display:block;width:100%;height:100%;cursor:grab;touch-action:none';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.addEventListener('webglcontextlost', lost);
    host.appendChild(canvas);
    orbit = new OrbitControls(cam, canvas);
    orbit.enablePan = false;
    orbit.minPolarAngle = 0.08;
    orbit.maxPolarAngle = Math.PI - 0.08;
    orbit.addEventListener('change', schedule);
    resize = new ResizeObserver(fit);
    resize.observe(host);
    loadModel(id as ModelId, abort.signal)
      .then((gltf) => {
        if (disposed) {
          freeModel(gltf);
          return;
        }
        model = gltf;
        scene.add(gltf.scene);
        gltf.scene.updateMatrixWorld(true);
        bounds.setFromObject(gltf.scene, true);
        bounds.getCenter(center);
        bounds.getSize(size);
        if (bounds.isEmpty() || !Number.isFinite(size.length()) || !size.length()) throw Error('Invalid bounds for ' + id);
        shadow.position.set(center.x, bounds.min.y - size.length() * 0.002, center.z);
        shadow.scale.set(size.x * 1.45, 1, Math.max(size.z * 1.6, size.x * 0.55));
        if (id === 'L004') {
          rotor = gltf.scene.getObjectByName('rotor');
          ring = gltf.scene.getObjectByName('beat_ring');
        }
        if (gltf.animations.length) mixer = new THREE.AnimationMixer(gltf.scene);
        pose(poseName);
        fit();
      })
      .catch(error);
  } catch (err) {
    error(err);
  }
  return { dispose, pose, reset };
}
