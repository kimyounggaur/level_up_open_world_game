import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import catalog from './catalog.json';

export type ModelId = keyof typeof catalog;
// Embedded textures are images. Decode them through img-src blob: without opening
// connect-src to blobs or allowing Wasm decoders in the classroom deployment.
const loader = new GLTFLoader().register((parser) => {
  parser.textureLoader = new T.TextureLoader(parser.options.manager);
  return { name: 'LocalImageDecoder' };
});
export async function loadModel(id: ModelId, signal: AbortSignal, far = false): Promise<GLTF> {
  const resource = catalog[id];
  const url = far && resource.farModel ? resource.farModel : resource.model;
  if (!/^assets\/remaster\/models\/[CBILP]00[1-8]f?-[a-f0-9]{12}\.glb\.gz$/.test(url)) throw Error('Unknown local model');
  // Let Three deduplicate simultaneous requests from the gallery and the world.
  // Never abort another consumer's in-flight transfer. Ignore stale consumers before parsing.
  const body = await new T.FileLoader().setResponseType('arraybuffer').loadAsync(url);
  signal.throwIfAborted();
  if (!(body instanceof ArrayBuffer)) throw Error('Missing binary data');
  const bytes = new Uint8Array(body);
  const raw =
    bytes[0] === 31 && bytes[1] === 139
      ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      : bytes.buffer;
  if (new DataView(raw).getUint32(0, true) !== 0x46546c67) throw Error('invalid model ' + id);
  signal.throwIfAborted();
  const result = await loader.parseAsync(raw, '');
  if (signal.aborted) {
    freeModel(result);
    signal.throwIfAborted();
  }
  const textures = result.parser.json.textures ?? [];
  const decoded = await Promise.allSettled(textures.map((_: unknown, i: number) => result.parser.getDependency('texture', i)));
  if (signal.aborted || decoded.some((t) => t.status !== 'fulfilled' || !t.value)) {
    freeModel(result);
    throw Error('Missing texture ' + id);
  }
  return result;
}

export function freeModel(g: GLTF) {
  const used = new Set<T.Material>();
  g.scene.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    node.geometry.dispose();
    if (node instanceof T.SkinnedMesh) node.skeleton.dispose();
    for (const m of Array.isArray(node.material) ? node.material : [node.material]) used.add(m);
  });
  for (const m of used) {
    for (const prop of Object.values(m))
      if (prop instanceof T.Texture) {
        prop.dispose();
        prop.image?.close?.();
      }
    m.dispose();
  }
}

export class ModelPool {
  private readonly models = new Map<string, GLTF>();
  private readonly requested = new Map<string, number>();
  private readonly pending = new Map<string, AbortController>();
  private disposed = false;
  private clock = 0;
  constructor(private onError: (reason: unknown) => void) {}
  private readonly far = new Set<string>();
  /** One LOD per repeated family, so instancing is preserved. Keep the old one until its replacement arrives. */
  select = (id: string, projectedHeight: number): GLTF | undefined => {
    if (!Object.hasOwn(catalog, id) || !catalog[id as ModelId].farModel) return this.get(id);
    if (projectedHeight < 66) this.far.add(id);
    else if (projectedHeight > 76) this.far.delete(id);
    const useFar = this.far.has(id);
    const target = this.get(id, useFar);
    if (target) return target;
    const old = useFar ? id : id + 'f';
    if (this.models.has(old)) this.requested.set(old, this.clock);
    return this.models.get(old);
  };
  get = (base: string, far = false): GLTF | undefined => {
    if (this.disposed || !Object.hasOwn(catalog, base)) return;
    const id = far ? base + 'f' : base;
    this.requested.set(id, this.clock);
    const model = this.models.get(id);
    if (model || this.pending.has(id)) return model;
    const ac = new AbortController();
    this.pending.set(id, ac);
    loadModel(base as ModelId, ac.signal, far)
      .then((g) => {
        if (this.disposed || ac.signal.aborted) freeModel(g);
        else this.models.set(id, g);
      })
      .catch((err) => {
        if (!this.disposed && !ac.signal.aborted) this.onError(err);
      })
      .finally(() => {
        if (ac === this.pending.get(id)) this.pending.delete(id);
      });
    return undefined;
  };
  count() {
    return this.models.size;
  }
  begin(time: number) {
    this.clock = time;
    for (const [id, last] of this.requested) {
      if (time - last < 5 || id === 'C001') continue;
      const g = this.models.get(id);
      if (g) freeModel(g);
      this.models.delete(id);
      this.requested.delete(id);
      this.pending.get(id)?.abort();
      this.pending.delete(id);
    }
  }
  dispose() {
    this.disposed = true;
    for (const c of this.pending.values()) c.abort();
    for (const g of this.models.values()) freeModel(g);
    this.models.clear();
    this.requested.clear();
    this.pending.clear();
  }
}
