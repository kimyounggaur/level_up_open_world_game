import type Phaser from 'phaser';
import type { WorldHandle } from '../../world/start';
import type { ArtPlacement } from '../../world/remaster';
import { CHARACTER_ATLAS_KEY } from '../../world/characterArt';
import catalog from './catalog.json';
import walk from './walk.json';

const frameW = 96,
  frameH = 144;
const frames = Object.fromEntries(
  walk.keys.map((name, i) => [
    name,
    {
      frame: { x: (i % 8) * frameW, y: Math.floor(i / 8) * frameH, w: frameW, h: frameH },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: frameW, h: frameH },
      sourceSize: { w: frameW, h: frameH },
    },
  ]),
);

export async function bakedScene(world: WorldHandle, signal: AbortSignal) {
  const scene = world.scene;
  const entries = Object.entries(catalog).filter(([id]) => /^[BLP]/.test(id));
  const atlas = 'rendered-actors';
  const sources = [[atlas, walk.path], ...entries.map(([, v]) => ['paint-' + v.asset, v.game])];
  const images = await Promise.all(
    sources.map(async ([key, url]) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      return { key, image };
    }),
  );
  signal.throwIfAborted();
  // Measure the visible rectangle once per render, so a tall street lamp and a wide hall
  // keep their distinct footprints even though both arrive on square transparent canvases.
  const proportions = new Map<string, { w: number; h: number; bottom: number }>();
  const scratch = document.createElement('canvas');
  scratch.width = scratch.height = 128;
  const pen = scratch.getContext('2d', { willReadFrequently: true });
  if (pen)
    for (const { key, image } of images) {
      if (key === atlas) continue;
      pen.clearRect(0, 0, 128, 128);
      pen.drawImage(image, 0, 0, 128, 128);
      const data = pen.getImageData(0, 0, 128, 128).data;
      let x0 = 128,
        x1 = 0,
        y0 = 128,
        y1 = 0;
      for (let y = 0; y < 128; y++)
        for (let x = 0; x < 128; x++)
          if (data[(y * 128 + x) * 4 + 3] > 32) {
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
          }
      if (x1 > x0 && y1 > y0) proportions.set(key, { w: (x1 + 1 - x0) / 128, h: (y1 + 1 - y0) / 128, bottom: (y1 + 1) / 128 });
    }
  const undo = new Map<Phaser.GameObjects.Image, () => void>();
  const textures = scene.textures;
  function visit(node: Phaser.GameObjects.GameObject) {
    if (node.type === 'Container') {
      (node as Phaser.GameObjects.Container).list.forEach(visit);
      return;
    }
    if (node.type !== 'Image') return;
    const image = node as Phaser.GameObjects.Image;
    if (undo.has(image)) return;
    const key = image.texture.key;
    const p = image.getData('placement') as ArtPlacement | undefined;
    const { originX, originY, displayWidth, displayHeight } = image;
    if (key === CHARACTER_ATLAS_KEY) {
      image.setTexture(atlas, image.frame.name).setDisplaySize(displayWidth, displayHeight);
      undo.set(image, () => image.setTexture(key, image.frame.name).setDisplaySize(displayWidth, displayHeight));
    } else if (p && textures.exists('paint-' + p.asset)) {
      const b = proportions.get('paint-' + p.asset) ?? { w: 1, h: 1, bottom: 0.96 };
      const span = p.rotation ? p.h / b.h : Math.min(p.w / b.w, p.h / b.h);
      image
        .setTexture('paint-' + p.asset)
        .setOrigin(0.5, p.rotation ? 0.5 : b.bottom)
        .setDisplaySize(span, span);
      undo.set(image, () => image.setTexture(key).setOrigin(originX, originY).setDisplaySize(displayWidth, displayHeight));
    }
  }
  const dispose = () => {
    delete scene.onWorldFrame;
    for (const [node, restore] of undo) if (node.scene) restore();
    undo.clear();
    for (const { key } of images) if (textures.exists(key)) textures.remove(key);
  };
  try {
    for (const { key, image } of images) {
      if (key === atlas) textures.addAtlas(key, image, { frames, meta: { size: { w: image.width, h: image.height } } });
      else textures.addImage(key, image);
    }
    scene.children.list.forEach(visit);
    scene.onWorldFrame = () => {
      for (const node of undo.keys()) if (!node.scene) undo.delete(node);
      scene.children.list.forEach(visit);
    };
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}
