import sharp from 'sharp';
import { resolve, join } from 'node:path';
const dir = resolve(process.argv[2] || '../materials');
const n = 2048,
  h = n / 2;
for (const [k, rough] of [202, 198, 186, 169, 50, 221].entries()) {
  const f = join(dir, 'M00' + (k + 1));
  const bytes = await sharp(f + '.png')
    .resize(h, h)
    .removeAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer();
  const base = Buffer.alloc(n * n * 3),
    normal = Buffer.alloc(n * n * 3),
    orm = Buffer.alloc(n * n * 3);
  const l = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const s = (Math.min(n - y - 1, y) * h + Math.min(n - x - 1, x)) * 3,
        i = y * n + x;
      bytes.copy(base, i * 3, s, s + 3);
      l[i] = (0.21 * bytes[s] + 0.72 * bytes[s + 1] + 0.07 * bytes[s + 2]) / 255;
    }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const sample = (dx, dy) => l[((y + dy + n) % n) * n + ((x + dx + n) % n)];
      const i = y * n + x,
        dx = (sample(-1, 0) - sample(1, 0)) * 1.6,
        dy = (sample(0, 1) - sample(0, -1)) * 1.6;
      const d = 127 / Math.hypot(dx, dy, 1);
      normal.set([Math.round(128 + d * dx), Math.round(128 + d * dy), Math.round(128 + d)], i * 3);
      const valley = Math.max(0, (sample(-3, 0) + sample(3, 0) + sample(0, -3) + sample(0, 3)) / 4 - l[i]);
      orm.set([255 - Math.round(valley * 73), Math.round(rough + (0.5 - l[i]) * 40), 0], i * 3);
    }
  for (const [name, b] of Object.entries({ baseColor: base, normal, occlusionRoughnessMetallic: orm })) {
    const px = sharp(b, { raw: { channels: 3, width: n, height: n } });
    if (name === 'baseColor') px.withIccProfile('srgb');
    await px.png({ adaptiveFiltering: true }).toFile(f + '_' + name + '.png');
  }
  console.log(f);
}
