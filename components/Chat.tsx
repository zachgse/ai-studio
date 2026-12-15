'use client';

import { useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { PermissionMode } from '@/lib/events';
import type { DocKey, Effort, Project } from '@/lib/types';
import type { ChatItem, ThreadView } from '@/lib/client/store';
import { api } from '@/lib/client/api';
import { poseOf } from '@/lib/weeblet';
import { WeebletMini, WeebletStage, useRecent } from './Weeblet';
import Composer, { type SendExtras } from './Composer';

type Props = {
  project: Project;
  threadId: string | null;
  view: ThreadView | undefined;
  mode: PermissionMode;
  onSend: (text: string, extras: SendExtras) => Promise<void>;
  onProjectChanged: () => void;
  /** Open asks of this thread (permission, question, plan), some maybe hidden with "Later". */
  pendingAsks: number;
  onShowAsks: () => void;
  pinned: DocKey[];
  onUnpin: (key: DocKey) => void;
  lastResult?: { ok: boolean; at: number };
};

const MODES: { id: PermissionMode; label: string }[] = [
  { id: 'default', label: 'Ask' },
  { id: 'acceptEdits', label: 'Auto-edit' },
  { id: 'plan', label: 'Plan' },
];
const MODELS = [
  { id: '', label: 'Default model' },
  { id: 'opus', label: 'Opus' },
  { id: 'sonnet', label: 'Sonnet' },
  { id: 'haiku', label: 'Haiku' },
];
const EFFORTS: Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

/** A one-line summary of a tool call's input. */
function target(name: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>;
  const v = i.command ?? i.file_path ?? i.path ?? i.pattern ?? i.url ?? i.query ?? i.skill ?? i.description;
  return typeof v === 'string' ? v : name === 'TodoWrite' ? 'update todos' : '';
}

function Item({ it }: { it: ChatItem }) {
  if (it.kind === 'text') {
    if (it.role === 'user') {
      return (
        <div className="msg user">
          {it.images && it.images.length > 0 && (
            <div className="thumbs">
              {it.images.map((src, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={src} alt={`Attached image ${i + 1}`} />
              ))}
            </div>
          )}
          <p>{it.text}</p>
        </div>
      );
    }
    return (
      <div className="msgrow">
        <WeebletMini pose="idle" size={30} />
        <div className="msg assistant">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{it.text}</ReactMarkdown>
        </div>
      </div>
    );
  }
  if (it.kind === 'thinking') {
    return (
      <details className="thinking">
        <summary>Thinking</summary>
        <p>{it.text}</p>
      </details>
    );
  }
  if (it.kind === 'notice') return <div className={`notice ${it.tone}`}>{it.text}</div>;
  // A background subagent's call returns at once, so its own "done" decides.
  const st = it.ok === undefined || (it.ok && it.sub && !it.sub.done) ? 'run' : it.ok ? 'ok' : 'bad';
  return (
    <details className={`tool ${st}`}>
      <summary>
        <b>{it.name}</b> <code>{target(it.name, it.input)}</code>
        {it.sub && <small className="sub">{[it.sub.model, `${it.sub.steps.length} ${it.sub.steps.length === 1 ? 'step' : 'steps'}`].filter(Boolean).join(' · ')}</small>}
      </summary>
      {it.sub && it.sub.steps.length > 0 && (
        <ol className="substeps">
          {it.sub.steps.map((s, i) => (
            <li key={i}>
              <b>{s.name}</b> <code>{target(s.name, s.input)}</code>
            </li>
          ))}
        </ol>
      )}
      <pre>{JSON.stringify(it.input, null, 2)}</pre>
      {it.output !== undefined && <pre className="out">{it.output || '(no output)'}</pre>}
    </details>
  );
}

export default function Chat({ project, threadId, view, mode, onSend, onProjectChanged, pendingAsks, onShowAsks, pinned, onUnpin, lastResult }: Props) {
  const end = useRef<HTMLDivElement>(null);
  const running = view?.state === 'running' || view?.state === 'waiting';
  const recent = useRecent(lastResult);
  const pose = poseOf(view, pendingAsks > 0, recent);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [view?.items]);

  const setMode = async (m: PermissionMode) => {
    if (threadId) await api(`/api/threads/${threadId}/mode`, { body: { project: project.id, mode: m } });
    else await api(`/api/projects/${project.id}`, { method: 'PATCH', body: { mode: m } });
    onProjectChanged();
  };

  const patch = async (body: Record<string, unknown>) => {
    await api(`/api/projects/${project.id}`, { method: 'PATCH', body });
    onProjectChanged();
  };

  const stop = () => threadId && api(`/api/threads/${threadId}/stop`, { body: {} });

  return (
    <section className="chat panel" aria-label="Chat">
      <div className="ph">
        <h2>{project.name}</h2>
        <small title={project.dir}>{project.dir}</small>
      </div>
      <WeebletStage info={pose} />
      <div className="log" aria-live="polite">
        {!view?.items.length && <p className="hint">Ask Weeblet anything about this project, or describe what to build.</p>}
        {view?.items.map((it) => <Item key={it.id} it={it} />)}
        {running && (
          <div className="working">
            {view?.state === 'running' && view.background?.length
              ? `Still running in the background: ${view.background.join(', ')}. You can keep chatting, or press Stop to end it.`
              : `Weeblet is ${view?.state === 'waiting' ? 'waiting for you' : 'working'}…`}
          </div>
        )}
        {pendingAsks > 0 && (
          <button className="needs" onClick={onShowAsks}>
            Weeblet needs you: show the request
          </button>
        )}
        {view?.state === 'interrupted' && <div className="notice error">This run was cut off (the server restarted). Send a message to resume.</div>}
        <div ref={end} />
      </div>
      <Composer
        project={project}
        running={running}
        pinnedDocs={pinned}
        onUnpinDoc={onUnpin}
        onSend={onSend}
        onProjectChanged={onProjectChanged}
        actions={
          running && (
            <button className="btn danger" onClick={stop}>
              Stop
            </button>
          )
        }
      >
        <div className="seg" role="radiogroup" aria-label="Permission mode">
          {MODES.map((m) => (
            <button key={m.id} role="radio" aria-checked={mode === m.id} className={mode === m.id ? 'on' : ''} onClick={() => setMode(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
        <select aria-label="Model" value={project.model ?? ''} onChange={(e) => patch({ model: e.target.value || null })}>
          {MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <select aria-label="Effort" value={project.effort ?? 'high'} onChange={(e) => patch({ effort: e.target.value })}>
          {EFFORTS.map((e) => (
            <option key={e} value={e}>
              {e} effort
            </option>
          ))}
        </select>
      </Composer>
    </section>
  );
}
