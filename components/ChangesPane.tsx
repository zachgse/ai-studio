'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ChangedFile, DiffLine } from '@/lib/diff';
import type { Project } from '@/lib/types';
import { api } from '@/lib/client/api';

type GitState = { repo: false } | { repo: true; branch: string; hasHead: boolean; files: (ChangedFile & { doc: boolean })[] };

type Props = {
  project: Project;
  /** Bumps when a run in this app finishes: time to re-read git status. */
  tick: number;
  onCount: (n: number) => void;
};

const LETTER: Record<ChangedFile['status'], string> = { added: 'A', modified: 'M', deleted: 'D', renamed: 'R', untracked: 'U', conflict: '!' };

/** Files changed since the last commit, each with its diff, and a commit box. */
export default function ChangesPane({ project, tick, onCount }: Props) {
  const [state, setState] = useState<GitState | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [lines, setLines] = useState<DiffLine[] | null>(null);
  const [message, setMessage] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api<{ git: GitState }>(`/api/git/${project.id}`);
    if (!r.ok) return setMsg(r.error ?? 'Could not read git status');
    setState(r.git);
    onCount(r.git.repo ? r.git.files.length : 0);
  }, [project.id, onCount]);

  // Re-read on mount, after each finished run, and when the window regains focus (edits made in VS Code).
  useEffect(() => {
    void load();
  }, [load, tick]);
  useEffect(() => {
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  // Keep the open diff current, or close it when the file no longer has changes.
  useEffect(() => {
    if (!open || !state?.repo) return setLines(null);
    if (!state.files.some((f) => f.path === open)) return setOpen(null);
    void api<{ lines: DiffLine[] }>(`/api/git/${project.id}/diff?path=${encodeURIComponent(open)}`).then((r) => setLines(r.ok ? r.lines : [{ kind: 'note', text: r.error ?? 'Could not load the diff' }]));
  }, [open, state, project.id]);

  const doCommit = async () => {
    if (!message.trim() || busy) return;
    setBusy(true);
    const r = await api<{ hash: string }>(`/api/git/${project.id}`, { body: { action: 'commit', message } });
    setBusy(false);
    if (!r.ok) return setMsg(r.error ?? 'Commit failed');
    setMessage('');
    setMsg(`Committed ${r.hash}.`);
    setOpen(null);
    await load();
  };

  const init = async () => {
    const r = await api(`/api/git/${project.id}`, { body: { action: 'init' } });
    setMsg(r.ok ? 'Git initialised.' : (r.error ?? 'git init failed'));
    await load();
  };

  if (!state) return <div className="changes"><p className="hint pad">Reading git status…</p></div>;
  if (!state.repo) {
    return (
      <div className="changes">
        <div className="pad">
          <p className="hint">This folder is not a git repository, so changes can&apos;t be tracked.</p>
          <button className="btn sm" onClick={init}>
            Initialise git
          </button>
          {msg && <p className="hint">{msg}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="changes">
      <div className="gitbar">
        <span className="chip" title="Current branch">
          {state.branch}
        </span>
        <span className="hint">{state.files.length ? `${state.files.length} changed${state.hasHead ? ' since last commit' : ' (no commits yet)'}` : 'No changes'}</span>
        <span className="grow" />
        <button className="icon" onClick={() => void load()} aria-label="Refresh">
          ↻
        </button>
      </div>

      <ul className="files">
        {state.files.map((f) => (
          <li key={f.path}>
            <button className={`file${open === f.path ? ' on' : ''}`} onClick={() => setOpen(open === f.path ? null : f.path)} aria-expanded={open === f.path}>
              <b className={`fs ${f.status}`} title={f.status}>
                {LETTER[f.status]}
              </b>
              <span className="fp" title={f.from ? `${f.from} → ${f.path}` : f.path}>
                {f.path}
              </span>
              {f.doc && <em className="st doc">doc</em>}
            </button>
            {open === f.path && (
              <div className="diff" role="region" aria-label={`Diff of ${f.path}`}>
                {!lines ? (
                  <p className="hint pad">Loading…</p>
                ) : (
                  <table>
                    <tbody>
                      {lines.map((l, i) =>
                        l.kind === 'hunk' || l.kind === 'note' ? (
                          <tr key={i} className={`d-${l.kind}`}>
                            <td colSpan={3}>{l.text}</td>
                          </tr>
                        ) : (
                          <tr key={i} className={`d-${l.kind}`}>
                            <td className="ln">{l.oldNo ?? ''}</td>
                            <td className="ln">{l.newNo ?? ''}</td>
                            <td className="code">
                              <span className="sign">{l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' '}</span>
                              {l.text}
                            </td>
                          </tr>
                        ),
                      )}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>

      <div className="commit">
        <label htmlFor="commit-msg">Commit message</label>
        <textarea id="commit-msg" rows={2} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="What changed, and why" />
        <div className="actions">
          <button className="btn primary sm" disabled={!message.trim() || !state.files.length || busy} onClick={doCommit}>
            {busy ? 'Committing…' : `Commit all ${state.files.length}`}
          </button>
          {msg && <span className="hint">{msg}</span>}
        </div>
      </div>
    </div>
  );
}
