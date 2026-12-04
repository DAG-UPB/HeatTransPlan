import { expect, test } from '@playwright/test';

// The path every study takes: the example in, the analysis run, the report out.
// Catches what unit tests cannot: a page that does not render, a request the
// backend refuses, a report that does not come back.
test('example → analysis → report', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/');
  await page.getByRole('button', { name: 'Try the example' }).click();
  await expect(page).toHaveURL(/data-collection/);

  await expect(async () => {
    await page.getByRole('link', { name: 'Potential Analysis' }).first().click();
    await expect(page).toHaveURL(/potential-analysis/, { timeout: 3000 });
  }).toPass({ timeout: 30_000 });

  // The analysis runs on its own for the selected streams: pinch, then the
  // heat pump optimization with its filters.
  await expect(page.getByText('Pinch Temperature').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Select All' })).toBeVisible({ timeout: 60_000 });

  // The connection the streams call for ("Try the example" opens example 7):
  // more than one stream and air or product on both sides, so a water
  // circuit on each.
  await expect(page.getByText(/Preselected from the streams: Indirect both/)).toBeVisible();

  // The default pump with the 4-temperature model: Butane_2 at 113 °C, COP 4.04.
  await expect(page.getByText(/Butane_2 cools the waste heat to 50\.4 °C/)).toBeVisible();
  await expect(page.getByText(/COP 4\.04/).first()).toBeVisible();

  // The heat pump in detail: the drawing, then the calculation and the model.
  await page.getByRole('button', { name: 'Heat pump in detail' }).click();
  await expect(page.getByText('Condenser').first()).toBeVisible();
  await page.getByRole('tab', { name: 'Calculation of integration temperatures' }).click();
  await expect(
    page.getByRole('tab', { name: 'Calculation of integration temperatures' })
  ).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'COP model & optimization' }).click();
  await expect(page.getByRole('tab', { name: 'COP model & optimization' })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await page.getByRole('button', { name: 'Hide details' }).click();
  await expect(page.getByRole('button', { name: 'Heat pump in detail' })).toBeVisible();

  const download = page.waitForEvent('download', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Report' }).click();
  const report = await download;
  expect(report.suggestedFilename()).toBe('heat_integration_report.html');
  const html = await (await report.createReadStream()).toArray();
  expect(Buffer.concat(html).toString()).toContain('Pinch');

  expect(errors).toEqual([]);
});
