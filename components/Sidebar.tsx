'use client';

import { useState } from 'react';
import type { Project, ThreadInfo } from '@/lib/types';
import { api } from '@/lib/client/api';

type Props = {
  projects: Project[];
  projectId: string | null;
  threads: (ThreadInfo & { waiting: boolean })[];
  threadId: string | null;
  onProject: (id: string) => void;
  onThread: (id: string) => void;
  onNewThread: () => void;
  onNewProject: () => void;
  onProjectsChanged: () => void;
  onThreadsChanged: () => void;
  onThreadDeleted: (id: string) => void;
};

const STATE_LABEL: Record<string, string> = { running: 'working', waiting: 'needs you', error: 'error', interrupted: 'interrupted' };

export default function Sidebar(p: Props) {
  const [adding, setAdding] = useState(false);
  const [dir, setDir] = useState('');
  const [err, setErr] = useState('');

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    const r = await api<{ project: Project }>('/api/projects', { body: { dir } });
    if (!r.ok) return setErr(r.error ?? 'Could not add the folder');
    setDir('');
    setAdding(false);
    p.onProjectsChanged();
    p.onProject(r.project.id);
  };

  const removeProject = async (project: Project) => {
    if (!confirm(`Remove "${project.name}" from Claude Studio? The folder itself is not touched.`)) return;
    await api(`/api/projects/${project.id}`, { method: 'DELETE', body: {} });
    p.onProjectsChanged();
  };

  const rename = async (t: ThreadInfo) => {
    const title = prompt('Thread title', t.title);
    if (!title || !p.projectId) return;
    await api(`/api/threads/${t.id}?project=${p.projectId}`, { method: 'PATCH', body: { title } });
    p.onThreadsChanged();
  };

  const remove = async (t: ThreadInfo) => {
    if (!p.projectId || !confirm(`Delete "${t.title}"? This also deletes its Claude Code session file, so it can't be resumed in the CLI.`)) return;
    await api(`/api/threads/${t.id}?project=${p.projectId}`, { method: 'DELETE', body: {} });
    p.onThreadDeleted(t.id);
    p.onThreadsChanged();
  };

  return (
    <nav className="sidebar panel" aria-label="Projects and threads">
      <div className="ph">
        <h2>Projects</h2>
        <button className="btn sm primary" onClick={p.onNewProject}>
          + New
        </button>
        <button className="btn sm" onClick={() => setAdding((v) => !v)} aria-expanded={adding} title="Add a folder you already have">
          + Add
        </button>
      </div>
      {adding && (
        <form className="add" onSubmit={add}>
          <label htmlFor="dir">Folder path</label>
          <input id="dir" value={dir} onChange={(e) => setDir(e.target.value)} placeholder="C:\Users\...\Projects\my-app" autoFocus />
          {err && <p className="err">{err}</p>}
          <button className="btn primary sm" disabled={!dir.trim()}>
            Add project
          </button>
        </form>
      )}
      <ul className="projects">
        {p.projects.map((project) => (
          <li key={project.id} className={project.id === p.projectId ? 'on' : ''}>
            <div className="prow">
              <button className="pname" onClick={() => p.onProject(project.id)} title={project.dir}>
                {project.name}
              </button>
              <button className="icon" onClick={() => removeProject(project)} aria-label={`Remove ${project.name}`}>
                ×
              </button>
            </div>
            {project.id === p.projectId && (
              <>
                <button className="btn sm newthread" onClick={p.onNewThread}>
                  + New thread
                </button>
                <ul className="threads">
                  {p.threads.map((t) => (
                    <li key={t.id} className={t.id === p.threadId ? 'on' : ''}>
                      <button className="tname" onClick={() => p.onThread(t.id)}>
                        <span>{t.title}</span>
                        {(t.waiting || STATE_LABEL[t.state]) && <em className={`st ${t.waiting ? 'waiting' : t.state}`}>{t.waiting ? 'needs you' : STATE_LABEL[t.state]}</em>}
                        {t.external && <em className="st ext">CLI</em>}
                      </button>
                      <span className="tact">
                        <button className="icon" onClick={() => rename(t)} aria-label="Rename thread">
                          ✎
                        </button>
                        <button className="icon" onClick={() => remove(t)} aria-label="Delete thread">
                          ×
                        </button>
                      </span>
                    </li>
                  ))}
                  {!p.threads.length && <li className="none">No threads yet</li>}
                </ul>
              </>
            )}
          </li>
        ))}
        {!p.projects.length && <li className="none">No projects yet. Add a folder.</li>}
      </ul>
    </nav>
  );
}
