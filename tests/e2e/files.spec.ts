import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';

const sample = (name: string) => `public/samples/${name}`;
const PARK = ['park-1-dec.gpx', 'park-3-dec.gpx', 'park-6-dec.gpx'].map(sample);
const verdict = (page: Page) => page.locator('.answer h2');

test('three files of one route become a race, still marked as simulated', async ({ page }) => {
  await page.goto('/');
  await page.locator('#files').setInputFiles(PARK);
  await page.waitForURL(/own=/);
  await expect(page.locator('.stage canvas')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Simulated race', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Skip to the finish' }).click();
  await expect(page.getByLabel('Blue run')).toContainText('6 Dec');
  await page.getByLabel('Yellow run').selectOption('1 Dec');
  await expect(verdict(page)).toHaveText(/^6 Dec beat 1 Dec by \d+\.\d seconds$/);
});

test('one file of laps races itself', async ({ page }) => {
  await page.goto('/');
  await page.locator('#files').setInputFiles(sample('ten-laps.gpx'));
  await page.waitForURL(/own=/);
  await page.getByRole('button', { name: 'Skip to the finish' }).click({ timeout: 30_000 });
  await expect(page.locator('.rivals li')).toHaveCount(9);
});

test('bad files are refused with a reason, and good ones beside them are kept', async ({ page }) => {
  await page.goto('/runs/');
  await page.locator('#files').setInputFiles([
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') },
    { name: 'empty.gpx', mimeType: '', buffer: Buffer.alloc(0) },
    { name: 'cut.fit', mimeType: '', buffer: Buffer.from([14, 16, 0, 0, 255, 255, 0, 0, 46, 70, 73, 84, 0, 0, 64]) },
    { name: 'cut.gpx.gz', mimeType: '', buffer: gzipSync(readFileSync(PARK[0]!)).subarray(0, 900) },
    { name: 'broken.gpx', mimeType: '', buffer: readFileSync(sample('broken.gpx')) },
    { name: 'packed.gpx.gz', mimeType: '', buffer: gzipSync(readFileSync(PARK[1]!)) },
  ]);
  const says = page.locator('.add [role=status]');
  await expect(says).toContainText('Added 1 recording.');
  await expect(says).toContainText('5 files couldn’t be used');
  await expect(says).toContainText("notes.txt isn't a GPX, TCX or FIT file.");
  await expect(says).toContainText('cut.gpx.gz is damaged');
  await expect(says).toContainText('broken.gpx has a route but no times');
  await expect(page.locator('.route li')).toHaveCount(1);
  await expect(page.locator('.route')).toContainText('Only one recording follows this route');
});

test('recordings are kept, renamed, backed up, deleted and restored', async ({ page }) => {
  await page.goto('/runs/');
  await page.locator('#files').setInputFiles(PARK);
  await expect(page.locator('.route li')).toHaveCount(3);
  await page.reload();
  await expect(page.locator('.route li')).toHaveCount(3);

  await page.locator('#files').setInputFiles(PARK[0]!);
  await expect(page.locator('.add')).toContainText('park-1-dec.gpx was here already.');

  await page.getByRole('button', { name: 'Rename 1 Dec' }).click();
  await page.getByLabel('New name for 1 Dec').fill('Rainy one');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.locator('.route')).toContainText('Rainy one');

  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save a backup' }).click();
  const backup = await (await waiting).path();

  await page.getByRole('button', { name: 'Remove 3 Dec' }).click();
  await expect(page.locator('.route li')).toHaveCount(2);
  await page.getByRole('button', { name: 'Delete everything…' }).click();
  await page.getByRole('button', { name: 'Yes, delete everything' }).click();
  await expect(page.locator('main')).toContainText('Nothing here yet');
  await page.reload();
  await expect(page.locator('main')).toContainText('Nothing here yet');

  await page.locator('#files').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: readFileSync(backup) });
  await expect(page.locator('.route li')).toHaveCount(3);
  await expect(page.locator('.route')).toContainText('Rainy one');
});

test('nothing leaves the device while files are added and raced', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.stage canvas')).toBeVisible();
  const sent: string[] = [];
  page.on('request', (r) => (r.method() !== 'GET' || r.postData()) && sent.push(`${r.method()} ${r.url()}`));
  await page.locator('#files').setInputFiles(PARK);
  await page.waitForURL(/own=/);
  await expect(page.locator('.stage canvas')).toBeVisible({ timeout: 30_000 });
  expect(sent).toEqual([]);
});

test('workouts from the old Trackr come over as a list, and are not raced', async ({ page }) => {
  await page.goto('/method/');
  await page.evaluate(() => {
    localStorage.setItem('trackr-apex-workouts', JSON.stringify([{ id: 'a1', type: 'jogging', date: '2025-05-02T07:00:00.000Z', distance: 5, duration: 27, description: '', coords: { lat: 1, lng: 1 }, route: [], weather: null, cadence: 160, pace: 5.4 }]));
    localStorage.setItem('workouts', JSON.stringify([{ id: 1234567890, type: 'cycling', date: '2024-01-10T07:00:00.000Z', distance: 20, duration: 55 }, 'rubbish']));
  });
  await page.goto('/runs/');
  await expect(page.locator('main')).toContainText('still holds 2 workouts from the old Trackr');
  await expect(page.locator('main')).toContainText('no recorded track, so they can’t race');
  await page.getByRole('button', { name: 'Bring them over' }).click();
  await expect(page.locator('table tbody tr')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Bring them over' })).toHaveCount(0);
});
