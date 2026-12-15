import 'server-only';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { query, type CanUseTool, type HookCallback, type Query, type SDKMessage, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { PermissionMode, Question, RunState } from '@/lib/events';
import type { Project } from '@/lib/types';
import { publish } from './bus';
import { checkTool, inLibrary, isReadOnly, within, type GuardContext } from './guard';
import { closeThreadAsks, waitFor, type PermissionAnswer, type PlanAnswer, type QuestionAnswer } from './pending';
import { findThread, getSettings, newThreadMeta, updateProject } from './registry';
import { resultText } from './sessions';

// One active run per thread. A run is one SDK query() fed by a message queue: messages sent
// while it works join the same run; when it finishes with nothing queued and nothing running in the
// background, the queue closes and the CLI process exits. The next message resumes the session (thread id = session id).

// Weeblet is the Claude Code agent under another name: add nothing here that changes how it works.
const STUDIO_APPEND = 'You are running in Claude Studio, a local UI for Claude Code, where the user calls you Weeblet. Work exactly as you would in the Claude Code CLI.';

type Run = {
  threadId: string;
  projectId: string;
  q: Query;
  queue: MessageQueue;
  abort: AbortController;
  lastTotal: number;
  /** The permission mode right now; setMode keeps it current. */
  mode: PermissionMode;
  /** Live background work (subagents, commands), by name. The run stays open until it ends. */
  background: string[];
  /** True from a result until the next turn starts. */
  betweenTurns: boolean;
  /** The plan file the CLI wrote in plan mode (~/.claude/plans/*.md), shown on ExitPlanMode. */
  planFile?: string;
};

const PLANS_DIR = path.join(os.homedir(), '.claude', 'plans');
/** Where the CLI keeps this project's memory and large outputs, and its temp files. */
const cliDirs = (dir: string) => [path.join(os.homedir(), '.claude', 'projects', dir.replace(/[^a-zA-Z0-9]/g, '-')), path.join(os.tmpdir(), 'claude')];
const SKILLS = { dir: path.join(os.homedir(), '.claude', 'skills'), libraries: ['ui-snippets', 'dev-playbooks'] };

const g = globalThis as typeof globalThis & { __studioRuns?: Map<string, Run> };
const runs: Map<string, Run> = (g.__studioRuns ??= new Map());

// ---------- input queue ----------

class MessageQueue implements AsyncIterable<SDKUserMessage> {
  private items: SDKUserMessage[] = [];
  private wake: (() => void) | null = null;
  closed = false;
  get size() {
    return this.items.length;
  }
  push(m: SDKUserMessage) {
    this.items.push(m);
    this.wake?.();
  }
  close() {
    this.closed = true;
    this.wake?.();
  }
  async *[Symbol.asyncIterator]() {
    while (true) {
      const next = this.items.shift();
      if (next) {
        yield next;
        continue;
      }
      if (this.closed) return;
      await new Promise<void>((r) => (this.wake = r));
      this.wake = null;
    }
  }
}

export type ImageInput = { mediaType: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'; data: string };

const userMessage = (threadId: string, text: string, images: ImageInput[] = []): SDKUserMessage =>
  ({
    type: 'user',
    message: {
      role: 'user',
      content: images.length
        ? [...images.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.mediaType, data: i.data } })), { type: 'text', text }]
        : text,
    },
    parent_tool_use_id: null,
    session_id: threadId,
  }) as SDKUserMessage;

const pinnedLine = (skills: string[]) =>
  skills.length ? `\n- This project always uses these skills: ${skills.join(', ')}. Load them before you work.` : '';

// ---------- public API ----------

export function isRunning(threadId: string): boolean {
  return runs.has(threadId);
}

export function runningThreads(): string[] {
  return [...runs.keys()];
}

async function setState(threadId: string, projectId: string, state: RunState) {
  publish({ type: 'state', threadId, state });
  await updateProject(projectId, (p) => {
    if (p.threads[threadId]) p.threads[threadId].lastState = state;
  }).catch(() => {});
}

/**
 * Send a message: joins the thread's active run, or starts a new one.
 * `echo`: the server wrote this message (wizard, import, approve), so show it in the chat;
 * messages typed in the page are already shown there.
 */
