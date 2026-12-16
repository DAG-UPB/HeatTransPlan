import { expect, test } from '@playwright/test';

// Streams from a standard process model in a real browser: pick a model,
// see its P&ID, calculate on its example values, add the streams.

test('process model dialog: pick, calculate, add streams', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: /Try the example|Beispiel ausprobieren/ }).click();
  await expect(page).toHaveURL(/data-collection/);
  const firstCard = page.locator('.se-card');
  await expect(firstCard.first()).toBeVisible({ timeout: 30_000 });
  const before = await firstCard.count();
  await page
    .getByRole('button', { name: /^(Process model|Prozessmodell)$/ })
    .first()
    .click();
  const dialog = page.getByRole('dialog', {
    name: /Streams from a process model|Ströme aus einem Prozessmodell/,
  });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Continuous heating of fluid' }).click();
  // The P&ID, drawn by the app with the form's values.
  await expect(dialog.locator('.pm-pid-svg')).toBeVisible({ timeout: 15_000 });
  await expect(dialog.locator('.pm-pid-value').first()).toBeVisible();
  await dialog.getByRole('button', { name: /^(Calculate|Berechnen)$/ }).click();
  await expect(dialog.getByText('product heating')).toBeVisible({ timeout: 15_000 });
  await expect(
    dialog.getByRole('columnheader', { name: /T in \[°C\]|T ein \[°C\]/ })
  ).toBeVisible();
  await dialog.getByRole('button', { name: /Add 2 streams|2 Ströme übernehmen/ }).click();
  await expect(dialog).toBeHidden();
  await expect(firstCard).toHaveCount(before + 2);
  await expect(
    page
      .getByText(
        /From process model: Continuous heating of fluid|Aus Prozessmodell: Continuous heating of fluid/
      )
      .first()
  ).toBeVisible();
  expect(errors).toEqual([]);
});
