'use client';

import { useEffect, useState } from 'react';
import { DOCS } from '@/lib/docs';
import type { DocKey, Settings as SettingsT } from '@/lib/types';
import { api } from '@/lib/client/api';
import Dialog from './modals/Dialog';

type Template = { key: DocKey; content: string; custom: boolean };

/** Settings: the projects root, and the doc templates new drafts start from. */
export default function Settings({ onClose, onSaved }: { onClose: () => void; onSaved: (s: SettingsT) => void }) {
  const [root, setRoot] = useState('');
  const [templates, setTemplates] = useState<Template[]>([]);
  const [tab, setTab] = useState<DocKey>('claude');
  const [draft, setDraft] = useState('');
  const [msg, setMsg] = useState('');
  const [notify, setNotify] = useState(true);

  useEffect(() => {
    void api<{ settings: SettingsT }>('/api/settings').then((r) => {
      if (!r.ok) return;
      setRoot(r.settings.projectsRoot);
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
    setMsg(content === null ? 'Reset to the default.' : 'Saved.');
  };

  const saveRoot = async () => {
    const r = await api<{ settings: SettingsT }>('/api/settings', { method: 'PATCH', body: { projectsRoot: root } });
    setMsg(r.ok ? 'Projects folder saved.' : (r.error ?? 'Save failed'));
    if (r.ok) onSaved(r.settings);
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
        Projects folder (new projects are created here)
        <span className="inline">
          <input value={root} onChange={(e) => setRoot(e.target.value)} />
          <button className="btn sm" onClick={saveRoot}>
            Save
          </button>
        </span>
      </label>
      <h3>Doc templates</h3>
      <div className="tabs" role="tablist">
        {DOCS.map((d) => (
          <button key={d.key} role="tab" aria-selected={tab === d.key} className={tab === d.key ? 'on' : ''} onClick={() => pick(d.key)}>
            {d.path}
            {templates.find((t) => t.key === d.key)?.custom && <i title="Your version"> ★</i>}
          </button>
        ))}
      </div>
      <textarea className="mono" rows={16} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={`Template for ${tab}`} />
      <p className="hint">
        Headings become the doc&apos;s sections; <code>&lt;!-- comments --&gt;</code> tell Weeblet what goes there; <code>{'{{name}}'}</code> becomes the project name.
      </p>
      <div className="actions">
        <button className="btn primary" disabled={!dirty} onClick={() => saveTemplate(draft)}>
          Save template
        </button>
        {current?.custom && (
          <button className="btn" onClick={() => saveTemplate(null)}>
            Reset to default
          </button>
        )}
        {msg && <span className="hint">{msg}</span>}
      </div>
    </Dialog>
  );
}
