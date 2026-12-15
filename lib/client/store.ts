// Client state for threads: chat items, run state and open asks, updated from SSE events.
import type { PermissionMode, Question, RunState, StampedEvent } from '@/lib/events';
import type { HistoryItem } from '@/lib/types';

export type ChatItem =
  | HistoryItem
  | { kind: 'thinking'; id: string; text: string }
  | { kind: 'notice'; id: string; tone: 'ok' | 'error'; text: string };

export type Ask =
  | { kind: 'permission'; askId: string; threadId: string; tool: string; input: unknown; reason?: string; fromSubagent?: boolean }
  | { kind: 'question'; askId: string; threadId: string; questions: Question[] }
  | { kind: 'plan'; askId: string; threadId: string; plan: string };

export type ThreadView = { items: ChatItem[]; loaded: boolean; state: RunState; costUsd: number; stateFromEvent?: boolean; background?: string[] };

export type StoreState = {
  threads: Record<string, ThreadView>;
  asks: Ask[];
  /** Mode changes pushed by the server (plan approval switches to acceptEdits). */
  modeByThread: Record<string, PermissionMode>;
  lastEventId: number;
  /** Counts finished runs: panes that read the disk (git status) refresh when it changes. */
  results: number;
  /** Each thread's last finished run: Weeblet shows done / error for a moment. */
  lastResult: Record<string, { ok: boolean; at: number }>;
};

export type Action =
  | { type: 'event'; ev: StampedEvent }
  | { type: 'history'; threadId: string; items: HistoryItem[]; state: RunState; costUsd: number }
  | { type: 'user'; threadId: string; text: string; images?: string[] };

export const initialStore: StoreState = { threads: {}, asks: [], modeByThread: {}, lastEventId: 0, results: 0, lastResult: {} };

const emptyThread = (): ThreadView => ({ items: [], loaded: false, state: 'idle', costUsd: 0 });

function upsert(items: ChatItem[], id: string, make: () => ChatItem, change: (it: ChatItem) => ChatItem): ChatItem[] {
  const i = items.findIndex((it) => it.id === id);
  if (i === -1) return [...items, make()];
  const next = items.slice();
  next[i] = change(items[i]);
  return next;
}

export function reducer(s: StoreState, a: Action): StoreState {
  if (a.type === 'history') {
    const prev = s.threads[a.threadId] ?? emptyThread();
    return {
      ...s,
      // A state already set by a live event is newer than the one loaded with the history.
      threads: { ...s.threads, [a.threadId]: { ...prev, items: a.items, loaded: true, costUsd: a.costUsd, state: prev.stateFromEvent ? prev.state : a.state } },
    };
  }
  if (a.type === 'user') {
    const t = s.threads[a.threadId] ?? emptyThread();
    const item: ChatItem = { kind: 'text', id: `u-${Date.now()}`, role: 'user', text: a.text, ...(a.images?.length ? { images: a.images } : {}) };
    return { ...s, threads: { ...s.threads, [a.threadId]: { ...t, items: [...t.items, item] } } };
  }

  const ev = a.ev;
  if (ev.id <= s.lastEventId) return s;
  const base = { ...s, lastEventId: ev.id };
  const t = s.threads[ev.threadId] ?? emptyThread();
  const put = (view: Partial<ThreadView>) => ({ ...base, threads: { ...s.threads, [ev.threadId]: { ...t, ...view } } });

  switch (ev.type) {
    case 'state':
      return put({ state: ev.state, stateFromEvent: true, ...(ev.state === 'running' || ev.state === 'waiting' ? {} : { background: [] }) });
    case 'background':
      return put({ background: ev.tasks });
    case 'subagent':
      return put({
        items: t.items.map((it) =>
          it.kind === 'tool' && it.id === ev.toolId
            ? { ...it, sub: { model: ev.model ?? it.sub?.model, steps: [...(it.sub?.steps ?? []), ...(ev.step ? [ev.step] : [])], done: ev.done ?? it.sub?.done ?? false } }
            : it,
        ),
      });
    case 'text-delta':
      return put({
        items: upsert(t.items, ev.messageId, () => ({ kind: 'text', id: ev.messageId, role: 'assistant', text: ev.text }), (it) => (it.kind === 'text' ? { ...it, text: it.text + ev.text } : it)),
      });
    case 'thinking-delta': {
      const id = `think-${ev.messageId}`;
      return put({ items: upsert(t.items, id, () => ({ kind: 'thinking', id, text: ev.text }), (it) => (it.kind === 'thinking' ? { ...it, text: it.text + ev.text } : it)) });
    }
    case 'message':
      return put({ items: upsert(t.items, ev.messageId, () => ({ kind: 'text', id: ev.messageId, role: ev.role, text: ev.text }), (it) => (it.kind === 'text' ? { ...it, text: ev.text } : it)) });
    case 'tool-start':
      return put({ items: upsert(t.items, ev.toolId, () => ({ kind: 'tool', id: ev.toolId, name: ev.name, input: ev.input }), (it) => it) });
    case 'tool-end':
      return put({ items: t.items.map((it) => (it.kind === 'tool' && it.id === ev.toolId ? { ...it, ok: ev.ok, output: ev.output } : it)) });
    case 'result':
      return { ...put({
        costUsd: ev.totalCostUsd,
        items: ev.ok ? t.items : [...t.items, { kind: 'notice', id: `r-${ev.id}`, tone: 'error', text: ev.error || 'The run failed.' }],
      }), results: s.results + 1, lastResult: { ...s.lastResult, [ev.threadId]: { ok: ev.ok, at: Date.now() } } };
    case 'error':
      return put({ items: [...t.items, { kind: 'notice', id: `e-${ev.id}`, tone: 'error', text: ev.message }] });
    case 'permission':
      return { ...base, asks: [...s.asks, { kind: 'permission', askId: ev.askId, threadId: ev.threadId, tool: ev.tool, input: ev.input, reason: ev.reason, fromSubagent: ev.fromSubagent }] };
    case 'question':
      return { ...base, asks: [...s.asks, { kind: 'question', askId: ev.askId, threadId: ev.threadId, questions: ev.questions }] };
    case 'plan':
      return { ...base, asks: [...s.asks, { kind: 'plan', askId: ev.askId, threadId: ev.threadId, plan: ev.plan }] };
    case 'ask-closed':
      return { ...base, asks: s.asks.filter((x) => x.askId !== ev.askId) };
    case 'mode':
      return { ...base, modeByThread: { ...s.modeByThread, [ev.threadId]: ev.mode } };
    default:
      return base;
  }
}