export async function send(project: Project, threadId: string, text: string, opts: { mode?: PermissionMode; echo?: boolean; images?: ImageInput[] } = {}): Promise<void> {
  if (opts.echo) publish({ type: 'message', threadId, messageId: `srv-${Date.now()}`, role: 'user', text });
  const active = runs.get(threadId);
  if (active && !active.queue.closed) {
    turnStarted(active);
    active.queue.push(userMessage(threadId, text, opts.images));
    return;
  }
  // All registry writes happen before the run starts, so a failed write never leaves a run going.
  // A CLI session seen for the first time gets app metadata now.
  let resume = true;
  const fresh = await updateProject(project.id, (p) => {
    p.threads[threadId] ??= { ...newThreadMeta(), started: true };
    const m = p.threads[threadId];
    resume = m.started;
    m.started = true;
    m.title ??= text.replace(/\s+/g, ' ').slice(0, 60);
  });
  const settings = await getSettings();
  const ctx: GuardContext = { projectDir: fresh.dir, readRoot: settings.projectsRoot, extraWriteDirs: [PLANS_DIR], cliDirs: cliDirs(fresh.dir), skills: SKILLS };

  const queue = new MessageQueue();
  const abort = new AbortController();
  queue.push(userMessage(threadId, text, opts.images));

  const run: Run = { threadId, projectId: fresh.id, queue, abort, lastTotal: 0, mode: opts.mode ?? fresh.mode, background: [], betweenTurns: false, q: undefined as unknown as Query };
  run.q = query({
    prompt: queue,
    options: {
      cwd: fresh.dir,
      systemPrompt: { type: 'preset', preset: 'claude_code', append: STUDIO_APPEND + pinnedLine(fresh.pinnedSkills ?? []) },
      settingSources: ['user', 'project', 'local'],
      permissionMode: opts.mode ?? fresh.mode,
      canUseTool: makeCanUseTool(run, ctx),
      hooks: { PreToolUse: [{ hooks: [makeGuardHook(ctx, run)] }] },
      ...(resume ? { resume: threadId } : { sessionId: threadId }),
      model: fresh.model || 'sonnet',
      effort: fresh.effort ?? 'medium',
      includePartialMessages: true,
      abortController: abort,
    },
  });
  runs.set(threadId, run);
  await setState(threadId, fresh.id, 'running'); // never throws: setState swallows registry errors
  void consume(run);
}

/** Stop the thread's run. Open asks are denied. */
export async function stop(threadId: string): Promise<boolean> {
  const run = runs.get(threadId);
  if (!run) return false;
  run.queue.close();
  closeThreadAsks(threadId, { permission: { decision: 'deny', note: 'Stopped by the user.' }, question: null, plan: { approve: false, note: 'Stopped by the user.' } });
  try {
    await Promise.race([run.q.interrupt(), new Promise((r) => setTimeout(r, 3000))]);
  } catch {}
  run.abort.abort();
  return true;
}

/** Change the permission mode of the project, and of the thread's run if one is active. */
export async function setMode(threadId: string, projectId: string, mode: PermissionMode): Promise<void> {
  await updateProject(projectId, (p) => {
    p.mode = mode;
  });
  const run = runs.get(threadId);
  if (run) {
    run.mode = mode;
    await run.q.setPermissionMode(mode).catch(() => {});
  }
  publish({ type: 'mode', threadId, mode });
}

// ---------- permissions ----------

/** Runs on every tool call, before the CLI's own permission check: hard denies and forced asks. */
function makeGuardHook(ctx: GuardContext, run: Run): HookCallback {
  return async (input) => {
    if (input.hook_event_name !== 'PreToolUse') return {};
    const toolInput = (input.tool_input ?? {}) as Record<string, unknown>;
    const verdict = checkTool(ctx, input.tool_name, toolInput);
    const file = typeof toolInput.file_path === 'string' ? path.resolve(ctx.projectDir, toolInput.file_path) : '';
    if (!verdict && file && (input.tool_name === 'Write' || input.tool_name === 'Edit') && within(file, PLANS_DIR)) run.planFile = file;
    if (!verdict) return {};
    return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: verdict.kind, permissionDecisionReason: verdict.reason } };
  };
}

const ruleFor = (tool: string, input: Record<string, unknown>) => (typeof input.command === 'string' ? `${tool}(${input.command})` : tool);

function questionsOf(input: Record<string, unknown>): Question[] | null {
  if (!Array.isArray(input.questions) || !input.questions.length || input.questions.length > 4) return null;
  const out: Question[] = [];
  for (const q of input.questions as Record<string, unknown>[]) {
    if (!q || typeof q.question !== 'string' || !Array.isArray(q.options)) return null;
    out.push({
      question: q.question,
      header: typeof q.header === 'string' ? q.header : undefined,
      multiSelect: q.multiSelect === true,
      options: (q.options as Record<string, unknown>[]).map((o) => ({ label: String(o?.label ?? ''), description: typeof o?.description === 'string' ? o.description : undefined })),
    });
  }
  return out;
}

