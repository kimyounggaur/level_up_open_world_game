// Re-import each exported GLB. The images are made from exactly what will ship in the master archive.
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
const assembly = process.argv.includes('--assemblies');
const src = resolve(process.env.MASTERS || (assembly ? '../assemblies' : '../masters')),
  out = resolve(process.env.RENDERS || (assembly ? '../assemblies/views' : '../renders'));
const ids = assembly ? [...Array.from({length:20},(_,i)=>'T'+String(i+1).padStart(3,'0')),...Array.from({length:5},(_,i)=>'F00'+(i+1))] : Array.from('C8I8B5L5P6'.matchAll(/([A-Z])(\d)/g), (m) => Array.from({ length: +m[2] }, (_, i) => m[1] + '00' + (i + 1))).flat();
mkdirSync(out, { recursive: true });
const server = createServer(async (req, res) => {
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
  if (req.method === 'POST' && /^[CBILPTF][0-9]{3}_\w+\.png$/.test(u)) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const png = Buffer.concat(chunks);
    const meta = await sharp(png).metadata();
    if (!meta.hasAlpha || meta.width < 2048) throw new Error(u);
    writeFileSync(join(out, u), png);
    res.end('saved');
    return;
  }
  const filepath = ids.some((id) => u === id + '.glb') ? join(src, u) : resolve('node_modules/three', u);
  if ((!filepath.startsWith(resolve('node_modules/three') + '/') && !filepath.startsWith(src + '/')) || !existsSync(filepath)) {
    res.writeHead(404).end();
    return;
  }
  res.setHeader('Content-Type', u.endsWith('.js') ? 'text/javascript' : 'model/gltf-binary');
  createReadStream(filepath).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ],
});
async function render(id) {
  const page = await browser.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text());
  });
  try {
    await page.goto('http://127.0.0.1:' + server.address().port);
    return await page.evaluate(async (id) => {
      const T = await import('three'),
        { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
      const scene = new T.Scene();
      const { scene: model, animations } = await new GLTFLoader().loadAsync('/' + id + '.glb');
      scene.add(model, new T.HemisphereLight(0xfff8eb, 0xffdbbb, 1.72));
      for (const [color, i, x, y, z] of [
        [0xffefdd, 2.08, 4, 8, 4],
        [0xe9f6ff, 1.23, -4, 3, -5],
        [0xe2ecff, 0.4, -3, 1, 5],
      ]) {
        const l = new T.DirectionalLight(color, i);
        l.position.set(x, y, z);
        scene.add(l);
      }
      model.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(model, true),
        center = box.getCenter(new T.Vector3()),
        size = box.getSize(new T.Vector3());
      const verts = [];
      model.traverse((m) => {
        if (m.isMesh) {
          const v = new T.Vector3();
          for (let j = 0; j < m.geometry.attributes.position.count; j++) {
            m.getVertexPosition(j, v);
            verts.push(v.clone().applyMatrix4(m.matrixWorld));
          }
        }
      });
      for (const [view, x, y, z] of [
        ['hero', 0.59, 0.32, 1],
        ['game', 0.06, 1.18, 1],
        ['front', 0, 0, 1],
        ['back', 0, 0, -1],
        ['left', -1, 0, 0],
        ['right', 1, 0, 0],
        ['top', 0, 1, 0],
      ]) {
        if (/^[TF]/.test(id) && view !== 'game' && view !== 'top') continue;
        const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.001, size.length() * 6);
        if (view === 'top') cam.up.set(0, 0, -1);
        cam.position
          .set(x, y, z)
          .setLength(size.length() * 2)
          .add(center);
        cam.lookAt(center);
        cam.updateMatrixWorld();
        const b = new T.Box3(),
          v = new T.Vector3();
        for (const p of verts) b.expandByPoint(v.copy(p).applyMatrix4(cam.matrixWorldInverse));
        const a = b.getSize(v),
          h = Math.max(a.x, a.y) * 0.535,
          c = b.getCenter(v);
        cam.left = c.x - h;
        cam.right = c.x + h;
        cam.top = c.y + h;
        cam.bottom = c.y - h;
        cam.updateProjectionMatrix();
        const n = view === 'hero' ? 4096 : 2048;
        if (renderer.domElement.width !== n) renderer.setSize(n, n);
        renderer.render(scene, cam);
        const blob = await new Promise((r) => renderer.domElement.toBlob(r));
        if (!blob || !blob.size || renderer.getContext().isContextLost()) throw new Error('No render');
        await fetch('/' + id + '_' + view + '.png', { method: 'POST', body: blob });
      }
      renderer.dispose();
      renderer.forceContextLoss();
      return { size: size.toArray(), center: center.toArray(), clips: animations.map((a) => a.name) };
    }, id);
  } finally {
    await page.close();
  }
}
try {
  for (;;) {
    const pending = ids.filter(id=>{
      const record=join(out,id+'.json'), model=join(src,id+'.glb');
      if (!existsSync(record) || !existsSync(model)) return true;
      return JSON.parse(readFileSync(record)).sha256!==createHash('sha256').update(readFileSync(model)).digest('hex');
    });
    if (!pending.length) break;
    let did = false;
    for (const id of pending) {
      const path = join(src, id + '.glb');
      if (!existsSync(path) || (!assembly && !existsSync(join(src, id + '.blend')))) continue;
      const data = readFileSync(path);
      if (data.length < 12 || data.readUInt32LE(8) !== data.length) continue;
      console.time(id);
      const info = await render(id);
      writeFileSync(join(out, id + '.json'), JSON.stringify({ ...info, sha256: createHash('sha256').update(data).digest('hex') }));
      console.timeEnd(id);
      did = true;
    }
    if (!process.argv.includes('--watch')) break;
    if (!did) await new Promise((r) => setTimeout(r, 3500));
  }
} finally {
  await browser.close();
  server.close();
}
