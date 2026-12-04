import { expect, test } from '@playwright/test';

// The scenarios as pills in the page header, next to the stream selection:
// "Scenario 1" first; + adds the next; a click switches; a double click
// renames; Save / Load / Report stay at the right end; still in view after
// scrolling.
test('scenarios and streams sit in the page header', async ({ page }) => {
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
  const header = page.locator('.pa-header-row');
  const active = header.locator('.pa-spill.active');
  await expect(active).toHaveText(/Scenario 1|Szenario 1/, { timeout: 60_000 });
  await expect(header.locator('.pa-drawer-btn', { hasText: /Streams|Ströme/ })).toHaveCount(1);
  // Save / Load / Report at the right end of the header.
  const hb = (await header.boundingBox())!;
  const ab = (await header.locator('.pa-header-actions').boundingBox())!;
  expect(hb.x + hb.width - (ab.x + ab.width)).toBeLessThan(40);
  // + adds the next scenario and makes it the one in use.
  await header.locator('.pa-spill-add').click();
  await expect(active).toHaveText(/Scenario 2|Szenario 2/);
  await expect(header.locator('.pa-spill')).toHaveCount(2);
  // A click switches back.
  await header.locator('.pa-spill-name', { hasText: /Scenario 1|Szenario 1/ }).click();
  await expect(active).toHaveText(/Scenario 1|Szenario 1/);
  // A double click renames.
  await header.locator('.pa-spill-name', { hasText: /Scenario 2|Szenario 2/ }).dblclick();
  const edit = header.locator('.pa-spill-edit');
  await edit.fill('Winter');
  await edit.press('Enter');
  await expect(header.locator('.pa-spill-name', { hasText: 'Winter' })).toHaveCount(1);
  // × deletes.
  await header.locator('.pa-spill', { hasText: 'Winter' }).locator('.pa-spill-x').click();
  await expect(header.locator('.pa-spill')).toHaveCount(1);
  // Still at the top after scrolling down; the streams open from there.
  await page.mouse.wheel(0, 4000);
  await page.waitForTimeout(500);
  await expect(header.locator('.pa-spill').first()).toBeInViewport();
  await header.locator('.pa-drawer-btn', { hasText: /Streams|Ströme/ }).click();
  await expect(page.locator('.pa-drawer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.pa-drawer')).toBeHidden();
  expect(errors).toEqual([]);
});
