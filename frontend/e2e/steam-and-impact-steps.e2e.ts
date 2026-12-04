import { expect, test } from '@playwright/test';

// An old steam stream (T in, T out, cp, no pressure) still shows all its
// fields; the common impact step moves every bar, points and years too.

test('old steam stream shows T in and cp; the common step moves every bar', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: /Try the example|Beispiel ausprobieren/ }).click();
  await expect(page).toHaveURL(/data-collection/);
  // Example 7's "Wärmequelle 1": steam entered with T in, T out, cp (no pressure).
  const card = page.locator('.se-card').first();
  await expect(card.locator('input').first()).toHaveValue('Wärmequelle 1', { timeout: 30_000 });
  await expect(card).toBeVisible({ timeout: 30_000 });
  const values = await card
    .locator('.se-value-field input')
    .evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  const labels = await card.locator('.se-value-field label').allTextContents();
  expect(values).toContain('103');
  expect(labels.join(' ')).toMatch(/cp/);
  await expect(card.locator('.se-steam-note')).toContainText(/Without a pressure|Ohne Druck/);

  await expect(async () => {
    await page
      .getByRole('link', { name: /Potential Analysis|Potenzialanalyse|Potentialanalyse/ })
      .first()
      .click();
    await expect(page).toHaveURL(/potential-analysis/, { timeout: 3000 });
  }).toPass({ timeout: 30_000 });
  const rows = page.locator('.econ-impact-row');
  await expect(rows.first()).toBeVisible({ timeout: 90_000 });
  const row = rows.filter({ hasText: /Electricity price change|Preisänderung Strom/ }).first();
  await expect(row.locator('input')).toHaveValue('1');
  const barLabels = async () =>
    page
      .locator('.js-plotly-plot', {
        hasText: /Change in net present value|Änderung des Kapitalwerts/,
      })
      .locator('.bartext')
      .allTextContents();
  const before = await barLabels();
  const common = page.locator('.econ-impact-step input');
  await common.fill('15');
  await expect(row.locator('input')).toHaveValue('1.5', { timeout: 15_000 });
  await expect(async () => expect(await barLabels()).not.toEqual(before)).toPass({
    timeout: 20_000,
  });
  const priceRow = rows.filter({ hasText: /^Electricity price\b|^Strompreis\b/ }).first();
  await expect(priceRow.locator('input')).toHaveValue('15');
  expect(errors).toEqual([]);
});
