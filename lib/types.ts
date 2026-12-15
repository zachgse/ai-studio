// Shared types for the API and the UI. Client-safe: no Node imports.
import type { PermissionMode, RunState } from './events';

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type DocKey = 'claude' | 'requirements' | 'architecture' | 'database' | 'design-system' | 'implementation' | 'todo';

/** App-side metadata for a thread. The thread id is also the SDK session id. */
export type ThreadMeta = {
  title?: string;
  createdAt: string;
  /** False until the first run has started (no SDK session file yet). */
  started: boolean;
  costUsd: number;
  lastState: RunState;
  /** "Allow for this session" rules: a tool name, or "Bash(<exact command>)". */
  sessionAllow: string[];
};

export type Project = {
  id: string;
  name: string;
  dir: string;
  createdAt: string;
  /** A folder directly in the projects folder: listed for as long as it is there, so it can't be removed from the list. */
  found?: true;
  /** The hidden scratch project behind Quick thread: no docs, not listed with the projects. */
  quick?: true;
  docs: DocKey[];
  mode: PermissionMode;
  model?: string;
  effort?: Effort;
  pinnedSkills: string[];
  pinnedDocs: DocKey[];
  threads: Record<string, ThreadMeta>;
  /** Set when the wizard or an import started drafting docs; cleared when the user approves them. */
  docsReview?: { threadId: string; startedAt: string };
};

export type Settings = {
  version: 1;
  /** Every folder in here is listed as a project. Also where the wizard creates projects unless you pick another location. */
  projectsRoot: string;
  /** Folder whose CLAUDE.md, TODO.md and docs/ are the templates. Unset: `00-CLAUDE-BOILERPLATE` in the projects root. */
  boilerplateDir?: string;
  defaultModel?: string;
  notifications: boolean;
};

/** A thread as the sidebar shows it: app metadata merged with the SDK session list. */
export type ThreadInfo = {
  id: string;
  title: string;
  updatedAt: number;
  costUsd: number;
  state: RunState;
  /** Started from the CLI, not from the app. */
  external: boolean;
};

/** One item of a thread's history, rebuilt from the SDK session file. */
export type HistoryItem =
  | { kind: 'text'; id: string; role: 'user' | 'assistant'; text: string; images?: string[] }
  | { kind: 'tool'; id: string; name: string; input: unknown; output?: string; ok?: boolean; sub?: SubagentView };

/** Live progress of the subagent an Agent call started. */
export type SubagentView = { model?: string; steps: { name: string; input: unknown }[]; done: boolean };

/** Claude plan limits: the 5-hour session window and the weekly window. */
export type UsageWindow = { pct: number; resetsAt: string | null };
export type UsageInfo = { available: boolean; fiveHour?: UsageWindow; sevenDay?: UsageWindow; fetchedAt: number; error?: string };
