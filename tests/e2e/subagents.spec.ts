import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Weeblet can start subagents like the CLI. The run must stay open until a background one reports back.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-sub-'));

test('a background subagent shows its steps and its result reaches the reply', async ({ page }) => {
  fs.writeFileSync(path.join(dir, 'secretword.txt'), 'marmalade-42');
  await page.goto('/');
  await page.getByRole('button', { name: '+ Add' }).click();
  await page.getByLabel('Folder path').fill(dir);
  await page.getByRole('button', { name: 'Add project' }).click();
  await expect(page.getByRole('heading', { name: path.basename(dir) })).toBeVisible();
  await page.getByLabel('Model').selectOption('sonnet');
  await page.getByLabel('Effort').selectOption('low');

  const box = page.getByLabel('Message', { exact: true });
  await box.fill(
    'Start one subagent in the background (run_in_background: true) that reads secretword.txt with the Read tool and reports its content. Do not read the file yourself. End your turn right after starting it. When it reports back, reply with: RESULT= followed by the content.',
  );
  await box.press('Enter');

  const row = page.locator('.tool', { hasText: 'Agent' }).first();
  await expect(row.locator('.sub')).toContainText(/[1-9]\d* step/);
  console.log('subagent:', await row.locator('.sub').textContent());
  await expect(page.locator('.msg.assistant', { hasText: /RESULT=\s*marmalade-42/ })).toBeVisible();
  await expect(page.locator('.working')).toHaveCount(0);
  await expect(page.locator('.tool.ok', { hasText: 'Agent' }).first()).toBeVisible();
  await row.locator('summary').click();
  await page.screenshot({ path: 'test-results/subagent.png' });
});
