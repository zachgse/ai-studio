# Database

## Type
No database server. Storage is:
1. **JSON files** in `data/` (gitignored), owned by the app.
2. **The SDK session store** in `~/.claude/projects/<encoded-cwd>/*.jsonl`, owned by Claude Code. Threads read it and never write to it directly.
3. **Each project's own folder**: its docs and git history.

Writes to JSON are atomic: write `file.tmp`, then rename. Each file has a `version` field for migrations.

## Schemas

### `data/projects.json`
```ts
type ProjectsFile = { version: 1; projects: Project[] };
type Project = {
  id: string;              // nanoid
  name: string;
  dir: string;             // absolute path, normalised
  createdAt: string;       // ISO
  found?: true;            // sits directly in the projects root; hidden while its folder is not there
  docs: DocKey[];          // which docs this project uses
  mode: 'default' | 'acceptEdits' | 'plan';   // last used mode; 'acceptEdits' is shown as Auto, the default for new projects
  model?: string; effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  pinnedSkills: string[];
  pinnedDocs: DocKey[];
  threads: Record<string, ThreadMeta>;   // keyed by thread id = SDK session id
  docsReview?: { threadId: string; startedAt: string };  // drafts waiting for Approve and start
};
type DocKey = 'claude' | 'requirements' | 'architecture' | 'database' | 'design-system' | 'implementation' | 'todo';
type ThreadMeta = {
  title?: string;
  started: boolean;        // false until the first run starts (no session file yet)
  createdAt: string;
  costUsd: number;         // summed from result messages
  lastState: 'idle' | 'running' | 'waiting' | 'error' | 'interrupted';
  sessionAllow: string[];  // "Allow for this session" rules, e.g. "Bash(npm test)"
};
```
Sessions started from the CLI in a registered project's folder show up as threads with no app metadata (`title` comes from the first prompt).

### `data/settings.json`
```ts
type Settings = {
  version: 1;
  projectsRoot: string;    // default ~/Documents/Projects; its folders are the project list; the wizard's default location
  boilerplateDir?: string; // template folder; unset or '' = <projectsRoot>/00-CLAUDE-BOILERPLATE
  defaultModel?: string;
  notifications: boolean;
};
```

### `data/templates/<DocKey>.md`
Your template overrides. When a file is missing, the app uses that doc from the boilerplate folder (`CLAUDE.md`, `TODO.md`, `docs/*.md`), and if that is missing too, `templates/<DocKey>.md` from the repo.

## Migrations
`lib/server/registry.ts` holds a `migrate(file)` function for each version step, run on load. A file with an unknown future version is left alone and the app shows an error.

## Integrity
- `Project.dir` is unique (compared case-insensitively).
- `GET /api/projects` registers every new folder in the projects root (hidden and generated folders are skipped). An entry with `found` whose folder is missing is hidden, not deleted, so its settings and threads return with the folder.
- Removing a project (only possible outside the projects root) removes only the registry entry, never the folder.
- Deleting a thread removes the metadata. Deleting the SDK session file needs a second confirmation.
