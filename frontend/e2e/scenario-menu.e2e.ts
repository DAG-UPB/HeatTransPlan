import { expect, test } from '@playwright/test';

// The scenarios sit in the bars of parts 2, 3 and 4 (not in the page header);
// the first is "Scenario 1"; saving a new one and switching back works.

test("scenarios live in the parts' bars", async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: /Try the example|Beispiel ausprobieren/ }).click();
  await expect(page).toHaveURL(/data-collection/);
  await expect(async () => {
    await page
      .getByRole('link', { name: /Potential Analysis|Potenzialanalyse|Potentialanalyse/ })
      .first()
      .click();
    await expect(page).toHaveURL(/potential-analysis/, { timeout: 3000 });
  }).toPass({ timeout: 30_000 });
  const menus = page.locator('.pa-scenario-menu');
  await expect(menus.first()).toBeVisible({ timeout: 60_000 });
  await expect(menus.first()).toHaveText(/Scenario 1|Szenario 1/, { timeout: 30_000 });
  // In the bars of parts 2, 3 and 4, not in the page header.
  await expect(menus).toHaveCount(3, { timeout: 60_000 });
  await expect(page.locator('.pa-header-row .pa-scenario-bar')).toHaveCount(0);
  // Open on part 3's bar: the part stays open.
  const part3 = page.locator('details.pa-part').nth(1);
  await menus.nth(1).click();
  await expect(part3).toHaveAttribute('open', '');
  const pop = page.locator('.pa-scenario-pop');
  await expect(pop).toBeVisible();
  await pop.getByRole('button', { name: /Save as new|Als neues speichern/ }).click();
  await expect(menus.first()).toHaveText(/Scenario 2|Szenario 2/);
  await pop.getByRole('button', { name: /^(Scenario 1|Szenario 1)$/ }).click();
  await expect(menus.first()).toHaveText(/Scenario 1|Szenario 1/);
  await page.keyboard.press('Escape');
  await expect(pop).toBeHidden();
  expect(errors).toEqual([]);
});
