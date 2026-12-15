'use client';

import type { Project, ThreadInfo } from '@/lib/types';
import { api } from '@/lib/client/api';

type Props = {
  projectsRoot: string;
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
      </div>
      <ul className="projects">
        {p.projects.map((project) => (
          <li key={project.id} className={project.id === p.projectId ? 'on' : ''}>
            <div className="prow">
              <button className="pname" onClick={() => p.onProject(project.id)} title={project.dir}>
                {project.name}
              </button>
              {!project.found && (
                <button className="icon" onClick={() => removeProject(project)} aria-label={`Remove ${project.name}`}>
                  ×
                </button>
              )}
            </div>
            {project.id === p.projectId && (
              <>
                <button className="btn sm newthread" onClick={p.onNewThread}>
                  + New thread
                </button>
                <ul className="threads">
                  {p.threads.filter((t, i) => i < 3 || t.id === p.threadId).map((t) => (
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
        {!p.projects.length && <li className="none">No folders in {p.projectsRoot || 'the projects folder'}. You can change it in Settings.</li>}
      </ul>
    </nav>
  );
}
