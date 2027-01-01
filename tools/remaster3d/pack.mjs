// Offline LOD generator. No decoder or WebAssembly permission is required by the web build.
import { NodeIO, Logger } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, quantize, resample, textureCompress } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { validateBytes } from 'gltf-validator';
const src = resolve(process.env.MASTERS || '../masters'),
  out = resolve(process.env.RENDERS || '../renders');
const md = resolve(process.env.MOBILE || '../mobile'),
  web = 'public/assets/remaster/models',
  ts = 'src/app/remaster3d/catalog.json';
for (const dir of [web, md]) mkdirSync(dir, { recursive: true });
const art = JSON.parse(readFileSync('tools/remaster3d/originals.json'));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).setLogger(new Logger(Logger.Verbosity.ERROR));
await MeshoptSimplifier.ready;
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const log = {};
const catalog = {};
async function audit(bin, file) {
  const { issues } = await validateBytes(bin, { uri: file, maxIssues: 200 });
  const j = JSON.parse(Buffer.from(bin.buffer, bin.byteOffset + 20, Buffer.from(bin).readUInt32LE(12)));
  if (issues.numErrors || [...(j.images || []), ...j.buffers].some((x) => x.uri)) {
    console.log(file, issues.messages.slice(0, 3));
    throw new Error(file);
  }
  return {
    bytes: bin.length,
    sha256: hash(bin),
    triangles: j.meshes.flatMap((m) => m.primitives).reduce((n, p) => n + j.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0),
    materials: j.materials?.length,
    nodes: j.nodes.length,
    errors: issues.numErrors,
    warnings: issues.numWarnings,
    messages: [...new Set(issues.messages.map((m) => m.code))],
  };
}
function publish(id, bytes, ext) {
  const file = id + '-' + hash(bytes).slice(0, 12) + '.' + ext;
  writeFileSync(join(web, file), bytes);
  return 'assets/remaster/models/' + file;
}
for (const id of Object.keys(art)
  .filter((i) => /^[CBILP]\d{3}$/.test(i))
  .sort()) {
  if (!existsSync(join(out, id + '.json'))) continue;
  const info = JSON.parse(readFileSync(join(out, id + '.json')));
  const raw = readFileSync(join(src, id + '.glb'));
  if (hash(raw) !== info.sha256) {
    console.error('regenerate renders first', id);
    continue;
  }
  const master = await audit(raw, id + '.glb');
  const savePath = join(md, id + '_mobile.glb');
  const doc = await io.readBinary(raw);
  const isActor = id.startsWith('C'),
    instrument = id.startsWith('I');
  const target = instrument ? 5200 : isActor ? 15500 : id.startsWith('P') ? 4400 : 10500;
  const factor = Math.min(1, target / master.triangles);
  // Keep empty sockets and articulated named transforms.
  await doc.transform(
    dedup(),
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: factor, error: 0.003 }),
    resample(),
    prune({ keepLeaves: true }),
    textureCompress({ encoder: sharp, resize: [512, 512], quality: 78 }),
    quantize({ quantizePosition: 14, quantizeTexcoord: 12, quantizeNormal: 10 }),
  );
  const bin = await io.writeBinary(doc);
  const mobile = await audit(bin, id + '_mobile.glb');
  writeFileSync(savePath, bin);
  const gz = gzipSync(bin, { level: 9 });
  const lod = await io.readBinary(raw);
  await lod.transform(
    dedup(),
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: factor * 0.3, error: 0.02 }),
    resample(),
    prune({ keepLeaves: true }),
    textureCompress({ encoder: sharp, resize: [256, 256], quality: 74 }),
    quantize({ quantizePosition: 12 }),
  );
  const distant = await io.writeBinary(lod);
  const far = await audit(distant, id + '_far.glb');
  writeFileSync(join(md, id + '_far.glb'), distant);
  const preview = await sharp(join(out, id + '_hero.png'))
    .resize(400)
    .webp({ quality: 85 })
    .toBuffer();
  const game = await sharp(join(out, id + '_game.png'))
    .resize(id[0] === 'B' ? 448 : 256)
    .webp({ quality: 84 })
    .toBuffer();
  const farModel = /^(C00[2-8]|P00[12])$/.test(id) ? publish(id + 'f', gzipSync(distant, { level: 9 }), 'glb.gz') : '';
  catalog[id] = {
    farModel,
    name: art[id].name,
    asset: art[id].path?.split('/').pop().split('.')[0] ?? id,
    model: publish(id, gz, 'glb.gz'),
    preview: publish(id, preview, 'webp'),
    game: publish(id + 'g', game, 'webp'),
    bytes: gz.length,
  };
  log[id] = { master, mobile, far, render: info };
  console.log(id, master.triangles, mobile.triangles, far.triangles, gz.length);
}
const files = new Set(
  Object.values(catalog)
    .flatMap((item) => [item.model, item.preview, item.game, item.farModel])
    .map((p) => p.split('/').pop()),
);
if (Object.keys(catalog).length === 32)
  for (const file of readdirSync(web))
    if (!files.has(file) && /^[CBILP]\d{3}[gf]?-[a-f0-9]{12}\.(glb\.gz|webp)$/.test(file)) unlinkSync(join(web, file));
writeFileSync(ts, JSON.stringify(catalog, null, 2) + '\n');
writeFileSync(join(md, 'audit.json'), JSON.stringify(log, null, 2));
if (Object.keys(catalog).length !== 32) process.exitCode = 1;
