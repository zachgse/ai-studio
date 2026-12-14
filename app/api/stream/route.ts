import { replaySince, subscribe } from '@/lib/server/bus';
import { openAskEvents } from '@/lib/server/pending';
import type { StampedEvent } from '@/lib/events';

export const dynamic = 'force-dynamic';

// Server-Sent Events: every event of every thread; the page filters by thread.
// EventSource resends the last id it saw as Last-Event-ID, so a reconnect replays what it missed.
export async function GET(req: Request) {
  const since = Number(req.headers.get('last-event-id') ?? new URL(req.url).searchParams.get('since') ?? 0) || 0;
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (ev: StampedEvent) => {
        try {
          controller.enqueue(enc.encode(`id: ${ev.id}\ndata: ${JSON.stringify(ev)}\n\n`));
        } catch {
          cleanup();
        }
      };
      controller.enqueue(enc.encode('retry: 2000\n\n'));
      // A reconnect replays what it missed; a fresh page gets the requests still waiting on the user.
      for (const ev of since ? replaySince(since) : openAskEvents()) send(ev);
      const off = subscribe(send);
      const ping = setInterval(() => {
        try {
          controller.enqueue(enc.encode(': ping\n\n'));
        } catch {
          cleanup();
        }
      }, 15000);
      cleanup = () => {
        off();
        clearInterval(ping);
      };
      req.signal.addEventListener('abort', () => {
        cleanup();
        try {
          controller.close();
        } catch {}
      });
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive' },
  });
}
