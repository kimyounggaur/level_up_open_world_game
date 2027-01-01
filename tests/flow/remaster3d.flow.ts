import { beforeAll, afterAll, expect, test } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from 'playwright-core';
import { ENSEMBLE_COMBOS } from '@/domain/ensemblecheck';
import { seedSave, openFestival } from './villageTools';
import type { Harness } from './harness';
import { startHarness, skipIntro, collectErrors } from './harness';
import { dbg, pos, teleport, waitReady, waitChunks, waitNear, waitFramed, waitUnframed, waitMoved } from './game';

let h: Harness;
const output = process.env.REMASTER_SHOTS;
if (output) mkdirSync(output, { recursive: true });
const snap = async (p: Page, id: string) => {
  if (output) await p.screenshot({ path: resolve(output, id + '.png'), timeout: 30000 });
};
beforeAll(async () => {
  h = await startHarness(process.env.REMASTER_DIST ? resolve(process.env.REMASTER_DIST) : undefined, { hosted: true });
});
afterAll(async () => {
  await h?.close();
});
async function start(width: number, height: number) {
  const ctx = await h.newContext({ viewport: { width, height }, hasTouch: width < 600 });
  const p = await ctx.newPage();
  p.on('console', (m) => {
    if (m.text().includes('Visual fallback') || m.type() === 'error') console.log(m.text().slice(0, 500));
  });
  p.on('pageerror', (e) => console.log(e.stack?.slice(0, 400)));
  const errors = collectErrors(p);
  await p.goto(h.url);
  await skipIntro(p);
  await waitReady(p);
  await waitChunks(p);
  return { ctx, p, errors };
}
async function choose(p: Page, mode: string) {
  await p.locator('[data-world-mode]').click();
  await p.locator('[data-mode="' + mode + '"]').click();
  await p.waitForSelector('[data-world-mode="' + mode + '"]', { timeout: 9000 });
}
const stats = (p: Page) => p.locator('.world-3d').evaluate((el) => JSON.parse((el as HTMLElement).dataset.stats!));
const shots = ['E4', 'H5', 'K1', 'N3', 'W3', 'S1'];
const route = 'H1 H2 H3 H4 H5 E1 E2 E3 E4 N1 N2 N3 W1 W2 W3 W4 S1 S2 S3 K1 K2 K3 K4'.split(' ');

test('기본 → 입체 삽화 → 3D · 모델 관찰 · 여섯 지역과 카메라 복귀', async () => {
  const { p, ctx, errors } = await start(1152, 720);
  try {
    await snap(p, 'classic');
    const before = await pos(p);
    await p.locator('[data-world-mode]').click();
    await p.locator('.studio-expand').click();
    await p.waitForSelector('[data-loaded=true]');
    await snap(p, 'gallery');
    await p.selectOption('.studio select', 'L004');
    await p.waitForSelector('[data-loaded=true]');
    await p.keyboard.press('Escape');
    await choose(p, 'baked');
    await snap(p, 'baked');
    expect(await pos(p)).toEqual(before);
    await choose(p, 'live');
    await p.waitForTimeout(1400);
    await snap(p, 'live');
    expect(await pos(p)).toEqual(before);
    expect((await stats(p)).models).toBeGreaterThan(0);
    await p.keyboard.down('ArrowLeft');
    await waitMoved(p, before, 8);
    await p.keyboard.up('ArrowLeft');
    const results = [];
    for (const station of route) {
      expect(await teleport(p, station)).toBe(true);
      await waitNear(p, station);
      await waitChunks(p);
      if (shots.includes(station)) {
        await p.waitForTimeout(600);
        await snap(p, station + '-exterior');
        await p.keyboard.press('KeyE');
        await p.waitForSelector('[data-installation-hud]');
        await waitFramed(p);
        await snap(p, station + '-lesson');
        await p.keyboard.press('Escape');
        await p.waitForSelector('[data-installation-hud]', { state: 'detached' });
        await waitUnframed(p);
      }
      results.push({ station, ...(await stats(p)) });
    }
    if (output) writeFileSync(resolve(output, 'stations.json'), JSON.stringify(results, null, 2));
    expect(results).toHaveLength(23);
    const atEnd = await pos(p);
    await choose(p, 'classic');
    expect(await p.locator('.world-3d').count()).toBe(0);
    expect(await pos(p)).toEqual(atEnd);
    expect(errors).toEqual([]);
  } finally {
    await ctx.close();
  }
}, 300000);

