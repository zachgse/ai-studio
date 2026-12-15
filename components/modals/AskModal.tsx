'use client';

import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Ask } from '@/lib/client/store';
import { api } from '@/lib/client/api';

// One modal for everything Weeblet waits on: a permission request, questions, or a plan to approve.
// Esc denies / dismisses. Focus starts on the first control and stays inside the dialog.

const answer = (ask: Ask, body: Record<string, unknown>) => api(`/api/threads/${ask.threadId}/answer`, { body: { askId: ask.askId, kind: ask.kind, ...body } });

function Permission({ ask }: { ask: Extract<Ask, { kind: 'permission' }> }) {
  const [note, setNote] = useState('');
  const input = (ask.input ?? {}) as Record<string, unknown>;
  const main = input.command ?? input.file_path ?? input.path ?? input.url;
  return (
    <>
      <h2 id="ask-title">Allow {ask.tool}?</h2>
      {ask.fromSubagent && <p className="why">Asked by a subagent.</p>}
      {ask.reason && <p className="why">{ask.reason}</p>}
      {typeof main === 'string' && <pre className="target">{main}</pre>}
      <details>
        <summary>Full input</summary>
        <pre>{JSON.stringify(ask.input, null, 2)}</pre>
      </details>
      <label htmlFor="deny-note">Note for Weeblet (sent if you deny)</label>
      <input id="deny-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. use pnpm instead" />
      <div className="actions">
        <button className="btn ok" onClick={() => answer(ask, { decision: 'once' })}>
          Allow once
        </button>
        {!ask.reason && (
          <button className="btn" onClick={() => answer(ask, { decision: 'session' })}>
            Allow for this session
          </button>
        )}
        <button className="btn danger" onClick={() => answer(ask, { decision: 'deny', note })}>
          Deny
        </button>
      </div>
    </>
  );
}

function Questions({ ask }: { ask: Extract<Ask, { kind: 'question' }> }) {
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [other, setOther] = useState<Record<string, string>>({});
  const value = (q: string) => [...(picked[q] ?? []), ...(other[q]?.trim() ? [other[q].trim()] : [])].join(', ');
  const ready = ask.questions.every((q) => value(q.question));
  const toggle = (q: string, label: string, multi: boolean) =>
    setPicked((s) => {
      const cur = s[q] ?? [];
      return { ...s, [q]: multi ? (cur.includes(label) ? cur.filter((x) => x !== label) : [...cur, label]) : [label] };
    });
  return (
    <>
      <h2 id="ask-title">Weeblet has {ask.questions.length > 1 ? 'questions' : 'a question'}</h2>
      {ask.questions.map((q) => (
        <fieldset key={q.question} className="q">
          <legend>
            {q.header && <span className="chip">{q.header}</span>} {q.question}
          </legend>
          {q.options.map((o) => {
            const on = (picked[q.question] ?? []).includes(o.label);
            return (
              <button key={o.label} type="button" className={`opt${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggle(q.question, o.label, !!q.multiSelect)}>
                <b>{o.label}</b>
                {o.description && <span>{o.description}</span>}
              </button>
            );
          })}
          <input aria-label="Other answer" placeholder="Other…" value={other[q.question] ?? ''} onChange={(e) => setOther((s) => ({ ...s, [q.question]: e.target.value }))} />
        </fieldset>
      ))}
      <div className="actions">
        <button className="btn primary" disabled={!ready} onClick={() => answer(ask, { answers: Object.fromEntries(ask.questions.map((q) => [q.question, value(q.question)])) })}>
          Send answers
        </button>
        <button className="btn" onClick={() => answer(ask, { answers: null })}>
          Skip
        </button>
      </div>
    </>
  );
}

function Plan({ ask }: { ask: Extract<Ask, { kind: 'plan' }> }) {
  const [note, setNote] = useState('');
  return (
    <>
      <h2 id="ask-title">Weeblet&apos;s plan</h2>
      <div className="plan">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{ask.plan}</ReactMarkdown>
      </div>
      <label htmlFor="plan-note">What to change (for Revise)</label>
      <textarea id="plan-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="actions">
        <button className="btn primary" onClick={() => answer(ask, { approve: true })}>
          Approve and build
        </button>
        <button className="btn" disabled={!note.trim()} onClick={() => answer(ask, { approve: false, note })}>
          Revise
        </button>
      </div>
    </>
  );
}

export default function AskModal({ ask, onLater }: { ask: Ask; onLater: () => void }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    el?.querySelector<HTMLElement>('button, input, textarea')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (ask.kind === 'permission') void answer(ask, { decision: 'deny' });
        else if (ask.kind === 'question') void answer(ask, { answers: null });
      }
      if (e.key === 'Tab' && el) {
        const f = [...el.querySelectorAll<HTMLElement>('button:not([disabled]), input, textarea, summary')];
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus());
        else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [ask]);

  return (
    <div className="backdrop">
      <div className={`modal ${ask.kind}`} role="dialog" aria-modal="true" aria-labelledby="ask-title" ref={box}>
        <button className="icon later" onClick={onLater} title="Hide this for now; Weeblet keeps waiting">
          Later
        </button>
        {ask.kind === 'permission' && <Permission ask={ask} />}
        {ask.kind === 'question' && <Questions ask={ask} />}
        {ask.kind === 'plan' && <Plan ask={ask} />}
      </div>
    </div>
  );
}
