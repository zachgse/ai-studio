import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Phase 2 smoke: Quick wizard → docs drafted → edit one → Approve and start → the build message is sent.
// New projects go into a temp folder, never the real projects folder.
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-e2e-root-'));
// The project goes into a folder outside the projects root, picked in the wizard.
const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-e2e-other-'));
fs.mkdirSync(path.join(elsewhere, 'Clients'));

test('wizard drafts docs, edit, approve', async ({ page, request }) => {
  const r = await request.patch('/api/settings', { data: { projectsRoot: root }, headers: { 'content-type': 'application/json' } });
  expect(r.ok()).toBe(true);

  await page.goto('/');
  await page.getByRole('button', { name: '+ New' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByPlaceholder('My cool app').fill('E2E Notes');
  // Keep the run small: only the two required docs.
  for (const p of ['docs/architecture.md', 'docs/database.md', 'docs/design-system.md', 'docs/implementation.md', 'TODO.md']) {
    await dialog.locator('label.check', { hasText: p }).locator('input').uncheck();
  }
  // Pick a location with the folder browser.
  await dialog.getByLabel('Location').fill(elsewhere);
  await dialog.getByRole('button', { name: 'Browse' }).click();
  await dialog.getByRole('button', { name: 'Clients', exact: true }).click();
  await expect(dialog.getByText('No folders in here.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Use this folder' }).click();
  await expect(dialog.getByLabel('Location')).toHaveValue(path.join(elsewhere, 'Clients'));
  await dialog.getByPlaceholder('What do you want to build, and for whom?').fill('A tiny notes page for one person, saved in localStorage. Keep the docs very short.');
  await dialog.locator('label', { hasText: 'Model' }).locator('select').selectOption('haiku');
  await dialog.locator('label', { hasText: 'Effort' }).locator('select').selectOption('low');
  await dialog.getByRole('button', { name: 'Create and draft docs' }).click();

  const dir = path.join(elsewhere, 'Clients', 'e2e-notes');
  await expect(page.locator('.review')).toContainText('drafting');
  await expect(page.getByRole('button', { name: 'Approve and start' })).toBeVisible({ timeout: 150_000 });
  expect(fs.existsSync(path.join(dir, 'CLAUDE.md'))).toBe(true);
  expect(fs.existsSync(path.join(dir, 'docs', 'requirements.md'))).toBe(true);
  expect(fs.existsSync(path.join(dir, '.git'))).toBe(true);

  // Edit requirements.md in the docs pane and save.
  await page.getByRole('tab', { name: /Requirements/ }).click();
  await page.getByRole('radio', { name: 'Edit', exact: true }).click();
  const editor = page.getByLabel('Edit docs/requirements.md');
  await editor.fill(`${await editor.inputValue()}\nE2E edit marker.`);
  await page.locator('.docfoot').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.docfoot')).toContainText('Saved.');
  expect(fs.readFileSync(path.join(dir, 'docs', 'requirements.md'), 'utf8')).toContain('E2E edit marker.');

  // Approve: the banner goes, and the build message shows in the chat.
  await page.getByRole('button', { name: 'Approve and start' }).click();
  await expect(page.locator('.review')).toHaveCount(0);
  await expect(page.locator('.msg.user', { hasText: 'The docs are approved' })).toBeVisible();

  // Stop the build: this test only checks that it starts.
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('.working')).toHaveCount(0);
});