test('360×640 · E4 입장과 WebGL 손실 후 입력 복구', async () => {
  const { p, ctx, errors } = await start(360, 640);
  try {
    await choose(p, 'live');
    expect(await teleport(p, 'E4')).toBe(true);
    await waitNear(p, 'E4');
    await waitChunks(p);
    await p.locator('.hud-interact').tap();
    await p.waitForSelector('[data-installation-hud]');
    await waitFramed(p);
    await snap(p, 'mobile-E4');
    const before = await pos(p);
    await p
      .locator('.world-3d')
      .evaluate((el) => (el as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());
    await p.waitForSelector('.world-3d', { state: 'detached' });
    expect(await pos(p)).toEqual(before);
    expect(await p.locator('[data-installation-hud]').count()).toBe(1);
    await p.keyboard.press('Escape');
    await p.waitForSelector('[data-world-mode=classic]');
    expect(errors).toEqual([]);
  } finally {
    await ctx.close();
  }
}, 100000);

test('모델 응답 지연 시 기본 화면으로 복귀하고 늦은 응답은 무시한다', async () => {
  const { p, ctx, errors } = await start(800, 600);
  try {
    await p.route('**/C001-*.glb.gz', async (route) => {
      await new Promise((r) => setTimeout(r, 4400));
      await route.continue().catch(() => {});
    });
    await p.locator('[data-world-mode]').click();
    await p.locator('[data-mode=live]').click();
    await p.getByText(/기본 화면을 유지합니다/).waitFor();
    await p.waitForTimeout(1800);
    expect(await p.locator('.world-3d').count()).toBe(0);
    const before = await pos(p);
    await p.keyboard.down('ArrowRight');
    await waitMoved(p, before, 6);
    await p.keyboard.up('ArrowRight');
    expect(errors).toEqual([]);
  } finally {
    await ctx.close();
  }
});

test('E4 · 아홉 화면에서 회전 후 작업대, 월드·캔버스 크기와 가로 넘침', async () => {
  const { p, ctx, errors } = await start(820, 1180);
  const sizes = [
    [820, 1180],
    [430, 932],
    [932, 430],
    [360, 640],
    [640, 360],
    [1180, 820],
    [1280, 800],
    [1366, 768],
    [1600, 1000],
  ];
  const report = [];
  try {
    await choose(p, 'live');
    expect(await teleport(p, 'E4')).toBe(true);
    await waitNear(p, 'E4');
    await waitChunks(p);
    await p.keyboard.press('KeyE');
    await p.waitForSelector('[data-installation-hud]');
    await waitFramed(p);
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height });
      await p.waitForFunction(() => {
        const canvas = document.querySelector('.world-3d') as HTMLCanvasElement;
        const game = document.querySelector('#game-root [role=img]') as HTMLCanvasElement;
        return (
          canvas?.clientWidth === innerWidth &&
          canvas?.clientHeight === innerHeight &&
          game?.width === innerWidth &&
          game?.height === innerHeight
        );
      });
      await p.waitForTimeout(360);
      await waitFramed(p);
      const view = await p.evaluate(() => {
        const panel = document.querySelector('.inst-main')!;
        const r = panel.getBoundingClientRect();
        const stats = JSON.parse((document.querySelector('.world-3d') as HTMLElement).dataset.stats!);
        return {
          width: innerWidth,
          height: innerHeight,
          top: r.top,
          bottom: r.bottom,
          overflow: Math.max(document.documentElement.scrollWidth - innerWidth, panel.scrollWidth - panel.clientWidth),
          ...stats,
        };
      });
      report.push(view);
      await snap(p, 'E4-' + width + 'x' + height);
    }
    expect(report.filter((s) => s.top < 1 || s.bottom > s.height + 1 || s.overflow > 1)).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    if (output) writeFileSync(resolve(output, 'viewports.json'), JSON.stringify(report, null, 2));
    await ctx.close();
  }
}, 180000);

test('잔치 창이 열린 동안 실제 3D 악사 일곱이 무대에 서고 건너뛰면 퇴장한다', async () => {
  const { p, ctx, errors } = await start(1280, 800);
  try {
    await seedSave(p, { passed: ENSEMBLE_COMBOS.find((combo) => combo.id === 'c12-full')!.quests });
    await choose(p, 'live');
    await openFestival(p);
    const waitForCast = (count: number) =>
      p.waitForFunction(
        (n) => {
          const element = document.querySelector<HTMLCanvasElement>('.world-3d');
          return JSON.parse(element?.dataset.stats ?? '{}').stageActors === n;
        },
        count,
        { timeout: 15000 },
      );
    await waitFramed(p);
    await waitForCast(7);
    const initial = (await dbg(p)).clock;
    await expect.poll(async () => (await dbg(p)).clock, { timeout: 7000 }).toBeGreaterThan(initial + 0.45);
    await expect.poll(async () => (await p.locator('[data-stage="true"]').isVisible())).toBe(false);
    await snap(p, 'H5-festival');
    await p.locator('[data-festival-skip]').click();
    await waitForCast(0);
    await p.locator('[data-stage="true"]').waitFor({ state: 'visible' });
    expect(errors).toEqual([]);
  } finally {
    await ctx.close();
  }
}, 80000);
