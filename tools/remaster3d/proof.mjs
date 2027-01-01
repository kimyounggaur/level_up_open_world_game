import sharp from 'sharp';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const src = resolve(process.env.MASTERS || '../masters'),
  out = resolve(process.env.RENDERS || '../renders');
const folder = resolve(process.env.PROOF || '../proof'),
  md = resolve(process.env.MOBILE || '../mobile');
mkdirSync(folder, { recursive: true });
const read = (file) => JSON.parse(readFileSync(file));
const art = read('tools/remaster3d/originals.json');
const audit = read(join(md, 'audit.json')),
  data = read('src/app/remaster3d/catalog.json');
const ids = Object.keys(audit).sort((a, b) => 'CIBLP'.indexOf(a[0]) - 'CIBLP'.indexOf(b[0]) || a.localeCompare(b));
assert.equal(ids.length, 32);
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const manifest = {},
  composite = [];
let index = 0;
for (const id of ids) {
  const a = audit[id],
    item = (manifest[id] = {
      name: art[id].name,
      source: art[id].source || id,
      blend: hash(readFileSync(join(src, id + '.blend'))),
      ...a,
      images: {},
    });
  const master = hash(readFileSync(join(src, id + '.glb')));
  assert.equal(a.master.sha256, master);
  assert.equal(a.render.sha256, master);
  for (const lod of ['mobile', 'far']) assert.equal(a[lod].sha256, hash(readFileSync(join(md, id + '_' + lod + '.glb'))));
  for (const lod of ['master', 'mobile', 'far']) assert.equal(a[lod].errors, 0);
  for (const key of ['game', 'model', 'preview']) {
    const file = data[id][key];
    assert(file.includes(hash(readFileSync('public/' + file)).slice(0, 12)));
  }
  for (const view of ['hero', 'front', 'left', 'right', 'top', 'back', 'game']) {
    const file = id + '_' + view + '.png',
      bytes = readFileSync(join(out, file)),
      image = sharp(bytes);
    const { width, height, hasAlpha } = await image.metadata();
    const expected = view === 'hero' ? 4096 : 2048;
    assert(width === expected && height === expected && hasAlpha, file);
    const m = await image.clone().extractChannel('alpha').resize(180, 180).raw().toBuffer();
    const pixels = m.filter((v) => v > 60).length;
    assert(pixels > 0 && pixels < m.length, file);
    let edge = false;
    for (let j = 0; j < 180; j++) if (Math.max(m[j], m[m.length - j - 1], m[j * 180], m[j * 180 + 179]) > 30) edge = true;
    assert(!edge, file + ' clipped');
    item.images[view] = { file, width, height, sha256: hash(bytes), bytes: bytes.length, pixels, edge };
  }
  const x = (index % 8) * 275,
    y = 126 + Math.floor(index / 8) * 319;
  const img = await sharp(join(out, id + '_hero.png'))
    .resize(248)
    .png()
    .toBuffer();
  const card = Buffer.from(
    `<svg width="275" height="319" xmlns="http://www.w3.org/2000/svg"><rect x="7" y="5" width="261" height="309" rx="14" fill="#fffdf6"/><text x="137" y="268" text-anchor="middle" fill="#17675d" font-family="sans-serif" font-weight="bold" font-size="15">`.replace(
      '',
      '',
    ) +
      id +
      '</text><text x="137" y="295" text-anchor="middle" fill="#243c3a" font-family="Noto Sans CJK KR" font-size="19">' +
      item.name +
      '</text></svg>',
  );
  composite.push({ input: card, left: x + 15, top: y }, { input: img, left: x + 28, top: y + 7 });
  index++;
}
const title = Buffer.from(
  '<svg width="2180" height="126" xmlns="http://www.w3.org/2000/svg"><text x="15" y="57" fill="#153f38" font-weight="bold" font-family="Noto Sans CJK KR" font-size="40">레벨업 음악이론 오픈월드</text><text x="16" y="95" fill="#476964" font-family="Noto Sans CJK KR" font-size="24">한 마디가 풍경이 되는 순간    /    인물 8 · 악기 8 · 건물 5 · 상징물 5 · 소품 6</text><text x="2160" y="75" text-anchor="end" font-family="sans-serif" font-size="30" fill="#17675d">3D MODEL COLLECTION     /     32</text></svg>',
);
composite.push({ input: title, left: 18, top: 0 });
await sharp({ create: { width: 2230, height: 1420, channels: 3, background: '#e7eadf' } })
  .composite(composite)
  .png()
  .toFile(join(folder, 'LevelUp_3D_Collection.png'));
writeFileSync(join(folder, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('paired GLB/PNG', ids.length, Object.values(manifest).flatMap((x) => Object.keys(x.images)).length);
