// Events sent from the server to the browser over SSE. Client-safe: no Node imports.
export type PermissionMode = 'default' | 'acceptEdits' | 'plan';

export type RunState = 'idle' | 'running' | 'waiting' | 'error' | 'interrupted';

export type QuestionOption = { label: string; description?: string };
export type Question = { question: string; header?: string; options: QuestionOption[]; multiSelect?: boolean };

export type StudioEvent =
  | { type: 'state'; threadId: string; state: RunState }
  | { type: 'session'; threadId: string; sessionId: string; model?: string }
  | { type: 'text-delta'; threadId: string; messageId: string; text: string }
  | { type: 'thinking-delta'; threadId: string; messageId: string; text: string }
  | { type: 'message'; threadId: string; messageId: string; role: 'assistant' | 'user'; text: string }
  | { type: 'tool-start'; threadId: string; toolId: string; name: string; input: unknown }
  | { type: 'tool-end'; threadId: string; toolId: string; ok: boolean; output: string }
  /** A subagent's progress. `toolId` is the Agent call that started it. */
  | { type: 'subagent'; threadId: string; toolId: string; model?: string; step?: { name: string; input: unknown }; done?: boolean }
  /** Work that goes on after the reply: names of background subagents and commands, empty when over. */
  | { type: 'background'; threadId: string; tasks: string[] }
  | { type: 'permission'; threadId: string; askId: string; tool: string; input: unknown; reason?: string; fromSubagent?: boolean }
  | { type: 'question'; threadId: string; askId: string; questions: Question[] }
  | { type: 'plan'; threadId: string; askId: string; plan: string }
  | { type: 'ask-closed'; threadId: string; askId: string }
  | { type: 'mode'; threadId: string; mode: PermissionMode }
  | { type: 'result'; threadId: string; ok: boolean; costUsd: number; totalCostUsd: number; error?: string }
  | { type: 'error'; threadId: string; message: string };

export type StampedEvent = StudioEvent & { id: number; at: number };
