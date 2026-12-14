import 'server-only';
import { deleteSession, getSessionMessages, listSessions, renameSession } from '@anthropic-ai/claude-agent-sdk';
import type { HistoryItem, Project, ThreadInfo } from '@/lib/types';

// Threads are SDK sessions (thread id = session id), so a thread started here can be resumed
// with `claude --resume` and a CLI session in the project's folder shows up here.

export async function listThreads(project: Project): Promise<ThreadInfo[]> {
  const sessions = await listSessions({ dir: project.dir, includeProgrammatic: true }).catch(() => []);
  const out = new Map<string, ThreadInfo>();
  for (const s of sessions) {
    const meta = project.threads[s.sessionId];
    out.set(s.sessionId, {
      id: s.sessionId,
      title: meta?.title || s.customTitle || s.summary || s.firstPrompt?.slice(0, 80) || 'Untitled',
      updatedAt: s.lastModified,
      costUsd: meta?.costUsd ?? 0,
      state: meta?.lastState ?? 'idle',
      external: !meta,
    });
  }
  // Threads with no session file yet: not run yet, or their first run is just starting.
  for (const [id, meta] of Object.entries(project.threads)) {
    if (out.has(id)) continue;
    if (meta.started && meta.lastState !== 'running' && meta.lastState !== 'waiting') continue; // session file deleted outside the app
    out.set(id, { id, title: meta.title || 'New thread', updatedAt: Date.parse(meta.createdAt), costUsd: 0, state: meta.lastState, external: false });
  }
  return [...out.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

type Block = { type: string; text?: string; id?: string; name?: string; input?: unknown; tool_use_id?: string; content?: unknown; is_error?: boolean };

/** Text of a tool_result's content (a string or text blocks). */
export function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((c: Block) => (c?.type === 'text' ? c.text ?? '' : `[${c?.type}]`)).join('\n');
  return '';
}

/** Rebuild the chat from the session file: user/assistant text and tool calls with their results. */
export function toHistory(messages: { type: string; uuid: string; message: unknown; parent_tool_use_id: string | null }[]): HistoryItem[] {
  const items: HistoryItem[] = [];
  const tools = new Map<string, Extract<HistoryItem, { kind: 'tool' }>>();
  for (const m of messages) {
    if (m.parent_tool_use_id || (m.type !== 'user' && m.type !== 'assistant')) continue;
    const content = (m.message as { content?: unknown })?.content;
    const blocks: Block[] = typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? content : [];
    blocks.forEach((b, i) => {
      if (b.type === 'text' && b.text?.trim()) {
        items.push({ kind: 'text', id: `${m.uuid}:${i}`, role: m.type as 'user' | 'assistant', text: b.text });
      } else if (b.type === 'tool_use' && b.id) {
        const t = { kind: 'tool' as const, id: b.id, name: b.name ?? 'tool', input: b.input };
        tools.set(b.id, t);
        items.push(t);
      } else if (b.type === 'tool_result' && b.tool_use_id) {
        const t = tools.get(b.tool_use_id);
        if (t) {
          t.output = resultText(b.content).slice(0, 4000);
          t.ok = !b.is_error;
        }
      }
    });
  }
  return items;
}

export async function getHistory(project: Project, threadId: string): Promise<HistoryItem[]> {
  if (!project.threads[threadId] || project.threads[threadId].started) {
    const msgs = await getSessionMessages(threadId, { dir: project.dir }).catch(() => []);
    return toHistory(msgs);
  }
  return [];
}

export async function renameThread(project: Project, threadId: string, title: string): Promise<void> {
  if (project.threads[threadId]?.started !== false) await renameSession(threadId, title, { dir: project.dir }).catch(() => {});
}

export async function deleteThreadSession(project: Project, threadId: string): Promise<void> {
  await deleteSession(threadId, { dir: project.dir }).catch(() => {});
}
