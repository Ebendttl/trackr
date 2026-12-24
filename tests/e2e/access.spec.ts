import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

/** Automatic checks find only some problems, but the ones they find are real. */
const problems = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(', ')}`);

for (const path of ['/?at=99', '/?race=ten&at=99', '/runs/', '/method/', '/guide/', '/nowhere/']) {
  test(`${path} passes the automatic accessibility checks`, async ({ page }) => {
    await page.goto(path);
    if (path.startsWith('/?')) await expect(page.locator('.rivals li').first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await problems(page)).toEqual([]);
  });
}

test('the share dialog, the table and a page with recordings pass too', async ({ page }) => {
  await page.goto('/?at=99');
  await page.getByText('See the strip as a table').click();
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  expect(await problems(page)).toEqual([]);
  await page.goto('/runs/');
  await page.locator('#files').setInputFiles(['park-1-dec.gpx', 'park-3-dec.gpx', 'broken.gpx'].map((f) => `public/samples/${f}`));
  await expect(page.locator('.route li')).toHaveCount(2);
  expect(await problems(page)).toEqual([]);
});

test('everything on the race page can be reached and used by keyboard, and shows where you are', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Safari only tabs to links when its owner turns that on');
  await page.goto('/?at=99');
  await expect(page.locator('.rivals li').first()).toBeVisible();
  const reached = new Set<string>();
  for (let i = 0; i < 45; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement;
      const ringed = [e, ...(e.id ? [document.querySelector<HTMLElement>(`label[for="${e.id}"]`)] : [])].some((x) => x && getComputedStyle(x).outlineStyle !== 'none' && parseFloat(getComputedStyle(x).outlineWidth) >= 2);
      return { name: e.id || e.textContent!.trim().slice(0, 30) || e.tagName, ringed, page: e === document.body };
    });
    if (at.page) break;
    expect(at.ringed, `${at.name} shows focus`).toBe(true);
    reached.add(at.name);
  }
  for (const must of ['line', 'files', 'Share', 'Race again', 'See the strip as a table']) expect([...reached]).toContain(must);
});
