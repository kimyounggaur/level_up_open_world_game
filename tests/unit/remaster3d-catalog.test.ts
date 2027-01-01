import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import art from '../../tools/remaster3d/originals.json';
import models from '../../src/app/remaster3d/catalog.json';
import walk from '../../src/app/remaster3d/walk.json';
import { places } from '../../src/app/remaster3d/places';
import { WORLD_OBJECTS } from '../../src/world/generated/worldData';
import { ENVIRONMENT_ART } from '../../src/world/remaster';

it('matches all illustrations, instruments, legacy frames and exported runtime files', () => {
  const keys = Object.keys(models);
  expect(keys).toHaveLength(32);
  expect(Object.values(art).filter((a) => 'sha256' in a)).toHaveLength(45);
  expect(Object.values(models).filter((i) => !!i.farModel)).toHaveLength(9);
  for (const k of Object.keys(ENVIRONMENT_ART)) expect(Object.values(models).filter((v) => v.asset === k)).toHaveLength(1);
  const atlas = JSON.parse(readFileSync('public/assets/remaster/characters/atlas.json', 'utf8'));
  expect(walk.keys).toEqual(Object.keys(atlas.frames));
  const files = [
    walk.path,
    ...Object.values(models)
      .flatMap((i) => [i.model, i.farModel, i.preview, i.game])
      .filter(Boolean),
  ];
  expect(files.length).toBe(new Set(files).size);
  expect(readdirSync('public/assets/remaster/models').sort()).toEqual(files.map((i) => i.split('/').pop()).sort());
  for (const f of files) {
    const b = readFileSync('public/' + f);
    expect(f).toContain(createHash('sha256').update(b).digest('hex').slice(0, 12));
    if (!f.endsWith('.gz')) continue;
    const bin = gunzipSync(b);
    expect(bin.toString('ascii', 0, 4)).toBe('glTF');
    expect(bin.readUInt32LE(8)).toBe(bin.length);
    const j = JSON.parse(bin.toString('utf8', 20, 20 + bin.readUInt32LE(12)));
    expect(j.asset.version).toBe('2.0');
    expect([...j.buffers, ...(j.images ?? [])].every((e) => !e.uri)).toBe(true);
    const nodes = j.nodes.map((n: { name?: string }) => n.name);
    if (f.includes('L004-')) {
      for (const n of ['root', 'arch_static', 'rotor', 'beat_ring', 'mallet_pivot', 'contact_12'])
        expect(nodes.filter((v: string) => v === n)).toHaveLength(1);
      expect(nodes.filter((v: string) => /^cell_0[1-6]$/.test(v))).toHaveLength(6);
    }
    if (f.includes('/C00')) {
      expect(j.skins.length).toBeGreaterThan(0);
      expect(j.animations.map((a: { name: string }) => a.name)).toEqual(
        expect.arrayContaining(['walk', 'strike', 'idle', 'play_prepare', 'release']),
      );
    }
  }
});

it('preserves 177 placements, the water wheel anchor, bridge correction, trees and procedural props', () => {
  expect(new Set(places.map((p) => p.id)).size).toBe(177);
  expect(places.length).toBe(177);
  expect(places.slice(0, 166).map((p) => p.id)).toEqual(WORLD_OBJECTS.map((p) => p.id));
  expect(places.filter((p) => p.model === 'P001')).toHaveLength(66);
  expect(places.filter((p) => p.model === 'P002')).toHaveLength(64);
  expect(places.filter((p) => p.model.startsWith('ENV'))).toHaveLength(14);
  expect(places.find((p) => p.model === 'P005')).toMatchObject({ x: 7010, y: 3081, rotation: Math.PI / 2 });
  expect(places.find((p) => p.model === 'L004')).toMatchObject({ x: 6370, y: 2155 });
  for (const p of places) expect([p.x, p.y, p.rotation, p.w, p.h].every(Number.isFinite)).toBe(true);
});
