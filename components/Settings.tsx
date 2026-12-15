'use client';

import { useEffect, useState } from 'react';
import { BOILERPLATE, DOCS } from '@/lib/docs';
import type { DocKey, Settings as SettingsT } from '@/lib/types';
import { api } from '@/lib/client/api';
import Dialog from './modals/Dialog';

type Template = { key: DocKey; content: string; source: 'custom' | 'boilerplate' | 'default' };

/** Settings: the default projects folder, the boilerplate folder, and the doc templates new drafts start from. */
export default function Settings({ onClose, onSaved }: { onClose: () => void; onSaved: (s: SettingsT) => void }) {
  const [root, setRoot] = useState('');
  const [boilerplate, setBoilerplate] = useState('');
  const [templates, setTemplates] = useState<Template[]>([]);
  const [tab, setTab] = useState<DocKey>('claude');
  const [draft, setDraft] = useState('');
  const [msg, setMsg] = useState('');
  const [notify, setNotify] = useState(true);

  useEffect(() => {
    void api<{ settings: SettingsT }>('/api/settings').then((r) => {
      if (!r.ok) return;
      setRoot(r.settings.projectsRoot);
      setBoilerplate(r.settings.boilerplateDir ?? '');
      setNotify(r.settings.notifications !== false);
    });
    void api<{ templates: Template[] }>('/api/templates').then((r) => {
      if (!r.ok) return;
      setTemplates(r.templates);
      setDraft(r.templates[0]?.content ?? '');
    });
  }, []);

  const current = templates.find((t) => t.key === tab);
  const dirty = current && draft !== current.content;

  const pick = (k: DocKey) => {
    if (dirty && !confirm('Discard your unsaved changes to this template?')) return;
    setTab(k);
    setDraft(templates.find((t) => t.key === k)?.content ?? '');
    setMsg('');
  };

  const saveTemplate = async (content: string | null) => {
    const r = await api<{ template: Template }>('/api/templates', { method: 'PUT', body: { key: tab, content } });
    if (!r.ok) return setMsg(r.error ?? 'Save failed');
    setTemplates((ts) => ts.map((t) => (t.key === tab ? r.template : t)));
    setDraft(r.template.content);
    setMsg(content === null ? 'Your version was removed.' : 'Saved.');
  };

  // Both folders decide which templates apply, so load the templates again after saving.
  const saveFolder = async (patch: Partial<SettingsT>, done: string) => {
    if (dirty && !confirm('Discard your unsaved changes to this template?')) return;
    const r = await api<{ settings: SettingsT }>('/api/settings', { method: 'PATCH', body: patch });
    if (!r.ok) return setMsg(r.error ?? 'Save failed');
    onSaved(r.settings);
    const t = await api<{ templates: Template[] }>('/api/templates');
    if (t.ok) {
      setTemplates(t.templates);
      setDraft(t.templates.find((x) => x.key === tab)?.content ?? '');
    }
    setMsg(done);
  };

  const saveNotify = async (on: boolean) => {
    setNotify(on);
    if (on && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
    const r = await api<{ settings: SettingsT }>('/api/settings', { method: 'PATCH', body: { notifications: on } });
    if (r.ok) onSaved(r.settings);
    const blocked = on && 'Notification' in window && Notification.permission === 'denied';
    setMsg(blocked ? 'Notifications are blocked for this site in the browser; allow them in its site settings.' : on ? 'Notifications on.' : 'Notifications off.');
  };

  return (
    <Dialog title="Settings" onClose={onClose} wide>
      <label className="check">
        <input type="checkbox" checked={notify} onChange={(e) => void saveNotify(e.target.checked)} />
        Notify me when Weeblet needs me or finishes while this tab is in the background
      </label>
      <label>
        Projects folder (every folder in it is listed as a project; new projects go here unless you pick another location)
        <span className="inline">
          <input value={root} onChange={(e) => setRoot(e.target.value)} />
          <button className="btn sm" onClick={() => void saveFolder({ projectsRoot: root }, 'Projects folder saved.')}>
            Save
          </button>
        </span>
      </label>
      <label>
        Boilerplate folder (its CLAUDE.md, TODO.md and docs are the templates for new projects)
        <span className="inline">
          <input value={boilerplate} onChange={(e) => setBoilerplate(e.target.value)} placeholder={`${root}\\${BOILERPLATE}`} />
          <button className="btn sm" onClick={() => void saveFolder({ boilerplateDir: boilerplate }, 'Boilerplate folder saved.')}>
            Save
          </button>
        </span>
      </label>
      <h3>Doc templates</h3>
      <div className="tabs" role="tablist">
        {DOCS.map((d) => (
          <button key={d.key} role="tab" aria-selected={tab === d.key} className={tab === d.key ? 'on' : ''} onClick={() => pick(d.key)}>
            {d.path}
            {templates.find((t) => t.key === d.key)?.source === 'custom' && <i title="Your version"> ★</i>}
          </button>
        ))}
      </div>
      <textarea className="mono" rows={16} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={`Template for ${tab}`} />
      <p className="hint">
        {current && { custom: 'This is your version, saved in Claude Studio. ', boilerplate: 'This comes from your boilerplate folder. ', default: "This is Claude Studio's default. " }[current.source]}
        Headings become the doc&apos;s sections; <code>&lt;!-- comments --&gt;</code> and <code>{'{{placeholders}}'}</code> tell Weeblet what goes there; <code>{'{{name}}'}</code> becomes the project name.
      </p>
      <div className="actions">
        <button className="btn primary" disabled={!dirty} onClick={() => saveTemplate(draft)}>
          Save template
        </button>
        {current?.source === 'custom' && (
          <button className="btn" onClick={() => saveTemplate(null)}>
            Remove my version
          </button>
        )}
        {msg && <span className="hint">{msg}</span>}
      </div>
    </Dialog>
  );
}
