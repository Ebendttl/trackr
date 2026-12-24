/**
 * Makes the icons and the picture shown when the site is linked to:
 *   npm run build && npm run pictures
 * The share picture is the app itself, drawing its own simulated race.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const PORT = 4179;
const server = spawn(process.execPath, ['scripts/serve.mjs', String(PORT)], { stdio: 'ignore' });
const browser = await chromium.launch();
try {
  const svg = readFileSync('public/icon.svg', 'utf8');
  for (const [file, side] of [['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512]] as const) {
    const page = await browser.newPage({ viewport: { width: side, height: side } });
    await page.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`);
    await page.screenshot({ path: `public/${file}.png` });
  }
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
  for (let tries = 0; tries < 50 && !(await fetch(`http://127.0.0.1:${PORT}/`).then((r) => r.ok, () => false)); tries++) await new Promise((r) => setTimeout(r, 100));
  await page.goto(`http://127.0.0.1:${PORT}/?at=99`);
  await page.addStyleTag({ content: '.top nav, .top > a:not(.logo), .tour { display: none !important } .top { min-height: 92px !important } .top .logo { font-size: 56px } .top .tag { font-size: 24px; } .top .tagline { font-size: 38px; white-space: nowrap } .stage { height: 538px !important }' });
  await page.locator('.rivals li').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'public/share.png' });
} finally {
  await browser.close();
  server.kill();
}
