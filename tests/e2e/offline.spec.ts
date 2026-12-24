import { type ChildProcess, spawn } from 'node:child_process';
import { expect, test } from '@playwright/test';

/**
 * Offline is tested the hard way: the server is switched off. That is stricter
 * than a browser's own offline switch, which service workers may not feel.
 */
const PORTS: Record<string, number> = { chromium: 4181, firefox: 4182, webkit: 4183 };

test('everything works with the server gone', async ({ page }, info) => {
  const port = PORTS[info.project.name]!;
  const base = `http://localhost:${port}`;
  const server: ChildProcess = spawn(process.execPath, ['scripts/serve.mjs', String(port), 'localhost'], { stdio: 'ignore' });
  try {
    await expect.poll(() => fetch(base).then((r) => r.ok, () => false), { timeout: 15_000 }).toBe(true);
    await page.goto(`${base}/`);
    await page.evaluate(async () => void (await navigator.serviceWorker.ready));
  } finally {
    server.kill();
  }
  await expect.poll(() => fetch(base).then(() => 'on', () => 'off')).toBe('off');

  await page.goto(`${base}/?race=ten&at=99`);
  await expect(page.locator('.rivals li')).toHaveCount(9);
  await page.goto(`${base}/method/`);
  await expect(page.locator('h1')).toHaveText('How it works');
  await page.goto(`${base}/nowhere/`);
  await expect(page.locator('h1')).toHaveText('No page here');
  await page.goto(`${base}/runs/`);
  await page.locator('#files').setInputFiles(['1', '3', '6'].map((d) => `public/samples/park-${d}-dec.gpx`));
  await page.getByRole('link', { name: 'Race these 3' }).click();
  await page.getByRole('button', { name: 'Skip to the finish' }).click({ timeout: 30_000 });
  await expect(page.locator('.answer h2')).toContainText(/6 Dec|Too close/);
});
