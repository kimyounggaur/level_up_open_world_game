import { join } from 'node:path';
import { readFile, readdir, rm, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import type { Plugin } from 'vite';

// Only touch the build directory. The artist references and world baking inputs are immutable.
export function webArt(): Plugin {
  return {
    name: 'web-art',
    apply: 'build',
    async writeBundle(options) {
      if (!options.dir) return;
      const base = join(options.dir, 'assets/remaster');
      const env = join(base, 'frottage');
      for (const type of ['materials', 'concepts']) await rm(join(env, type), { recursive: true, force: true });
      for (const [group, limit] of Object.entries({ buildings: 304, landmarks: 192, props: 160, backgrounds: 768 })) {
        const dir = join(env, group, 'webp');
        for (const file of await readdir(dir)) {
          if (!file.endsWith('.webp')) continue;
          const path = join(dir, file);
          const n = file.includes('footbridge') ? 276 : limit;
          const result = await sharp(await readFile(path))
            .resize(n, n, { fit: 'inside' })
            .webp({ quality: 83 })
            .toBuffer();
          await writeFile(path, result);
        }
      }
      const chars = join(base, 'characters/atlas');
      const atlas = JSON.parse(await readFile(chars + '.json', 'utf8'));
      const halve = (dims: Record<string, number>) => {
        for (const k of Object.keys(dims)) dims[k] /= 2;
      };
      halve(atlas.meta.size);
      for (const frame of Object.values<Record<string, Record<string, number>>>(atlas.frames)) {
        for (const key of ['frame', 'spriteSourceSize', 'sourceSize']) halve(frame[key]);
      }
      await writeFile(chars + '.json', JSON.stringify(atlas));
      const bytes = await sharp(await readFile(chars + '.webp'))
        .resize(atlas.meta.size.w)
        .webp({ quality: 90 })
        .toBuffer();
      await writeFile(chars + '.webp', bytes);
    },
  };
}
