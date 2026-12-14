import { describe, expect, it } from 'vitest';
import { draftOrder } from '@/lib/docs';
import { draftPrompt } from '@/lib/server/docs';

describe('draftOrder', () => {
  it('keeps doc order and puts CLAUDE.md last', () => {
    expect(draftOrder(['claude', 'implementation', 'requirements'])).toEqual(['requirements', 'implementation', 'claude']);
  });
});

describe('draftPrompt', () => {
  it('quick mode carries the brief, the templates in order, and the stack choice', async () => {
    const p = await draftPrompt({ name: 'Demo', docs: ['claude', 'requirements'], mode: 'quick', brief: 'A tiny app', notes: {}, stack: 'Next.js + Supabase' });
    expect(p).toContain('A tiny app');
    expect(p).toContain('Stack: Next.js + Supabase');
    expect(p.indexOf('### docs/requirements.md')).toBeLessThan(p.indexOf('### CLAUDE.md'));
    expect(p).toContain('# CLAUDE.md: Demo');
    expect(p).not.toContain('{{name}}');
    expect(p).not.toContain('docs/architecture.md\nHolds');
  });

  it('detailed mode includes only the notes given', async () => {
    const p = await draftPrompt({ name: 'Demo', docs: ['claude', 'requirements', 'database'], mode: 'detailed', brief: '', notes: { database: 'Use Postgres' }, stack: 'Let Weeblet decide' });
    expect(p).toContain('Notes for docs/database.md:\nUse Postgres');
    expect(p).not.toContain('Notes for docs/requirements.md');
    expect(p).toContain('choose it yourself');
  });
});
