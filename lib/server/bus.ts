import 'server-only';
import type { StampedEvent, StudioEvent } from '@/lib/events';

// In-memory pub/sub shared by the API routes, kept on globalThis so dev hot reload and
// separate route modules share one instance. Each thread keeps a short replay buffer so a
// reconnecting tab can catch up from the last event id it saw.
type Listener = (ev: StampedEvent) => void;
type Bus = { seq: number; clients: Set<Listener>; replay: Map<string, StampedEvent[]> };

const REPLAY_MAX = 500;
const g = globalThis as typeof globalThis & { __studioBus?: Bus };
const bus: Bus = (g.__studioBus ??= { seq: 0, clients: new Set(), replay: new Map() });

export function publish(ev: StudioEvent): StampedEvent {
  const stamped: StampedEvent = { ...ev, id: ++bus.seq, at: Date.now() };
  if (ev.threadId) {
    const list = bus.replay.get(ev.threadId) ?? [];
    list.push(stamped);
    if (list.length > REPLAY_MAX) list.splice(0, list.length - REPLAY_MAX);
    bus.replay.set(ev.threadId, list);
  }
  for (const send of bus.clients) send(stamped);
  return stamped;
}

export function subscribe(send: Listener): () => void {
  bus.clients.add(send);
  return () => bus.clients.delete(send);
}

/** Events after `sinceId`, across all threads, oldest first. */
export function replaySince(sinceId: number): StampedEvent[] {
  const out: StampedEvent[] = [];
  for (const list of bus.replay.values()) for (const ev of list) if (ev.id > sinceId) out.push(ev);
  return out.sort((a, b) => a.id - b.id);
}

export function clearReplay(threadId: string): void {
  bus.replay.delete(threadId);
}
