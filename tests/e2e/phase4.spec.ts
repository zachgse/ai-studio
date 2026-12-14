import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Phase 4 smoke, with no model run: Weeblet idles, the meters render, `/` and `@` autocomplete,
// a project skill pin, and a pasted image. The live run states were checked in the browser.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-e2e-polish-'));

test.beforeAll(() => {
  fs.writeFileSync(path.join(dir, 'README.md'), '# Demo\n');
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src', 'readme-helper.ts'), 'export {};\n');
  const skill = path.join(dir, '.claude', 'skills', 'e2e-skill');
  fs.mkdirSync(skill, { recursive: true });
  fs.writeFileSync(path.join(skill, 'SKILL.md'), '---\nname: e2e-skill\ndescription: A skill that only exists in this test project.\n---\n# E2E\n');
});

test('weeblet, meters, autocomplete, pins, images', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Add' }).click();
  await page.getByLabel('Folder path').fill(dir);
  await page.getByRole('button', { name: 'Add project' }).click();

  await expect(page.locator('.wb.stage')).toHaveAttribute('data-pose', 'idle');
  await expect(page.locator('.top .wb.mini')).toBeVisible();
  await expect(page.locator('.top .usage')).toBeVisible();
  await expect(page).toHaveTitle('Claude Studio');

  const box = page.getByLabel('Message', { exact: true });

  // `/` lists skills, including the project's own; Enter makes it a chip and removes the token.
  await box.click();
  await box.pressSequentially('Please /e2e');
  await expect(page.getByRole('option', { name: /\/e2e-skill/ })).toBeVisible();
  await box.press('Enter');
  await expect(box).toHaveValue('Please ');
  const chip = page.locator('.composer .chip.skill', { hasText: '/e2e-skill' });
  await expect(chip).toBeVisible();

  // Pin it to the project: it stays after the message chips are cleared.
  await page.getByRole('button', { name: 'Pin skill e2e-skill to the project' }).click();
  await expect(page.locator('.composer .chip.skill.always', { hasText: '/e2e-skill' })).toBeVisible();

  // `@` lists project files, file-name matches first.
  await box.pressSequentially('read @readme');
  const options = page.getByRole('listbox', { name: 'Files' }).getByRole('option');
  await expect(options).toHaveCount(2); // the list for the whole word, not an earlier keystroke's
  await expect(options.first()).toHaveText('@README.md');
  await expect(options.nth(1)).toHaveText('@src/readme-helper.ts');
  await box.press('ArrowDown');
  await box.press('Tab');
  await expect(box).toHaveValue('Please read @src/readme-helper.ts ');

  // A pasted image shows as a thumbnail and can be removed.
  await box.evaluate(async (el) => {
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'dot.png', { type: 'image/png' }));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('.composer .thumb img')).toHaveCount(1);
  await page.getByRole('button', { name: 'Remove dot.png' }).click();
  await expect(page.locator('.composer .thumb')).toHaveCount(0);

  // Unpin, so the registry is left clean.
  await page.getByRole('button', { name: 'Unpin skill e2e-skill from the project' }).click();
  await expect(page.locator('.composer .chip.skill.always')).toHaveCount(0);
});
