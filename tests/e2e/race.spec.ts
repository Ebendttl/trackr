import { expect, type Page, test } from '@playwright/test';

const verdict = (page: Page) => page.locator('.answer h2');
const done = async (page: Page, address = '/?at=99') => {
  await page.goto(address);
  await expect(page.locator('.rivals li').first()).toBeVisible();
};

test('the demo plays by itself, is marked as simulated, and ends in a verdict', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Simulated race', { exact: true })).toBeVisible();
  await expect(page.locator('.stage canvas')).toBeVisible();
  await expect(verdict(page)).toHaveText('Did you really go faster?');
  await expect(verdict(page)).toHaveText('Sunday beat Tuesday by 9.0 seconds', { timeout: 30_000 });
});

test('it can be skipped, and raced again', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Skip to the finish' }).click();
  await expect(verdict(page)).toHaveText('Sunday beat Tuesday by 9.0 seconds');
  await page.getByRole('button', { name: 'Race again' }).click();
  await expect(verdict(page)).toHaveText('Did you really go faster?');
});

test('a close pair is too close to call, and says what would have been enough', async ({ page }) => {
  await done(page);
  await page.getByRole('button', { name: /^Thursday/ }).click();
  await expect(verdict(page)).toHaveText('Too close to call');
  await expect(page.locator('.needed')).toHaveText('With this GPS, it would take a gap of about 2 seconds to name a winner. We measured 0.6.');
  await expect(page.locator('.answer')).toContainText('Of 20 ways the GPS could be read, Sunday wins 16.');
});

test('either run can be changed, and choosing the same one swaps them', async ({ page }) => {
  await done(page);
  await page.getByLabel('Blue run').selectOption('Tuesday');
  await expect(page.getByLabel('Yellow run')).toHaveValue('2');
  await expect(verdict(page)).toHaveText('Sunday beat Tuesday by 9.0 seconds');
});

test('the line works by key, by dragging and on the little map', async ({ page }) => {
  await done(page);
  const line = page.locator('#line');
  const says = page.locator('label[for=line]');
  await line.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(says).toHaveText('At 1,137 m of 1,147');
  await page.keyboard.press('End');
  await expect(says).toHaveText('At the finish, 1,147 m');
  const box = (await line.boundingBox())!;
  await page.mouse.move(box.x + box.width - 7, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(verdict(page)).toContainText('seconds ahead of');
  const before = await says.textContent();
  await page.locator('svg.map').click({ position: { x: 12, y: 30 } });
  await expect(says).not.toHaveText(before!);
});

test('ten laps race, with only two in colour', async ({ page, isMobile }) => {
  await done(page);
  await page.locator(isMobile ? '.rivals .races' : '.top .races').getByText('Ten laps').click();
  await page.getByRole('button', { name: 'Skip to the finish' }).click();
  await expect(page.locator('.rivals li')).toHaveCount(9);
  await page.getByRole('button', { name: /^Lap 2/ }).click();
  await expect(verdict(page)).toHaveText(/^Lap 2 beat Lap 10 by 11\.\d seconds$/);
});

test('the strip can be read as a table', async ({ page }) => {
  await done(page);
  await page.getByText('See the strip as a table').click();
  await expect(page.locator('.reading table tbody tr')).toHaveCount(3);
  await expect(page.locator('.reading table')).toContainText('Too close to call');
});

test.describe('with motion turned down', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('it opens on the finished strip', async ({ page }) => {
    await page.goto('/');
    await expect(verdict(page)).toHaveText('Sunday beat Tuesday by 9.0 seconds', { timeout: 4000 });
  });
});

test('sharing leaves the route out, then hides its ends, and always keeps the label', async ({ page }) => {
  await done(page);
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Add the shape of the route')).not.toBeChecked();
  await expect(dialog.getByLabel('Hide the road near each start and end')).toBeChecked();
  const picture = () => dialog.locator('canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL().length);
  await expect.poll(picture).toBeGreaterThan(50_000);
  const saved = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Save picture' }).click();
  expect((await saved).suggestedFilename()).toBe('trackr.png');
  await dialog.getByLabel('Add the shape of the route').check();
  await dialog.getByLabel('Hide the road near each start and end').uncheck();
  await expect(dialog).toContainText('This shows where you set off');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('the tour waits to be asked, walks its stops and does not come back', async ({ page }) => {
  await done(page);
  const tour = page.getByLabel('Tour');
  await expect(tour).toContainText('New here?');
  await tour.getByRole('button', { name: 'Show me' }).click();
  for (let i = 0; i < 4; i++) await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour).toContainText('5 of 5');
  await tour.getByRole('button', { name: 'Finish' }).click();
  await page.reload();
  await expect(page.locator('.rivals li').first()).toBeVisible();
  await page.waitForTimeout(3000);
  await expect(tour).toHaveCount(0);
});

test('nothing is asked of any other site, and nothing goes wrong on any page', async ({ page, baseURL }) => {
  const wrong: string[] = [];
  page.on('request', (r) => !/^(data|blob):/.test(r.url()) && !r.url().startsWith(baseURL!) && wrong.push(r.url()));
  page.on('pageerror', (e) => wrong.push(e.message));
  page.on('console', (m) => m.type() === 'error' && wrong.push(m.text()));
  for (const path of ['/?at=99', '/runs/', '/method/', '/guide/']) {
    await page.goto(path);
    await page.locator('footer nav').scrollIntoViewIfNeeded();
    await expect(page.locator('.finish strong')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} must not scroll sideways`).toBeLessThanOrEqual(0);
  }
  expect(wrong).toEqual([]);
});
