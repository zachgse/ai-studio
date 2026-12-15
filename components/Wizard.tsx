'use client';

import { useState } from 'react';
import { DOCS, STACK_PRESETS } from '@/lib/docs';
import type { DocKey, Project } from '@/lib/types';
import { api } from '@/lib/client/api';
import FolderPicker from './FolderPicker';
import Dialog from './modals/Dialog';

type Props = { projectsRoot: string; onClose: () => void; onCreated: (project: Project, threadId: string) => void };

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

/** New project: name, location, stack, which docs, and a Quick brief or Detailed notes. Weeblet drafts the docs. */
export default function Wizard({ projectsRoot, onClose, onCreated }: Props) {
  const [name, setName] = useState('');
  const [folder, setFolder] = useState('');
  const [folderEdited, setFolderEdited] = useState(false);
  // null until changed, so the default still applies if settings load after the wizard opens.
  const [picked, setPicked] = useState<string | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const [stack, setStack] = useState<string>(STACK_PRESETS[0]);
  const [docs, setDocs] = useState<DocKey[]>(DOCS.map((d) => d.key));
  const [mode, setMode] = useState<'quick' | 'detailed'>('quick');
  const [brief, setBrief] = useState('');
  const [notes, setNotes] = useState<Partial<Record<DocKey, string>>>({});
  const [model, setModel] = useState('');
  const [effort, setEffort] = useState('high');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const folderName = folderEdited ? folder : slug(name);
  const location = picked ?? projectsRoot;
  const ready = name.trim() && folderName && location.trim() && (mode === 'quick' ? brief.trim() : brief.trim() || Object.values(notes).some((n) => n?.trim()));

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setErr('');
    const r = await api<{ project: Project; threadId: string }>('/api/wizard', { body: { name, folder: folderName, location, stack, docs, mode, brief, notes, model, effort } });
    setBusy(false);
    if (!r.ok) return setErr(r.error ?? 'Could not create the project');
    onCreated(r.project, r.threadId);
  };

  return (
    <Dialog title="New project" onClose={onClose} wide>
      <form className="wizard" onSubmit={create}>
        <div className="row2">
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="My cool app" autoFocus />
          </label>
          <label>
            Folder
            <input
              value={folderName}
              onChange={(e) => {
                setFolderEdited(true);
                setFolder(e.target.value);
              }}
              placeholder="my-cool-app"
            />
          </label>
        </div>
        <div className="location">
          <label htmlFor="wizard-location">Location</label>
          <span className="inline">
            <input id="wizard-location" value={location} onChange={(e) => setPicked(e.target.value)} placeholder="D:\Work" spellCheck={false} />
            <button type="button" className="btn sm" aria-expanded={browsing} onClick={() => setBrowsing((v) => !v)}>
              Browse
            </button>
          </span>
          {browsing && (
            <FolderPicker
              key={projectsRoot} // start again if settings load after it opened
              start={location}
              onCancel={() => setBrowsing(false)}
              onPick={(p) => {
                setPicked(p);
                setBrowsing(false);
              }}
            />
          )}
        </div>
        <p className="where">
          Created in{' '}
          <code>
            {location.replace(/[\\/]+$/, '')}\{folderName || '…'}
          </code>
          , with git initialised.
        </p>

        <fieldset>
          <legend>Stack</legend>
          <div className="chips">
            {STACK_PRESETS.map((s) => (
              <button type="button" key={s} className={`chip pick${stack === s ? ' on' : ''}`} aria-pressed={stack === s} onClick={() => setStack(s)}>
                {s}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Docs</legend>
          <div className="docpicks">
            {DOCS.map((d) => (
              <label key={d.key} className="check" title={d.about}>
                <input
                  type="checkbox"
                  checked={docs.includes(d.key)}
                  disabled={d.required}
                  onChange={(e) => setDocs((s) => (e.target.checked ? [...s, d.key] : s.filter((k) => k !== d.key)))}
                />
                {d.path}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>How much do you want to write?</legend>
          <div className="seg" role="radiogroup" aria-label="Wizard mode">
            <button type="button" role="radio" aria-checked={mode === 'quick'} className={mode === 'quick' ? 'on' : ''} onClick={() => setMode('quick')}>
              Quick
            </button>
            <button type="button" role="radio" aria-checked={mode === 'detailed'} className={mode === 'detailed' ? 'on' : ''} onClick={() => setMode('detailed')}>
              Detailed
            </button>
          </div>
          <p className="hint">{mode === 'quick' ? 'A short brief. Weeblet completes the thought and drafts every doc.' : 'Notes for each doc. Weeblet expands them and keeps your decisions.'}</p>
          <label>
            {mode === 'quick' ? 'Brief' : 'Overall brief (optional)'}
            <textarea rows={mode === 'quick' ? 5 : 2} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="What do you want to build, and for whom?" />
          </label>
          {mode === 'detailed' &&
            DOCS.filter((d) => docs.includes(d.key)).map((d) => (
              <label key={d.key}>
                {d.path} <small>({d.about})</small>
                <textarea rows={2} value={notes[d.key] ?? ''} onChange={(e) => setNotes((n) => ({ ...n, [d.key]: e.target.value }))} />
              </label>
            ))}
        </fieldset>

        <div className="row2">
          <label>
            Model
            <select value={model} onChange={(e) => setModel(e.target.value)}>
              <option value="">Default model</option>
              <option value="opus">Opus</option>
              <option value="sonnet">Sonnet</option>
              <option value="haiku">Haiku</option>
            </select>
          </label>
          <label>
            Effort
            <select value={effort} onChange={(e) => setEffort(e.target.value)}>
              {['low', 'medium', 'high', 'xhigh', 'max'].map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </label>
        </div>

        {err && <p className="err">{err}</p>}
        <div className="actions">
          <button className="btn primary" disabled={!ready || busy}>
            {busy ? 'Creating…' : 'Create and draft docs'}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
