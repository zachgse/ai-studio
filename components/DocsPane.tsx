'use client';

import { useCallback, useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { DOCS, docInfo } from '@/lib/docs';
import type { DocKey, Project } from '@/lib/types';
import { api } from '@/lib/client/api';

type DocFile = { key: DocKey; path: string; exists: boolean; content: string; mtime: number };

type Props = {
  project: Project;
  /** Some thread of this project is running: docs may change under us, so refresh. */
  busy: boolean;
  /** The drafting thread is still running. */
  drafting: boolean;
  pinned: DocKey[];
  onPin: (key: DocKey) => void;
  onOpenThread: (threadId: string) => void;
  onProjectChanged: () => void;
};

export default function DocsPane({ project, busy, drafting, pinned, onPin, onOpenThread, onProjectChanged }: Props) {
  const [docs, setDocs] = useState<DocFile[]>([]);
  const [tab, setTab] = useState<DocKey>('claude');
  const [edits, setEdits] = useState<Partial<Record<DocKey, string>>>({});
  const [view, setView] = useState<'preview' | 'edit'>('preview');
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    const r = await api<{ docs: DocFile[] }>(`/api/docs/${project.id}`);
    if (r.ok) setDocs(r.docs);
  }, [project.id]);

  useEffect(() => {
    void load();
  }, [load]);

  // While Weeblet works, docs can change on disk: refresh every few seconds and once at the end.
  useEffect(() => {
    if (!busy) return void load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [busy, load]);

  const shown = DOCS.filter((d) => project.docs.includes(d.key) || docs.find((f) => f.key === d.key)?.exists);
  const file = docs.find((d) => d.key === tab);
  const text = edits[tab] ?? file?.content ?? '';
  const dirty = edits[tab] !== undefined && edits[tab] !== file?.content;
  const missing = DOCS.filter((d) => docs.length && !docs.find((f) => f.key === d.key)?.exists);

  const save = async () => {
    const r = await api(`/api/docs/${project.id}`, { method: 'PUT', body: { key: tab, content: text } });
    if (!r.ok) return setMsg(r.error ?? 'Save failed');
    setEdits((e) => ({ ...e, [tab]: undefined }));
    setMsg('Saved.');
    await load();
  };

  const approve = async () => {
    if (Object.values(edits).some((v) => v !== undefined) && !confirm('You have unsaved doc edits. Approve without them?')) return;
    const r = await api<{ threadId: string }>(`/api/docs/${project.id}/approve`, { body: {} });
    if (!r.ok) return setMsg(r.error ?? 'Approve failed');
    onProjectChanged();
    onOpenThread(r.threadId);
  };

  const draftMissing = async () => {
    const brief = prompt(`Weeblet will read the code and draft: ${missing.map((d) => d.path).join(', ')}.\nAnything to add? (optional)`, '');
    if (brief === null) return;
    const r = await api<{ threadId: string }>(`/api/docs/${project.id}/draft`, { body: { docs: missing.map((d) => d.key), brief } });
    if (!r.ok) return setMsg(r.error ?? 'Could not start drafting');
    onProjectChanged();
    onOpenThread(r.threadId);
  };

  return (
    <div className="docs-pane">
      <p className="written hint">{shown.filter((d) => docs.find((f) => f.key === d.key)?.exists).length} of {shown.length} docs written</p>

      {project.docsReview && (
        <div className={`review${drafting ? ' busy' : ''}`}>
          {drafting ? (
            <p>Weeblet is drafting the docs…</p>
          ) : (
            <>
              <p>Review the drafts, edit anything, then start the build.</p>
              <div className="actions">
                <button className="btn primary" onClick={approve}>
                  Approve and start
                </button>
                <button className="btn" onClick={() => onOpenThread(project.docsReview!.threadId)}>
                  Open drafting thread
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <div className="tabs" role="tablist">
        {shown.map((d) => {
          const f = docs.find((x) => x.key === d.key);
          const unsaved = edits[d.key] !== undefined && edits[d.key] !== f?.content;
          return (
            <button key={d.key} role="tab" aria-selected={tab === d.key} className={`${tab === d.key ? 'on' : ''}${f?.exists ? '' : ' missing'}`} onClick={() => setTab(d.key)} title={d.about}>
              {d.key === 'claude' ? 'CLAUDE.md' : d.title}
              {unsaved && <i className="dot" aria-label="unsaved" />}
            </button>
          );
        })}
      </div>

      <div className="docbar">
        <code>{docInfo(tab).path}</code>
        <span className="grow" />
        <div className="seg" role="radiogroup" aria-label="Doc view">
          <button role="radio" aria-checked={view === 'preview'} className={view === 'preview' ? 'on' : ''} onClick={() => setView('preview')}>
            Preview
          </button>
          <button role="radio" aria-checked={view === 'edit'} className={view === 'edit' ? 'on' : ''} onClick={() => setView('edit')}>
            Edit
          </button>
        </div>
        <button className={`btn sm${pinned.includes(tab) ? ' primary' : ''}`} onClick={() => onPin(tab)} aria-pressed={pinned.includes(tab)} title="Ask Weeblet to read this doc with your next message">
          {pinned.includes(tab) ? 'Pinned' : 'Pin'}
        </button>
      </div>

      <div className="docbody">
        {!file?.exists && edits[tab] === undefined ? (
          <p className="hint">{drafting ? 'Not written yet.' : 'This doc does not exist yet. Switch to Edit to write it yourself.'}</p>
        ) : view === 'preview' ? (
          <div className="md">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
          </div>
        ) : (
          <textarea className="mono" value={text} onChange={(e) => setEdits((x) => ({ ...x, [tab]: e.target.value }))} aria-label={`Edit ${docInfo(tab).path}`} />
        )}
        {view === 'edit' && !file?.exists && edits[tab] === undefined && (
          <button className="btn sm" onClick={() => setEdits((x) => ({ ...x, [tab]: '' }))}>
            Start writing
          </button>
        )}
      </div>

      <div className="docfoot">
        <button className="btn primary sm" disabled={!dirty} onClick={save}>
          Save
        </button>
        {dirty && (
          <button className="btn sm" onClick={() => setEdits((e) => ({ ...e, [tab]: undefined }))}>
            Discard
          </button>
        )}
        {msg && <span className="hint">{msg}</span>}
        <span className="grow" />
        {!project.docsReview && missing.length > 0 && (
          <button className="btn sm" onClick={draftMissing} title={missing.map((d) => d.path).join(', ')}>
            Draft {missing.length} missing
          </button>
        )}
      </div>
    </div>
  );
}
