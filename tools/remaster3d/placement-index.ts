import fs from 'node:fs';
import path from 'node:path';
import { places } from '../../src/app/remaster3d/places';
import models from '../../src/app/remaster3d/catalog.json';
import { WORLD_OBJECTS, WORLD_SOURCE_HASH } from '../../src/world/generated/worldData';
import { wheelOf } from '../../src/domain/waterwheel';
import e4 from '../../content/installations/inst.beat-river.waterwheel.json';
import type { InstallationDef } from '../../src/domain/installation';

const source = new Map(WORLD_OBJECTS.map((o) => [o.id, o]));
const out = path.resolve(process.env.PROOF ?? '../proof');
const placements = places.map((p) => {
  const ob = source.get(p.id);
  return {
    ...p,
    originSource: ob?.file ?? 'code',
    artAnchorPx: [p.x, p.y],
    worldMetres: [p.x / 32, 0, p.y / 32],
    outputs: Object.hasOwn(models, p.model) ? models[p.model as keyof typeof models] : 'procedural',
  };
});
const wheel = wheelOf(e4 as unknown as InstallationDef);
if (!wheel || placements.length !== 177 || new Set(placements.map((p) => p.id)).size !== 177) throw Error('placement mismatch');
fs.mkdirSync(out, { recursive: true });
const index = {
  schemaVersion: 1,
  revision: 'r001',
  sourceWorld: WORLD_SOURCE_HASH,
  placements,
  wheel: {
    ...placements.find((p) => p.model === 'L004'),
    stationId: e4.stationCode,
    installationId: e4.installationId,
    regionId: e4.regionId,
    interactionPx: [e4.interactPoint.x, e4.interactPoint.y],
    wheelCenterPx: [wheel.cx, wheel.cy],
    wheelRadiusPx: wheel.r,
    slots: e4.slots,
    motionSource: 'timeline.playTick',
    requiredNodes: ['root', 'arch_static', 'rotor', 'beat_ring', 'mallet_pivot', 'contact_12'],
    review: { models: 'format-validated', music: 'awaiting-human-review' },
  },
};
fs.writeFileSync(path.join(out, 'placements.json'), JSON.stringify(index, null, 2) + '\n');
console.log('placements', placements.length, 'wheel', wheel.cx, wheel.cy, wheel.r);
