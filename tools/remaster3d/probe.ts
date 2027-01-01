// Render before/after evidence against a given preview build. CLI runs on localhost only.
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import { startHarness, appDrawn } from '../../tests/flow/harness';
import { waitReady, waitChunks, teleport, waitNear, dbg, waitFramed, waitUnframed } from '../../tests/flow/game';
async function main() {
  const h = await startHarness(resolve(process.env.ART_BUILD ?? 'dist'), { hosted: true });
  const target = resolve(process.env.PROOF ?? '../proof/initial');
  mkdirSync(target, { recursive: true });
  const ctx = await h.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    const p = await ctx.newPage();
    p.on('pageerror', (err) => console.log(err.message));
    p.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) console.log(m.text().slice(0, 260));
    });
    await p.goto(h.url);
    await appDrawn(p);
    await p.keyboard.press('Escape');
    await p.waitForSelector('[data-intro]', { state: 'detached' });
    await waitReady(p);
    await waitChunks(p);
    const mode = process.env.FLOW_VISUAL;
    if (mode === 'live' || mode === 'baked') {
      await p.locator('[data-world-mode]').click();
      await p.locator('[data-mode="' + mode + '"]').click();
      await p.waitForSelector('[data-world-mode="' + mode + '"]', { timeout: 9000 });
    }
    const settle = async () => {
      const target = (await dbg(p)).clock + 0.68;
      const limit = Date.now() + 15000;
      while ((await dbg(p)).clock < target) {
        if (Date.now() >= limit) throw Error('world animation clock stalled');
        await p.waitForTimeout(70);
      }
    };
    for (const id of ['E4', 'H5', 'K1', 'N3']) {
      if (!(await teleport(p, id))) throw new Error(id);
      await waitNear(p, id);
      await waitChunks(p);
      await settle();
      await p.screenshot({ path: resolve(target, id + '.png') });
      if (id === 'E4') {
        await p.keyboard.press('KeyE');
        await waitFramed(p);
        await settle();
        await p.screenshot({ path: resolve(target, id + '-lesson.png') });
        await p.keyboard.press('Escape');
        await waitUnframed(p);
      }
    }
  } finally {
    await ctx.close();
    await h.close();
  }
}
await main();
