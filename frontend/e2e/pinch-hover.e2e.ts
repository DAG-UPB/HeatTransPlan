import { expect, test, type Locator } from '@playwright/test';

// The pinch chart in a real browser: hovering a point on a curve shows its
// label with the streams there, and it stays while the mouse rests. The hovered
// temperature's dotted line is drawn behind the chart (it once redrew the
// whole chart on every mouse move, which wiped the label).
test('pinch chart: a point shows its streams on hover', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: /Try the example|Beispiel ausprobieren/ }).click();
  await expect(page).toHaveURL(/data-collection/);
  await page
    .getByRole('link', { name: /Potential Analysis|Potenzialanalyse|Potentialanalyse/ })
    .first()
    .click();
  const chart = page
    .locator('.js-plotly-plot', { hasText: /Grand Composite Curve|Großverbundkurve/ })
    .first();
  await expect(chart).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  // A point of the first curve with markers (the hot composite curve).
  const point = chart.locator('.scatterlayer .trace path.point').first();
  await expect(point).toBeVisible();
  await point.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const box = (await point.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x - 30, y - 30);
  await page.mouse.move(x - 2, y - 1, { steps: 8 });
  await page.mouse.move(x, y, { steps: 3 });
  await page.waitForTimeout(600);
  const label = chart.locator('.hoverlayer .hovertext');
  await expect(label.first()).toBeVisible({ timeout: 3000 });
  await expect(label.first()).toContainText(
    /Streams at this temperature|Ströme bei dieser Temperatur/
  );
  // Still there after the mouse rested (no redraw wiped it).
  await page.waitForTimeout(800);
  await expect(label.first()).toBeVisible();
  // The dotted temperature line runs through the hovered point (within 3 px).
  const line = page.locator('.pa-hover-line').first();
  await expect(line).toBeVisible();
  const lb = (await line.boundingBox())!;
  expect(Math.abs(lb.y - y)).toBeLessThan(3);
  // The notes lie behind the chart, so Plotly's label is drawn over them.
  expect(await page.locator('.pa-hover-layer').evaluate((el) => getComputedStyle(el).zIndex)).toBe(
    '-1'
  );

  // A point of the grand composite curve: its label too.
  const hover = async (pt: Locator) => {
    // In view first: on a small window the point may lie below it.
    await pt.scrollIntoViewIfNeeded();
    const b = (await pt.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2 - 25, b.y + b.height / 2 - 25);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
    await page.waitForTimeout(500);
  };
  await hover(chart.locator('.scatterlayer .trace path.point').last());
  await expect(label.first()).toBeVisible();
  await expect(label.first()).toContainText(
    /Streams at this temperature|Ströme bei dieser Temperatur/
  );

  // Off the chart: label, line and notes are gone.
  await page.mouse.move(5, 5);
  await page.waitForTimeout(400);
  await expect(page.locator('.pa-hover-line')).toHaveCount(0);

  // Real temperatures (not shifted): the hot and the cold line on the left, one on the right.
  await page
    .getByLabel(/Show shifted composite curves|Verschobene Verbundkurven anzeigen/i)
    .uncheck();
  // The chart redraws for the real temperatures; hover again until it has
  // (a slow machine may still be drawing at the first move).
  await expect(async () => {
    await hover(chart.locator('.scatterlayer .trace path.point').first());
    await expect(page.locator('.pa-hover-line')).toHaveCount(3, { timeout: 1500 });
  }).toPass({ timeout: 20_000 });
  await expect(label.first()).toBeVisible();
  expect(errors).toEqual([]);
});
