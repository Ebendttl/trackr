import { expect, type Page, test } from '@playwright/test';
import { FILES, STEPS } from '../../src/app/pages/steps';

/** Does every step of the test guide as a person would, and checks what the guide promises. */
const verdict = (page: Page) => page.locator('.answer h2');
const says = (id: string) => STEPS.find((s) => s.id === id)!;

test('every step of the test guide comes true', async ({ page, context }, info) => {
  test.setTimeout(120_000);
  const done: string[] = [];
  const step = (id: string, body: () => Promise<void>) => test.step(says(id).do, body).then(() => done.push(id));
  const saved: Record<string, string> = {};

  await page.goto('/guide/');
  for (const { file, name } of FILES) {
    const waiting = page.waitForEvent('download');
    await page.getByRole('link', { name, exact: true }).click();
    saved[file] = info.outputPath(file);
    await (await waiting).saveAs(saved[file]!);
  }
  const park = FILES.filter((f) => f.file.startsWith('park')).map((f) => saved[f.file]!);

  await step('race', async () => {
    await page.goto(says('race').link!.to);
    await expect(verdict(page)).toHaveText('Sunday beat Tuesday by 9.0 seconds', { timeout: 30_000 });
  });
  await step('close', async () => {
    await expect(page.locator('.rivals')).toContainText('Sunday against');
    await page.locator('.rivals').getByRole('button', { name: /Thursday/ }).click();
    await expect(verdict(page)).toHaveText('Too close to call');
    await expect(page.locator('.answer')).toContainText('it would take a gap of about 2 seconds');
    await expect(page.locator('.answer')).toContainText('Sunday wins 16');
  });
  const line = page.getByRole('slider');
  await step('line', async () => {
    await line.scrollIntoViewIfNeeded();
    const box = (await line.boundingBox())!;
    await page.mouse.move(box.x + box.width - 6, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(page.locator('.answer')).not.toContainText(/ beat .* by|wins \d/);
  });
  await step('keys', async () => {
    await line.press('End');
    await line.press('ArrowLeft');
    await expect(line).toHaveAttribute('aria-valuetext', /1,137/);
    await line.press('End');
    await expect(line).toHaveAttribute('aria-valuetext', /finish/i);
  });
  await step('laps', async () => {
    await page.goto(says('laps').link!.to + '&at=99');
    await page.locator('.rivals li button').nth(4).click();
    await expect(page.locator('.rivals li button[aria-pressed="true"]')).toHaveCount(1);
  });
  await step('share', async () => {
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save picture' }).click();
    expect((await waiting).suggestedFilename()).toBe('trackr.png');
  });
  await step('files', async () => {
    await page.goto(says('files').link!.to);
    await page.locator('#files').setInputFiles(park);
    await expect(page.locator('.route li')).toHaveCount(3);
    await page.getByRole('link', { name: 'Race these 3' }).click();
    await expect(page.getByText('Simulated race', { exact: true })).toBeVisible();
    await expect(page.locator('.stage canvas')).toBeVisible({ timeout: 30_000 });
  });
  await step('broken', async () => {
    await page.goto('/runs/');
    await page.locator('#files').setInputFiles(saved['broken.gpx']!);
    await expect(page.locator('.add')).toContainText('Export the activity, not the route');
    await expect(page.locator('.route li')).toHaveCount(3);
  });
  await step('reload', async () => {
    const again = await context.newPage();
    await page.close();
    await again.goto(says('reload').link!.to);
    await expect(again.locator('.route li')).toHaveCount(3);
    page = again;
  });
  // The offline test switches the server itself off, which is stricter than flight mode.
  done.push('offline');
  await step('delete', async () => {
    await page.getByRole('button', { name: 'Delete everything…' }).click();
    await page.getByRole('button', { name: 'Yes, delete everything' }).click();
    await expect(page.locator('main')).toContainText('Nothing here yet');
    await page.reload();
    await expect(page.locator('main')).toContainText('Nothing here yet');
  });
  expect(done).toEqual(STEPS.map((s) => s.id));
});
