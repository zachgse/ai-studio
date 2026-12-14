import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Phase 3 smoke: a committed repo; Weeblet writes a file (Changes refreshes after the run);
// an outside edit shows as modified with a diff; Commit clears the list.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-e2e-git-'));
const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=E2E', '-c', 'user.email=e2e@example.invalid', ...args], { cwd: dir });

test.beforeAll(() => {
  git('init', '-q');
  fs.writeFileSync(path.join(dir, 'app.txt'), 'line one\nline two\n');
  fs.mkdirSync(path.join(dir, 'docs'));
  fs.writeFileSync(path.join(dir, 'docs', 'requirements.md'), '# Requirements\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'start');
  // The app commits with the user's own identity; give this throwaway repo one.
  git('config', 'user.name', 'E2E');
  git('config', 'user.email', 'e2e@example.invalid');
});

test('changes list, diff, commit', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Add' }).click();
  await page.getByLabel('Folder path').fill(dir);
  await page.getByRole('button', { name: 'Add project' }).click();
  await page.getByRole('tab', { name: /Changes/ }).click();
  await expect(page.locator('.gitbar')).toContainText('No changes');

  // A run that writes a file: the list refreshes when the run's result arrives.
  await page.getByRole('radio', { name: 'Auto-edit' }).click();
  await page.getByLabel('Model').selectOption('haiku');
  await page.getByLabel('Effort').selectOption('low');
  const box = page.getByLabel('Message', { exact: true });
  await box.fill('Create a file new.txt containing the word fresh. Nothing else.');
  await box.press('Enter');
  await expect(page.locator('.file', { hasText: 'new.txt' })).toBeVisible();

  // An outside edit (e.g. in VS Code) shows after the window regains focus.
  fs.writeFileSync(path.join(dir, 'app.txt'), 'line one\nline 2\n');
  fs.appendFileSync(path.join(dir, 'docs', 'requirements.md'), 'More scope.\n');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('.file', { hasText: 'app.txt' })).toBeVisible();
  await expect(page.locator('.file', { hasText: 'docs/requirements.md' }).locator('.st.doc')).toBeVisible();

  await page.locator('.file', { hasText: 'app.txt' }).click();
  await expect(page.locator('.diff tr.d-del')).toContainText('line two');
  await expect(page.locator('.diff tr.d-add')).toContainText('line 2');

  await page.getByLabel('Commit message').fill('E2E commit');
  await page.getByRole('button', { name: /Commit all/ }).click();
  await expect(page.locator('.commit')).toContainText('Committed');
  await expect(page.locator('.gitbar')).toContainText('No changes');
  expect(execFileSync('git', ['log', '--oneline', '-1'], { cwd: dir }).toString()).toContain('E2E commit');
});