function makeCanUseTool(run: Run, ctx: GuardContext): CanUseTool {
  const { threadId, projectId } = run;
  const waiting = async <T,>(p: Promise<T>) => {
    await setState(threadId, projectId, 'waiting');
    const v = await p;
    if (runs.get(threadId) === run) await setState(threadId, projectId, 'running');
    return v;
  };

  return async (tool, input, { signal, agentID }) => {
    // The guard also runs here: canUseTool is the last word before a tool runs.
    const verdict = checkTool(ctx, tool, input);
    if (verdict?.kind === 'deny') return { behavior: 'deny', message: verdict.reason };

    if (tool === 'AskUserQuestion') {
      const questions = questionsOf(input);
      if (!questions) return { behavior: 'deny', message: 'Malformed questions: give 1-4 questions, each with options.' };
      const a = await waiting(waitFor<QuestionAnswer>(threadId, 'question', (askId) => publish({ type: 'question', threadId, askId, questions }), null, signal));
      return a ? { behavior: 'allow', updatedInput: { ...input, answers: a.answers } } : { behavior: 'deny', message: 'The user closed the question without answering; use your best judgment.' };
    }

    if (tool === 'ExitPlanMode') {
      const plan = await planText(run, input);
      const a = await waiting(waitFor<PlanAnswer>(threadId, 'plan', (askId) => publish({ type: 'plan', threadId, askId, plan }), { approve: false }, signal));
      if (!a.approve) return { behavior: 'deny', message: a.note ? `The user wants changes to the plan: ${a.note}` : 'The user did not approve the plan. Ask what to change.' };
      await setMode(threadId, projectId, 'acceptEdits');
      return { behavior: 'allow', updatedInput: input };
    }

    // Auto mode runs like the CLI in the editor: whatever the guard finds safe (commands, edits, subagents)
    // just runs. Risky calls have a verdict and still ask below; secrets were denied above.
    // Searching and listing commands (grep, ls, cat, git status...) never ask, in any mode, like the CLI.
    if (!verdict && typeof input.command === 'string' && isReadOnly(input.command)) return { behavior: 'allow', updatedInput: input };
    if (!verdict && run.mode === 'acceptEdits') return { behavior: 'allow', updatedInput: input };

    // The CLI asks about everything outside the project. Reading a global skill never needs a prompt;
    // in Auto mode, library entries are edits like any other.
    if (!verdict) {
      const file = path.resolve(ctx.projectDir, String(input.file_path ?? input.path ?? ''));
      const reads = (tool === 'Read' || tool === 'Glob' || tool === 'Grep') && within(file, SKILLS.dir);
      const saves = run.mode === 'acceptEdits' && (tool === 'Write' || tool === 'Edit') && inLibrary(ctx, file);
      if (reads || saves) return { behavior: 'allow', updatedInput: input };
    }

    const rule = ruleFor(tool, input);
    if (verdict?.kind !== 'ask') {
      const found = await findThread(threadId);
      if (found?.meta.sessionAllow.includes(rule)) return { behavior: 'allow', updatedInput: input };
    }

    const a = await waiting(
      waitFor<PermissionAnswer>(threadId, 'permission', (askId) => publish({ type: 'permission', threadId, askId, tool, input, reason: verdict?.reason, fromSubagent: !!agentID }), { decision: 'deny' }, signal),
    );
    if (a.decision === 'deny') return { behavior: 'deny', message: a.note ? `The user denied this: ${a.note}` : 'The user denied this.' };
    if (a.decision === 'session' && !verdict) {
      await updateProject(projectId, (p) => {
        const m = p.threads[threadId];
        if (m && !m.sessionAllow.includes(rule)) m.sessionAllow.push(rule);
      });
    }
    return { behavior: 'allow', updatedInput: input };
  };
}

/** The plan: from the tool input when present, else from the plan file the run wrote. */
async function planText(run: Run, input: Record<string, unknown>): Promise<string> {
  if (typeof input.plan === 'string' && input.plan.trim()) return input.plan;
  const file = typeof input.planFilePath === 'string' ? input.planFilePath : run.planFile;
  if (file && within(file, PLANS_DIR)) {
    const text = await fs.readFile(file, 'utf8').catch(() => '');
    if (text.trim()) return text;
  }
  return '_Weeblet did not share the plan text. Ask it to describe the plan in chat, or approve to continue._';
}

// ---------- SDK messages → events ----------

type Block = { type: string; text?: string; id?: string; name?: string; input?: unknown; tool_use_id?: string; content?: unknown; is_error?: boolean };

/** A main-thread message means a new turn: after a background task ends, the CLI starts one by itself. */
function turnStarted(run: Run) {
  if (!run.betweenTurns) return;
  run.betweenTurns = false;
  publish({ type: 'background', threadId: run.threadId, tasks: [] });
}

/** After a result: keep the run open while background work goes on, otherwise let the CLI exit. */
function settle(run: Run) {
  if (!run.betweenTurns || run.queue.closed || run.queue.size) return;
  if (run.background.length) publish({ type: 'background', threadId: run.threadId, tasks: run.background });
  else run.queue.close();
}

