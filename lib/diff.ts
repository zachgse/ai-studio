// Git output parsing. Pure and client-safe, so it is unit-tested directly.

export type FileStatus = 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked' | 'conflict';
export type ChangedFile = { path: string; from?: string; status: FileStatus };

export type DiffLine =
  | { kind: 'hunk'; text: string }
  | { kind: 'add' | 'del' | 'ctx'; text: string; oldNo?: number; newNo?: number }
  | { kind: 'note'; text: string };

/** Parse `git status --porcelain=v1 -z --untracked-files=all`. Renames carry the old path in the next field. */
export function parseStatus(out: string): ChangedFile[] {
  const parts = out.split('\0');
  const files: ChangedFile[] = [];
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i];
    if (entry.length < 4) continue;
    const x = entry[0], y = entry[1];
    const path = entry.slice(3);
    if (x === '?' && y === '?') files.push({ path, status: 'untracked' });
    else if (x === 'R' || y === 'R' || x === 'C') files.push({ path, from: parts[++i], status: 'renamed' });
    else if (x === 'U' || y === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D')) files.push({ path, status: 'conflict' });
    else if (x === 'D' || y === 'D') files.push({ path, status: 'deleted' });
    else if (x === 'A') files.push({ path, status: 'added' });
    else files.push({ path, status: 'modified' });
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

/** Parse one file's unified diff into lines with old/new line numbers. */
export function parseDiff(text: string): DiffLine[] {
  const out: DiffLine[] = [];
  let oldNo = 0, newNo = 0, inHunk = false;
  for (const line of text.split('\n')) {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(line);
    if (h) {
      oldNo = Number(h[1]);
      newNo = Number(h[2]);
      inHunk = true;
      out.push({ kind: 'hunk', text: line });
      continue;
    }
    if (!inHunk) {
      if (line.startsWith('Binary files')) out.push({ kind: 'note', text: 'Binary file changed.' });
      continue;
    }
    if (line.startsWith('+')) out.push({ kind: 'add', text: line.slice(1), newNo: newNo++ });
    else if (line.startsWith('-')) out.push({ kind: 'del', text: line.slice(1), oldNo: oldNo++ });
    else if (line.startsWith(' ')) out.push({ kind: 'ctx', text: line.slice(1), oldNo: oldNo++, newNo: newNo++ });
    else if (line.startsWith('\\')) out.push({ kind: 'note', text: line.slice(2) });
  }
  return out;
}

/** A new file shown as all additions. */
export function addedFile(content: string): DiffLine[] {
  const lines = content.replace(/\n$/, '').split('\n');
  return [{ kind: 'hunk', text: `@@ -0,0 +1,${lines.length} @@ new file` }, ...lines.map((text, i) => ({ kind: 'add' as const, text, newNo: i + 1 }))];
}

/** CLAUDE.md, TODO.md and docs/*.md get a "doc" badge. */
export const isDoc = (p: string) => /^(CLAUDE\.md|TODO\.md|docs\/[^/]+\.md)$/i.test(p.replace(/\\/g, '/'));
