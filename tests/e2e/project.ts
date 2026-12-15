import { expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** An empty project folder inside its own temporary projects folder. */
export function makeProject(prefix: string): string {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), prefix)), 'demo-app');
  fs.mkdirSync(dir);
  return dir;
}

/** Point the app at that projects folder and pick the project from the list. */
export async function openProject(page: Page, dir: string): Promise<void> {
  const r = await page.request.patch('/api/settings', { data: { projectsRoot: path.dirname(dir) } });
  expect(r.ok()).toBe(true);
  await page.goto('/');
  await page.getByRole('button', { name: path.basename(dir), exact: true }).click();
}