/** 'claude-haiku-5-5-20260101' → 'haiku 5.5' */
const modelName = (id?: string) => id?.replace(/^claude-/, '').replace(/-\d{8}$/, '').replace(/-(\d+)-(\d+)$/, ' $1.$2');

async function consume(run: Run): Promise<void> {
  const { threadId, projectId } = run;
  let currentMessage = '';
  const texts = new Map<string, string>();
  const toolsSeen = new Set<string>();
  let failed = false;
  try {
    for await (const msg of run.q as AsyncIterable<SDKMessage>) {
      switch (msg.type) {
        case 'system':
          if (msg.subtype === 'init') publish({ type: 'session', threadId, sessionId: msg.session_id, model: msg.model });
          else if (msg.subtype === 'task_started' && msg.tool_use_id && msg.task_type === 'local_agent') publish({ type: 'subagent', threadId, toolId: msg.tool_use_id });
          else if (msg.subtype === 'task_notification' && msg.tool_use_id) publish({ type: 'subagent', threadId, toolId: msg.tool_use_id, done: true });
          else if (msg.subtype === 'background_tasks_changed') {
            run.background = msg.tasks.filter((t) => !t.ambient).map((t) => t.description);
            // The CLI normally starts a turn to report what finished; close only if it doesn't.
            if (run.background.length) settle(run);
            else setTimeout(() => settle(run), 5000);
          }
          break;
        case 'stream_event': {
          if (msg.parent_tool_use_id) break;
          turnStarted(run);
          const ev = msg.event as { type: string; message?: { id: string }; delta?: { type: string; text?: string; thinking?: string } };
          if (ev.type === 'message_start' && ev.message) currentMessage = ev.message.id;
          else if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta' && ev.delta.text) {
            publish({ type: 'text-delta', threadId, messageId: currentMessage, text: ev.delta.text });
          } else if (ev.type === 'content_block_delta' && ev.delta?.type === 'thinking_delta' && ev.delta.thinking) {
            publish({ type: 'thinking-delta', threadId, messageId: currentMessage, text: ev.delta.thinking });
          }
          break;
        }
        case 'assistant': {
          if (msg.parent_tool_use_id) {
            const model = modelName(msg.message.model);
            for (const b of msg.message.content as Block[]) {
              if (b.type === 'tool_use') publish({ type: 'subagent', threadId, toolId: msg.parent_tool_use_id, model, step: { name: b.name ?? 'tool', input: b.input } });
            }
            break;
          }
          const id = msg.message.id;
          for (const b of msg.message.content as Block[]) {
            if (b.type === 'text' && b.text) {
              const text = (texts.get(id) ? texts.get(id) + '\n\n' : '') + b.text;
              texts.set(id, text);
              publish({ type: 'message', threadId, messageId: id, role: 'assistant', text });
            } else if (b.type === 'tool_use' && b.id && !toolsSeen.has(b.id)) {
              toolsSeen.add(b.id);
              publish({ type: 'tool-start', threadId, toolId: b.id, name: b.name ?? 'tool', input: b.input });
            }
          }
          break;
        }
        case 'user': {
          if (msg.parent_tool_use_id) break;
          const content = (msg.message as { content?: unknown }).content;
          if (!Array.isArray(content)) break;
          for (const b of content as Block[]) {
            if (b.type === 'tool_result' && b.tool_use_id) {
              publish({ type: 'tool-end', threadId, toolId: b.tool_use_id, ok: !b.is_error, output: resultText(b.content).slice(0, 4000) });
            }
          }
          break;
        }
        case 'result': {
          const total = msg.total_cost_usd ?? 0;
          const delta = Math.max(0, total - run.lastTotal);
          run.lastTotal = total;
          const project = await updateProject(projectId, (p) => {
            if (p.threads[threadId]) p.threads[threadId].costUsd += delta;
          }).catch(() => null);
          const ok = msg.subtype === 'success';
          publish({
            type: 'result',
            threadId,
            ok,
            costUsd: delta,
            totalCostUsd: project?.threads[threadId]?.costUsd ?? delta,
            ...(ok ? {} : { error: (msg as { errors?: string[] }).errors?.join('\n') || msg.subtype }),
          });
          run.betweenTurns = true;
          settle(run);
          break;
        }
      }
    }
  } catch (e) {
    if (!run.abort.signal.aborted) {
      failed = true;
      publish({ type: 'error', threadId, message: (e as Error).message });
    }
  } finally {
    run.queue.close();
    closeThreadAsks(threadId, { permission: { decision: 'deny' }, question: null, plan: { approve: false } });
    if (runs.get(threadId) === run) runs.delete(threadId);
    await setState(threadId, projectId, failed ? 'error' : 'idle');
  }
}
