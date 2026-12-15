'use client';

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { RunState, StampedEvent } from '@/lib/events';
import type { HistoryItem, Project, ThreadInfo, ThreadMeta } from '@/lib/types';
import { api } from '@/lib/client/api';
import { initialStore, reducer } from '@/lib/client/store';
import Sidebar from './Sidebar';
import Chat from './Chat';
import AskModal from './modals/AskModal';
import DocsPane from './DocsPane';
import ChangesPane from './ChangesPane';
import Wizard from './Wizard';
import Settings from './Settings';
import Usage from './Usage';
import type { SendExtras } from './Composer';
import { askNotifyPermission, notify, tabTitle } from '@/lib/client/notify';
import { WeebletMini, useRecent } from './Weeblet';
import { poseOf } from '@/lib/weeblet';
import { docInfo } from '@/lib/docs';
import type { DocKey, Settings as SettingsT } from '@/lib/types';

const LAST = 'studio:last';

export default function Shell() {
  const [store, dispatch] = useReducer(reducer, initialStore);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [threads, setThreads] = useState<ThreadInfo[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  /** Asks the user put off with "Later": still open, modal hidden until reopened. */
  const [hidden, setHidden] = useState<string[]>([]);
  const [dialog, setDialog] = useState<'wizard' | 'settings' | null>(null);
  const [settings, setSettings] = useState<SettingsT | null>(null);
  /** Docs pinned to the next message. */
  const [pinned, setPinned] = useState<DocKey[]>([]);
  const [sideTab, setSideTab] = useState<'docs' | 'changes'>('docs');
  const [changeCount, setChangeCount] = useState(0);

  useEffect(() => {
    void api<{ settings: SettingsT }>('/api/settings').then((r) => r.ok && setSettings(r.settings));
  }, []);

  const project = projects.find((p) => p.id === projectId) ?? null;

  const loadProjects = useCallback(async () => {
    const r = await api<{ projects: Project[] }>('/api/projects');
    if (r.ok) setProjects(r.projects);
    return r.ok ? r.projects : [];
  }, []);

  const loadThreads = useCallback(async (pid: string) => {
    const r = await api<{ threads: ThreadInfo[] }>(`/api/threads?project=${encodeURIComponent(pid)}`);
    if (r.ok) setThreads(r.threads);
  }, []);

  // First load: projects, and the last project/thread used.
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    void loadProjects().then((list) => {
      try {
        const last = JSON.parse(localStorage.getItem(LAST) ?? '{}') as { p?: string; t?: string };
        if (last.p && list.some((p) => p.id === last.p)) {
          setProjectId(last.p);
          if (last.t) setThreadId(last.t);
        }
      } catch {}
      setRestored(true);
    });
  }, [loadProjects]);

  // Folders created or deleted outside the app show up when the window regains focus.
  useEffect(() => {
    const refresh = () => void loadProjects();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [loadProjects]);

  // Save only after the saved choice was restored, or the first render would overwrite it.
  useEffect(() => {
    if (restored) localStorage.setItem(LAST, JSON.stringify({ p: projectId ?? undefined, t: threadId ?? undefined }));
  }, [restored, projectId, threadId]);

  useEffect(() => {
    if (projectId) void loadThreads(projectId);
    else setThreads([]);
  }, [projectId, loadThreads]);

  // One event stream for the whole page.
  useEffect(() => {
    const es = new EventSource('/api/stream');
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false);
    es.onmessage = (m) => {
      const ev = JSON.parse(m.data) as StampedEvent;
      dispatch({ type: 'event', ev });
    };
    return () => es.close();
  }, []);

  // Refresh the thread list when a run starts or ends (titles, cost, order).
  const states = JSON.stringify(Object.entries(store.threads).map(([id, t]) => [id, t.state]));
  useEffect(() => {
    if (projectId) void loadThreads(projectId);
  }, [states, projectId, loadThreads]);

  // Load a thread's history the first time it is opened.
  useEffect(() => {
    if (!threadId || !projectId || store.threads[threadId]?.loaded) return;
    void api<{ items: HistoryItem[]; state: RunState; meta: ThreadMeta | null }>(`/api/threads/${threadId}?project=${encodeURIComponent(projectId)}`).then((r) => {
      if (r.ok) dispatch({ type: 'history', threadId, items: r.items, state: r.state, costUsd: r.meta?.costUsd ?? 0 });
    });
  }, [threadId, projectId, store.threads]);

  const newThread = async () => {
    if (!projectId) return;
    const r = await api<{ id: string }>('/api/threads', { body: { project: projectId } });
    if (r.ok) {
      await loadThreads(projectId);
      setThreadId(r.id);
    }
  };

  const send = async (text: string, extras: SendExtras = { skills: [], images: [] }) => {
    if (!projectId) return;
    askNotifyPermission();
    let id = threadId;
    if (!id) {
      const r = await api<{ id: string }>('/api/threads', { body: { project: projectId } });
      if (!r.ok) return;
      id = r.id;
      dispatch({ type: 'history', threadId: id, items: [], state: 'idle', costUsd: 0 });
      setThreadId(id);
    }
    const lead = [
      extras.skills.length ? `Use these skills for this message: ${extras.skills.join(', ')}.` : '',
      pinned.length ? `Read these docs first: ${pinned.map((k) => docInfo(k).path).join(', ')}.` : '',
    ].filter(Boolean);
    const full = lead.length ? `${lead.join('\n')}\n\n${text}` : text;
    setPinned([]);
    dispatch({ type: 'user', threadId: id, text: full, images: extras.images.map((i) => i.url) });
    const images = extras.images.map((i) => ({ mediaType: i.mediaType, data: i.data }));
    const r = await api(`/api/threads/${id}/send`, { body: { project: projectId, text: full, ...(images.length ? { images } : {}) } });
    if (!r.ok) dispatch({ type: 'event', ev: { type: 'error', threadId: id, message: r.error ?? 'Send failed', id: store.lastEventId + 0.5, at: Date.now() } });
  };

  const view = threadId ? store.threads[threadId] : undefined;
  const asks = store.asks.filter((a) => a.threadId === threadId);
  const shown = asks.find((a) => !hidden.includes(a.askId));
  const waitingElsewhere = new Set(store.asks.filter((a) => a.threadId !== threadId).map((a) => a.threadId));
  const stateOf = (id: string) => (store.threads[id]?.stateFromEvent ? store.threads[id].state : threads.find((t) => t.id === id)?.state);
  const active = (id: string) => ['running', 'waiting'].includes(stateOf(id) ?? '');
  const projectBusy = threads.some((t) => active(t.id));
  const drafting = !!project?.docsReview && active(project.docsReview.threadId);
  const recent = useRecent(threadId ? store.lastResult[threadId] : undefined);
  const headPose = poseOf(view, asks.length > 0, recent).pose;

  // Notify about asks and finished runs the user can't see: tab in the background, or another thread.
  const seen = useRef<{ asks: Set<string>; results: Record<string, number> } | null>(null);
  const [unseenDone, setUnseenDone] = useState(false);
  const titleOf = useCallback((id: string) => threads.find((t) => t.id === id)?.title ?? 'a thread', [threads]);
  useEffect(() => {
    const first = !seen.current;
    const prev = seen.current ?? { asks: new Set<string>(), results: {} };
    const away = typeof document !== 'undefined' && document.hidden;
    const on = settings?.notifications !== false;
    for (const a of store.asks) {
      if (prev.asks.has(a.askId)) continue;
      prev.asks.add(a.askId);
      if (!first && on && (away || a.threadId !== threadId)) notify('Weeblet needs you', `${project?.name ?? 'Claude Studio'}: ${titleOf(a.threadId)}`, () => setThreadId(a.threadId));
    }
    for (const [id, r] of Object.entries(store.lastResult)) {
      if (prev.results[id] === r.at) continue;
      prev.results[id] = r.at;
      if (first) continue;
      if (away) setUnseenDone(true);
      if (on && (away || id !== threadId)) notify(r.ok ? 'Weeblet finished' : 'Weeblet hit an error', titleOf(id), () => setThreadId(id));
    }
    seen.current = prev;
  }, [store.asks, store.lastResult, threadId, settings, project, titleOf]);

  useEffect(() => {
    const back = () => !document.hidden && setUnseenDone(false);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, []);

  useEffect(() => {
    document.title = tabTitle(new Set(store.asks.map((a) => a.threadId)).size, unseenDone);
  }, [store.asks, unseenDone]);

  return (
    <div className="shell">
      <header className="top">
        <h1 className="logo">Claude Studio</h1>
        <WeebletMini pose={headPose} size={36} />
        <span className={`live${live ? ' on' : ''}`}>
          <i /> {live ? 'live' : 'offline'}
        </span>
        <Usage tick={store.results} />
        {view && (
          <span className="cost" title="What this thread has cost so far, as Claude Code reports it">
            thread ${view.costUsd > 0 && view.costUsd < 0.01 ? view.costUsd.toFixed(4) : view.costUsd.toFixed(2)}
          </span>
        )}
        <button className="btn sm settings-btn" onClick={() => setDialog('settings')}>
          Settings
        </button>
      </header>
      <Sidebar
        projectsRoot={settings?.projectsRoot ?? ''}
        projects={projects}
        projectId={projectId}
        threads={threads.map((t) => ({ ...t, state: store.threads[t.id]?.stateFromEvent ? store.threads[t.id].state : t.state, waiting: waitingElsewhere.has(t.id) }))}
        threadId={threadId}
        onProject={(id) => {
          setProjectId(id);
          setThreadId(null);
          setPinned([]);
        }}
        onThread={setThreadId}
        onNewThread={newThread}
        onNewProject={() => setDialog('wizard')}
        onProjectsChanged={loadProjects}
        onThreadsChanged={() => projectId && loadThreads(projectId)}
        onThreadDeleted={(id) => id === threadId && setThreadId(null)}
      />
      <main className="main">
        {project ? (
          <Chat
            key={`${project.id}:${threadId ?? 'new'}`}
            project={project}
            threadId={threadId}
            view={view}
            mode={(threadId && store.modeByThread[threadId]) || project.mode}
            onSend={send}
            onProjectChanged={loadProjects}
            pendingAsks={asks.length}
            onShowAsks={() => setHidden((h) => h.filter((id) => !asks.some((a) => a.askId === id)))}
            pinned={pinned}
            onUnpin={(k) => setPinned((p) => p.filter((x) => x !== k))}
            lastResult={threadId ? store.lastResult[threadId] : undefined}
          />
        ) : (
          <div className="empty panel">
            <h2>Pick a project</h2>
            <p>Choose one on the left and start typing, as you would with Claude Code in that folder. Or start a new one, with Weeblet drafting its docs.</p>
            <button className="btn primary" onClick={() => setDialog('wizard')}>
              New project
            </button>
          </div>
        )}
      </main>
      {project && (
        <aside className="side panel" aria-label="Project docs and changes">
          <div className="ph sidetabs" role="tablist">
            <button role="tab" aria-selected={sideTab === 'docs'} className={sideTab === 'docs' ? 'on' : ''} onClick={() => setSideTab('docs')}>
              Docs
            </button>
            <button role="tab" aria-selected={sideTab === 'changes'} className={sideTab === 'changes' ? 'on' : ''} onClick={() => setSideTab('changes')}>
              Changes{changeCount > 0 && <span className="count">{changeCount}</span>}
            </button>
          </div>
          {/* Both stay mounted so the change count stays live while Docs is shown. */}
          <div hidden={sideTab !== 'changes'} className="sidebody">
            <ChangesPane key={project.id} project={project} tick={store.results} onCount={setChangeCount} />
          </div>
          <div hidden={sideTab !== 'docs'} className="sidebody">
        <DocsPane
          key={project.id}
          project={project}
          busy={projectBusy || drafting}
          drafting={drafting}
          pinned={pinned}
          onPin={(k) => setPinned((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]))}
          onOpenThread={(id) => {
            void loadThreads(project.id);
            setThreadId(id);
          }}
          onProjectChanged={loadProjects}
        />
          </div>
        </aside>
      )}
      {dialog === 'wizard' && (
        <Wizard
          projectsRoot={settings?.projectsRoot ?? ''}
          onClose={() => setDialog(null)}
          onCreated={async (p, tid) => {
            setDialog(null);
            await loadProjects();
            setProjectId(p.id);
            setThreadId(tid);
          }}
        />
      )}
      {dialog === 'settings' && (
        <Settings
          onClose={() => setDialog(null)}
          onSaved={(s) => {
            setSettings(s);
            void loadProjects(); // the projects folder may have changed
          }}
        />
      )}
      {shown && <AskModal key={shown.askId} ask={shown} onLater={() => setHidden((h) => [...h, shown.askId])} />}
    </div>
  );
}
