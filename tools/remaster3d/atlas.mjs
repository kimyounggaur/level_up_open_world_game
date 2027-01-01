// Capture 4 directions × 2 idle + 6 walking frames at the actual key times of the exported rig.
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { createReadStream, readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
const src = resolve(process.env.MASTERS || '../masters'),
  dir = 'public/assets/remaster/models';
mkdirSync(dir, { recursive: true });
const server = createServer((req, res) => {
  const u = req.url.slice(1);
  if (!u) {
    res.setHeader('Content-Type', 'text/html');
    res.end(
      '<script type="importmap">' +
        JSON.stringify({ imports: { three: '/build/three.module.js', 'three/addons/': '/examples/jsm/' } }) +
        '</script>',
    );
    return;
  }
  const file = /^C00[1-8]\.glb$/.test(u) ? resolve(src, u) : resolve('node_modules/three', u);
  if (!existsSync(file) || (!file.startsWith(src + '/') && !file.startsWith(resolve('node_modules/three') + '/'))) {
    res.writeHead(404).end();
    return;
  }
  res.setHeader('Content-Type', u.endsWith('.js') ? 'text/javascript' : 'model/gltf-binary');
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:' + server.address().port);
  const image = await page.evaluate(async () => {
    const T = await import('three'),
      { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(192, 288);
    const atlas = document.createElement('canvas');
    atlas.width = 1536;
    atlas.height = 1440;
    const ctx = atlas.getContext('2d');
    const scene = new T.Scene(),
      cam = new T.OrthographicCamera(-0.718, 0.718, 1.99, -0.16, 0.001, 40);
    scene.add(new T.HemisphereLight(0xfff8eb, 0xffdbbb, 1.75));
    const sun = new T.DirectionalLight(0xffedde, 2.1);
    sun.position.set(5, 8, 6);
    scene.add(sun);
    for (let i = 1; i <= 8; i++) {
      const { scene: m, animations } = await new GLTFLoader().loadAsync('/C00' + i + '.glb');
      scene.add(m);
      const mixer = new T.AnimationMixer(m);
      for (let j = 0; j < (i === 1 ? 32 : 1); j++) {
        const a = [0, Math.PI, Math.PI / 2, -Math.PI / 2][j >> 3],
          k = j % 8;
        cam.position.set(Math.sin(a) * 8, 2.1, Math.cos(a) * 8);
        cam.lookAt(0, 0, 0);
        mixer.stopAllAction();
        const clip = T.AnimationClip.findByName(animations, k < 2 ? 'idle' : 'walk');
        const action = mixer.clipAction(clip);
        action.play();
        mixer.setTime(k < 2 ? k * 0.06 : ((k - 2) / 6) * clip.duration);
        renderer.render(scene, cam);
        const n = i === 1 ? j : 30 + i;
        ctx.drawImage(renderer.domElement, (n % 8) * 192, Math.floor(n / 8) * 288);
      }
      scene.remove(m);
    }
    return atlas.toDataURL();
  });
  const png = Buffer.from(image.split(',')[1], 'base64');
  writeFileSync(resolve(process.env.RENDERS || '../renders', 'walk.png'), png);
  const data = await sharp(png).resize(768).webp({ quality: 90 }).toBuffer();
  const name = 'walk-' + createHash('sha256').update(data).digest('hex').slice(0, 12) + '.webp';
  for (const file of readdirSync(dir)) if (/^walk-[a-f0-9]{12}\.webp$/.test(file) && name !== file) unlinkSync(dir + '/' + file);
  writeFileSync(dir + '/' + name, data);
  const keys = Object.keys(JSON.parse(readFileSync('public/assets/remaster/characters/atlas.json')).frames);
  writeFileSync('src/app/remaster3d/walk.json', JSON.stringify({ path: 'assets/remaster/models/' + name, keys }, null, 2) + '\n');
} finally {
  await browser.close();
  server.close();
}
