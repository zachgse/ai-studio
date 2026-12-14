import 'server-only';
import { nanoid } from 'nanoid';
import type { StampedEvent } from '@/lib/events';
import { publish } from './bus';

// Open permission requests, questions and plan approvals, waiting for the user's answer.
// Each resolves exactly once: answered, dismissed, aborted by the SDK, or the run ending.

export type PermissionAnswer = { decision: 'once' | 'session' | 'deny'; note?: string };
export type QuestionAnswer = { answers: Record<string, string> } | null;
export type PlanAnswer = { approve: boolean; note?: string };

type Kind = 'permission' | 'question' | 'plan';
type Pending = { threadId: string; kind: Kind; done: (value: unknown) => void; event?: StampedEvent };

const g = globalThis as typeof globalThis & { __studioPending?: Map<string, Pending> };
const pending: Map<string, Pending> = (g.__studioPending ??= new Map());

/** Register an ask, publish it with `emit(askId)`, and wait for the answer (or `fallback` on abort). */
export function waitFor<T>(threadId: string, kind: Kind, emit: (askId: string) => StampedEvent, fallback: T, signal?: AbortSignal): Promise<T> {
  const askId = nanoid(10);
  return new Promise<T>((resolve) => {
    const done = (value: unknown) => {
      if (!pending.delete(askId)) return;
      signal?.removeEventListener('abort', onAbort);
      publish({ type: 'ask-closed', threadId, askId });
      resolve(value as T);
    };
    const onAbort = () => done(fallback);
    const entry: Pending = { threadId, kind, done };
    pending.set(askId, entry);
    signal?.addEventListener('abort', onAbort);
    if (signal?.aborted) return onAbort();
    entry.event = emit(askId);
  });
}

/** Deliver the user's answer. Returns false if the ask is gone or of another kind. */
export function answer(askId: string, kind: Kind, value: unknown): boolean {
  const p = pending.get(askId);
  if (!p || p.kind !== kind) return false;
  p.done(value);
  return true;
}

/** Close every open ask of a thread with its fallback (the run ended or was stopped). */
export function closeThreadAsks(threadId: string, fallbacks: Record<Kind, unknown>): void {
  for (const p of [...pending.values()]) if (p.threadId === threadId) p.done(fallbacks[p.kind]);
}

/** The events that opened the asks still waiting, so a freshly loaded page can show their modals. */
export function openAskEvents(): StampedEvent[] {
  return [...pending.values()].flatMap((p) => (p.event ? [p.event] : [])).sort((a, b) => a.id - b.id);
}
