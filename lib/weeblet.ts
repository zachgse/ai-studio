// Weeblet's pose, derived from a thread's view. Pure and client-safe, so it is unit-tested directly.
import type { ChatItem, ThreadView } from '@/lib/client/store';

export type Pose = 'idle' | 'thinking' | 'reading' | 'editing' | 'running' | 'waiting' | 'done' | 'error';
export type PoseInfo = { pose: Pose; bubble: string };

const READ = new Set(['Read', 'Grep', 'Glob', 'LS', 'WebFetch', 'WebSearch', 'Skill']);
const EDIT = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);

export const POSE_LABEL: Record<Pose, string> = {
  idle: 'Ready',
  thinking: 'Thinking',
  reading: 'Reading',
  editing: 'Editing',
  running: 'Running a command',
  waiting: 'Needs you',
  done: 'Done',
  error: 'Something went wrong',
};

const short = (s: string, n = 34) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const base = (p: string) => p.replace(/\\/g, '/').split('/').filter(Boolean).pop() ?? p;

function toolBubble(it: Extract<ChatItem, { kind: 'tool' }>): PoseInfo | null {
  const i = (it.input ?? {}) as Record<string, unknown>;
  const file = typeof i.file_path === 'string' ? base(i.file_path) : typeof i.notebook_path === 'string' ? base(i.notebook_path) : '';
  if (EDIT.has(it.name)) return { pose: 'editing', bubble: file || 'Editing…' };
  if (it.name === 'Bash') return { pose: 'running', bubble: typeof i.command === 'string' ? short(i.command) : 'Running…' };
  if (READ.has(it.name)) {
    const what = file || (typeof i.pattern === 'string' ? i.pattern : typeof i.skill === 'string' ? `skill ${i.skill}` : '');
    return { pose: 'reading', bubble: what ? short(what) : 'Reading…' };
  }
  return null;
}

/**
 * The pose for a thread. `recent` is the last finished run's outcome while it is fresh
 * (the caller clears it after a few seconds), so "done" and "error" show briefly, then idle.
 */
export function poseOf(view: ThreadView | undefined, waiting: boolean, recent?: { ok: boolean }): PoseInfo {
  if (waiting || view?.state === 'waiting') return { pose: 'waiting', bubble: '!' };
  if (view?.state === 'running') {
    // The newest tool still running decides the pose; otherwise Weeblet is thinking or writing.
    for (let i = view.items.length - 1; i >= 0; i--) {
      const it = view.items[i];
      if (it.kind === 'tool' && it.ok === undefined) return toolBubble(it) ?? { pose: 'thinking', bubble: '…' };
      if (it.kind === 'text' && it.role === 'user') break;
      if (it.kind !== 'tool') break;
    }
    return { pose: 'thinking', bubble: '…' };
  }
  if (view?.state === 'error' || recent?.ok === false) return { pose: 'error', bubble: 'Oops.' };
  if (recent?.ok) return { pose: 'done', bubble: 'Done!' };
  return { pose: 'idle', bubble: '' };
}
