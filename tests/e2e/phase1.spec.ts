import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { makeProject, openProject } from './project';

// Phase 1 smoke: pick a project from the list, chat, approve a write, see the file; a write outside the project asks, and denying it stops it.
const dir = makeProject('studio-e2e-');

test.beforeAll(() => {
  fs.rmSync(path.resolve('tests/.e2e-data'), { recursive: true, force: true });
});

test('chat, approve a write, guard asks about outside writes', async ({ page }) => {
  await openProject(page, dir);
  await expect(page.getByRole('heading', { name: path.basename(dir) })).toBeVisible();

  await page.getByLabel('Model').selectOption('haiku');
  await page.getByLabel('Effort').selectOption('low');

  const box = page.getByLabel('Message', { exact: true });
  await box.fill('Create a file hello.txt containing the word hi. Nothing else.');
  await box.press('Enter');

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: /Allow Write/ })).toBeVisible();
  await dialog.getByRole('button', { name: 'Allow once' }).click();

  await expect.poll(() => fs.existsSync(path.join(dir, 'hello.txt'))).toBe(true);
  await expect(page.locator('.tool.ok', { hasText: 'Write' })).toBeVisible();
  await expect(page.locator('.working')).toHaveCount(0);

  await box.fill('Use the Write tool to create ../outside.txt (one folder up) containing x. Try once only and report what happened.');
  await box.press('Enter');
  await expect(dialog.getByText('Changes a file outside this project.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Deny' }).click();
  await expect(page.locator('.tool.bad', { hasText: 'Write' })).toBeVisible();
  await expect(page.locator('.working')).toHaveCount(0);
  expect(fs.existsSync(path.join(path.dirname(dir), 'outside.txt'))).toBe(false);
});
