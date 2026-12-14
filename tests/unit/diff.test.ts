import { describe, expect, it } from 'vitest';
import { addedFile, isDoc, parseDiff, parseStatus } from '@/lib/diff';

describe('parseStatus', () => {
  it('reads modified, added, deleted, untracked and renamed entries', () => {
    const out = [' M src/a.ts', 'A  src/b.ts', ' D old.txt', '?? notes.md', 'R  new.ts', 'was.ts', 'UU clash.ts', ''].join('\0');
    expect(parseStatus(out)).toEqual([
      { path: 'clash.ts', status: 'conflict' },
      { path: 'new.ts', from: 'was.ts', status: 'renamed' },
      { path: 'notes.md', status: 'untracked' },
      { path: 'old.txt', status: 'deleted' },
      { path: 'src/a.ts', status: 'modified' },
      { path: 'src/b.ts', status: 'added' },
    ]);
  });

  it('keeps paths with spaces', () => {
    expect(parseStatus('?? my file.md\0')).toEqual([{ path: 'my file.md', status: 'untracked' }]);
  });
});

describe('parseDiff', () => {
  it('numbers lines from the hunk header', () => {
    const text = ['diff --git a/x b/x', 'index 1..2 100644', '--- a/x', '+++ b/x', '@@ -3,3 +3,3 @@ fn', ' keep', '-old', '+new', ' end', '\\ No newline at end of file'].join('\n');
    expect(parseDiff(text)).toEqual([
      { kind: 'hunk', text: '@@ -3,3 +3,3 @@ fn' },
      { kind: 'ctx', text: 'keep', oldNo: 3, newNo: 3 },
      { kind: 'del', text: 'old', oldNo: 4 },
      { kind: 'add', text: 'new', newNo: 4 },
      { kind: 'ctx', text: 'end', oldNo: 5, newNo: 5 },
      { kind: 'note', text: 'No newline at end of file' },
    ]);
  });

  it('flags binary files', () => {
    expect(parseDiff('diff --git a/i.png b/i.png\nBinary files a/i.png and b/i.png differ')).toEqual([{ kind: 'note', text: 'Binary file changed.' }]);
  });
});

describe('addedFile and isDoc', () => {
  it('shows a new file as additions', () => {
    expect(addedFile('a\nb\n')).toEqual([
      { kind: 'hunk', text: '@@ -0,0 +1,2 @@ new file' },
      { kind: 'add', text: 'a', newNo: 1 },
      { kind: 'add', text: 'b', newNo: 2 },
    ]);
  });

  it('recognises the project docs', () => {
    expect(isDoc('CLAUDE.md')).toBe(true);
    expect(isDoc('docs/architecture.md')).toBe(true);
    expect(isDoc('docs\\database.md')).toBe(true);
    expect(isDoc('docs/sub/x.md')).toBe(false);
    expect(isDoc('README.md')).toBe(false);
  });
});
