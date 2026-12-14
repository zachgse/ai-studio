import { describe, expect, it } from 'vitest';
import { initialStore, reducer, type StoreState } from '@/lib/client/store';
import type { StudioEvent } from '@/lib/events';
import { toHistory } from '@/lib/server/sessions';

let id = 0;
const ev = (s: StoreState, e: StudioEvent) => reducer(s, { type: 'event', ev: { ...e, id: ++id, at: 0 } });

describe('store reducer', () => {
  it('streams text, then the final message replaces it', () => {
    let s = ev(initialStore, { type: 'text-delta', threadId: 't', messageId: 'm1', text: 'Hel' });
    s = ev(s, { type: 'text-delta', threadId: 't', messageId: 'm1', text: 'lo' });
    expect(s.threads.t.items).toEqual([{ kind: 'text', id: 'm1', role: 'assistant', text: 'Hello' }]);
    s = ev(s, { type: 'message', threadId: 't', messageId: 'm1', role: 'assistant', text: 'Hello!' });
    expect(s.threads.t.items).toHaveLength(1);
    expect(s.threads.t.items[0]).toMatchObject({ text: 'Hello!' });
  });

  it('tracks tool calls and their results', () => {
    let s = ev(initialStore, { type: 'tool-start', threadId: 't', toolId: 'x', name: 'Read', input: { file_path: 'a' } });
    s = ev(s, { type: 'tool-end', threadId: 't', toolId: 'x', ok: true, output: 'data' });
    expect(s.threads.t.items[0]).toMatchObject({ kind: 'tool', ok: true, output: 'data' });
  });

  it('opens and closes asks', () => {
    let s = ev(initialStore, { type: 'permission', threadId: 't', askId: 'a1', tool: 'Write', input: {} });
    expect(s.asks).toHaveLength(1);
    s = ev(s, { type: 'ask-closed', threadId: 't', askId: 'a1' });
    expect(s.asks).toHaveLength(0);
  });

  it('ignores replayed events it has already seen', () => {
    const s = ev(initialStore, { type: 'state', threadId: 't', state: 'running' });
    const again = reducer(s, { type: 'event', ev: { type: 'state', threadId: 't', state: 'idle', id: s.lastEventId, at: 0 } });
    expect(again.threads.t.state).toBe('running');
  });
});

describe('toHistory', () => {
  it('rebuilds text and tool calls from session messages', () => {
    const items = toHistory([
      { type: 'user', uuid: 'u1', parent_tool_use_id: null, message: { role: 'user', content: 'make a file' } },
      { type: 'assistant', uuid: 'a1', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'ok' }, { type: 'tool_use', id: 'tu1', name: 'Write', input: { file_path: 'x' } }] } },
      { type: 'user', uuid: 'u2', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: 'tu1', content: 'done' }] } },
      { type: 'assistant', uuid: 'a2', parent_tool_use_id: 'tu9', message: { content: [{ type: 'text', text: 'subagent text is skipped' }] } },
    ]);
    expect(items).toEqual([
      { kind: 'text', id: 'u1:0', role: 'user', text: 'make a file' },
      { kind: 'text', id: 'a1:0', role: 'assistant', text: 'ok' },
      { kind: 'tool', id: 'tu1', name: 'Write', input: { file_path: 'x' }, output: 'done', ok: true },
    ]);
  });
});
