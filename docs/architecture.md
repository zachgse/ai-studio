# Architecture

## Tech stack
| Layer | Choice |
|---|---|
| Framework | Next.js 16 App Router, Node runtime for all API routes |
| UI | React 19, plain CSS with tokens (`app/globals.css`), `next/font` (Dela Gothic One, M PLUS Rounded 1c) |
| Language | TypeScript, strict |
| Agent | `@anthropic-ai/claude-agent-sdk` `query()` |
| Streaming to the browser | Server-Sent Events (in-process pub/sub bus) |
| Storage | JSON files in `data/` and the SDK's session store `~/.claude/projects` (see database.md) |
| Git | the `git` CLI through `child_process.execFile` (no shell) |
| Markdown | `react-markdown` + `remark-gfm` for the preview, a plain `<textarea>` editor |
| Diffs | `git status --porcelain -z` and `git diff HEAD` parsed in `lib/diff.ts`, rendered as a table in ChangesPane |
| Tests | Vitest (lib), Playwright (end-to-end) |
| Runtime | Node 26, Windows 11 |

## File structure
```
app/
  layout.tsx, page.tsx, globals.css
  api/
    projects/route.ts            GET list; registers new folders in the projects root
    projects/[id]/route.ts       GET one, PATCH settings (mode, pins), DELETE remove from the list
    threads/route.ts             GET ?project=, POST new
    threads/[id]/route.ts        GET history, PATCH rename, DELETE
    threads/[id]/send/route.ts   POST message: starts or continues a run
    threads/[id]/stop/route.ts   POST interrupt
    threads/[id]/answer/route.ts POST permission, question or plan answer
    threads/[id]/mode/route.ts   POST permission mode (saved on the project, applied to a live run)
    settings/route.ts            GET/PATCH data/settings.json
    stream/route.ts              GET SSE: all events, filtered by ?thread=
    docs/[project]/route.ts      GET the project docs + review state, PUT one doc
    docs/[project]/draft/route.ts   POST: read the code, draft the missing docs (import)
    docs/[project]/approve/route.ts POST: approve the drafts; the drafting thread starts building
    folders/route.ts             POST { path }: folders inside a path, for the wizard's folder browser
    wizard/route.ts              POST: create folder in the chosen location + git init + registry entry, start the drafting thread
    git/[project]/route.ts       GET branch + changed files; POST { action: 'init' | 'commit' }
    git/[project]/diff/route.ts  GET ?path= : one changed file's diff as numbered lines
    catalog/[project]/route.ts   GET ?kind=skills (global + project skills) | ?kind=files&q= (ranked project files)
    templates/route.ts           GET/PUT doc templates
    usage/route.ts               GET plan meters (cached 1 min; ?refresh=1, throttled to one per 10 s)
components/
  Shell.tsx          layout: header, sidebar, main, side pane tabs
  Sidebar.tsx        projects + threads
  Chat.tsx           messages, tool rows, thinking, composer (mode, model, effort, Stop)
  modals/AskModal.tsx  one modal for permission, questions and the plan card
  DocsPane.tsx       doc tabs, preview/edit, save, pin, review banner (Approve and start), Draft missing
  FolderPicker.tsx   folder browser used by the wizard
  Wizard.tsx         new project: name, folder, location, stack, docs, Quick/Detailed, model, effort
  Settings.tsx       projects folder, boilerplate folder, doc template editor
  modals/Dialog.tsx  plain modal (focus trap, Esc)
  ChangesPane.tsx    changed files (status letter, doc badge), diff view, commit box; refreshes on run results and window focus
  Weeblet.tsx        the SVG character (stage + mini avatar); the pose is a data attribute, CSS animates it
  Usage.tsx          plan meters in the header (5-hour, weekly)
  Composer.tsx       message box: / and @ autocomplete, skill chips (message / project pins), image paste/drop/attach
lib/
  types.ts           shared types (client-safe)
  client/api.ts      fetch helper (JSON, same origin)
  client/store.ts    reducer: SSE events → thread items, state, open asks
  docs.ts            the project docs (keys, paths, what each holds), stack presets (client-safe)
  host.ts            loopback Host check (DNS-rebinding defence, unit-tested)
  weeblet.ts         Weeblet's pose from a thread view (client-safe, unit-tested)
  client/notify.ts   browser notifications + tab title
  diff.ts            parse git status (-z) and unified diffs into numbered lines (client-safe, unit-tested)
  events.ts          event union sent over SSE (client-safe)
  server/
    guard.ts         path, secret and bash rules (ported from ai-agency)
    bus.ts           pub/sub with a per-thread ring buffer for reconnects
    runner.ts        one active run per thread: query(), canUseTool, interrupt
    pending.ts       awaiting permission/question promises keyed by id
    registry.ts      data/projects.json read/write (atomic)
    sessions.ts      list/read SDK sessions for a project
    docs.ts          read/write docs, templates (data/templates, else the boilerplate folder, else templates/), drafting + import prompts
    folders.ts       which locations a new project may use; create the folder; list folders
    git.ts           git via execFile, no shell: init, state (branch, HEAD, files), fileDiff, commit
    catalog.ts       skills (~/.claude/skills + project .claude/skills, front matter) and project files (git ls-files, else a walk)
    usage.ts         plan meters (ported)
    request.ts       same-origin, content-type, token checks
templates/           default doc templates (*.md)
data/                projects.json, settings.json, templates/ overrides (gitignored)
tests/               unit/, e2e/
```

## Data flow
1. **Send:** Composer → `POST /api/threads/:id/send` → `runner.start(thread, prompt)`. If the thread already has a run, the message goes into that run's streaming input. Otherwise `query()` starts with `resume: sessionId`.
2. **Stream:** SDK messages (with `includePartialMessages: true`) → mapped to `StudioEvent` → `bus.publish(threadId, event)` → `/api/stream` SSE → the client's reducer for each thread.
3. **Permission:** SDK calls `canUseTool(tool, input)`:
   - `guard.check()` runs first. A hard deny returns `deny` at once.
   - Allowed by the mode or by session rules → `allow`.
   - Otherwise `pending.create()` publishes a `permission` event. The modal POSTs `/answer`, which resolves the promise.
4. **Question:** AskUserQuestion goes through the same path, shown in the question modal.
5. **Plan:** ExitPlanMode with the plan → PlanCard. Approve → `setPermissionMode('acceptEdits')` + allow. Revise → deny with your notes.
6. **Docs, wizard:** the wizard creates the folder in the chosen location, runs `git init`, writes the registry entry, then starts a thread whose first prompt is the drafting prompt built from the templates and your input. You review the drafts in DocsPane, and Approve sends the "start building" message.
7. **Changes:** `GET /api/git/:project` re-runs after every `result` event (store `results` counter) and on window focus (edits made in VS Code). A diff is served only for paths git reports as changed. Commit stages all changes (or chosen changed files) and commits with the user's own git identity.

## SDK options (every run)
```ts
query({ prompt, options: {
  cwd: project.dir,
  systemPrompt: { type: 'preset', preset: 'claude_code', append: STUDIO_APPEND },
  settingSources: ['user', 'project', 'local'], // same as the CLI
  permissionMode: thread.mode,              // 'default' | 'acceptEdits' | 'plan'
  canUseTool, resume: thread.sessionId,
  model, effort, includePartialMessages: true,
  abortController,
}})
```
`STUDIO_APPEND` only tells the agent its name here (Weeblet) and to work as in the CLI, plus the project's pinned skills.

## Integrations
- Claude Agent SDK, using the existing Claude Code login (subscription or API key). The app stores no credentials.
- `git` CLI.
- Browser Notification API.

## Decisions
| # | Decision | Why |
|---|---|---|
| D1 | New repo; port ai-agency's guard, bus, question modal and usage | Removing the multi-agent parts would cost more than porting the clean parts |
| D2 | Agent SDK instead of starting the CLI | Same engine and billing, typed messages, canUseTool, resume |
| D3 | `settingSources: ['user','project','local']` | The same settings, skills, agents and CLAUDE.md files as the CLI |
| D4 | Weeblet is the CLI agent: subagents on, no behavior rules in the app. Which models subagents use (Haiku helpers, an Opus advisor for plan checks and repeated errors) is set in the user's global `CLAUDE.md` | The user wants no difference between the two (2026-12-15; replaces the earlier single-agent rule) |
| D5 | Sessions in the SDK store | Threads can be shared with `claude --resume` |
| D6 | No DB, JSON in `data/` | One user, little data |
| D7 | Docs read on demand through CLAUDE.md's index | Lower cost per turn, same as Claude Code |
| D8 | Guard before the permission modal. It refuses only secrets; other risky calls are forced to the modal in every mode, without "Allow for this session" | Matches what the CLI lets the user approve, while nothing leaves the project unseen |
| D9 | SSE instead of WebSocket | One-way stream; actions use POST; works in Next route handlers |
| D10 | The guard runs in a PreToolUse hook and again in canUseTool | The CLI auto-allows some calls (reads inside cwd, edits in Auto mode) without calling canUseTool; the hook sees every call |
| D11 | The plan card reads the CLI's plan file (`~/.claude/plans/*.md`); the guard allows `.md` writes there | In this CLI version ExitPlanMode's input carries no plan text |
| D12 | A run ends after its result when nothing is queued and no background subagent or command is running; the next message resumes the session. While background work goes on, the chat names it and Stop ends it | No idle CLI processes per thread |
| D13 | The plan card is shown in the ask modal, not inline in the chat | One place for everything Weeblet waits on |
| D14 | A freshly connected page gets the events of every request still waiting (`openAskEvents`) | A reload or a new tab must still show the modal, or the run hangs |
| D15 | Thread state loads with the history; a live `state` event wins over it | Otherwise loading history reset an interrupted thread to idle |
| D16 | `STUDIO_DATA_DIR` overrides `data/` | The end-to-end tests use their own registry |
| D17 | Drafting runs in Auto mode for that run only (`send(..., { mode })`); the project keeps its own mode | Drafting writes only doc files inside the new folder; asking per file adds nothing |
| D18 | Approving continues the drafting thread with a fixed build message | The thread already holds the context of the drafts |
| D19 | Messages the server writes (wizard, import, approve) are published as user messages | Otherwise the chat hides what Weeblet was asked |
| D21 | Docs and Changes are tabs of one side pane; both stay mounted | The change count stays live while Docs is shown |
| D22 | New and untracked files are shown as all-additions from the file itself; binary and >400 KB files get a note | `git diff` shows nothing for untracked files |
| D23 | Weeblet's pose is derived on the client from the thread view (open tool, asks, last result), not sent by the server | No new events; history and live runs give the same pose |
| D24 | Message skills are a line in the message ("Use these skills…"); project pins are a line in `STUDIO_APPEND`, read when a run starts | Skills stay model-invoked, as in the CLI; a pin added mid-run applies from the next run |
| D25 | Images go as base64 image blocks in the user message (≤5 per message, ≤5 MB each, PNG/JPEG/GIF/WebP), checked again on the server | The API's own limits; the send route takes bodies up to ~35 MB for this |
| D26 | Notifications fire only when the tab is hidden or the event is for another thread; permission is asked on the first Send or from Settings | Browsers only prompt during a click; no noise while the user is watching |
| D27 | `proxy.ts` refuses (421) every request whose Host header is not 127.0.0.1, localhost or [::1], pages and API alike; `proxyClientMaxBodySize` is 40 MB | DNS rebinding makes an attacker's page same-origin, so the Origin check alone let it drive the agent. The browser still sends the attacker's name as Host. The proxy buffers bodies and silently truncates past its limit, which must stay above the send route's image limit |
| D28 | New projects can go in any local folder except system folders, `~/.claude`, `~/.ssh`, generated folders and this app; links are resolved first. An existing folder is used only when empty. Network paths are refused before any disk access, and listing folders is a POST | The user keeps projects in several places. Opening a network path can send the Windows login to another machine, and a GET could be triggered by another site |
| D29 | Templates come from a boilerplate folder the user owns, read at draft time | One place to edit; a change applies to the next project with no copy step |
| D33 | Auto mode (`acceptEdits`, the default for new projects) auto-allows in `canUseTool` every call the guard has no verdict on, shell commands included; Ask mode prompts for what the CLI would ask about | The CLI in the editor runs commands without prompts. The guard still denies secrets and asks for risky calls in every mode, so Auto only skips the routine prompts |
| D34 | Read-only shell commands (grep, rg, ls, cat, git status/log/diff, find without -exec/-delete; no redirects or substitutions) run without asking in every mode, and may read anywhere in the projects root. Projects saved with mode `default` before D33 were moved to Auto once (`autoDefault` flag in `projects.json`) | The CLI never asks for searches; the stored `default` mode made every grep prompt |
| D35 | Quick thread: a hidden scratch project (`quick: true`, folder `data/quick`) behind the sidebar's Quick tab. Its past threads are the Claude Code sessions run in that folder, so they sync with the CLI. claude.ai app chats are not readable from here | Chat without picking a project |
| D30 | Weeblet can read all of `~/.claude/skills`, and save Markdown in the library skills `ui-snippets` and `dev-playbooks` (auto-allowed only in Auto-accept edits). Any other skill, or a library `SKILL.md` edit that adds hooks, tool grants or inline commands, always asks. The rest of `~/.claude` and shell commands there ask, except the CLI's own folder for the project (memory, large outputs), which follows the CLI's rules | Work is reused across projects. Skills are instructions every project follows, so changing one is a bigger step than changing a project file |
| D31 | The sidebar lists every folder in the projects root; there is no Add button. The list request registers new folders, and runs again on window focus | Nothing to set up: pick a folder and type, as with `claude` in a terminal. An entry is still needed for the mode, model, pins and threads |
| D20 | Registry writes retry the rename on EPERM/EBUSY/EACCES, and every registry write in `send()` happens before the run starts | Windows refuses a rename while another request reads the file; a failed write must never leave a run going |

## Constraints
- Local only: `next dev -H 127.0.0.1`. No LAN binding. The browser preview runs it on port 3100 through `Projects/.claude/launch.json`.
- Windows paths: normalise with `path.resolve` and compare case-insensitively in the guard.
- Server state (active runs, pending answers, bus) lives on `globalThis` so it survives dev hot reload. A server restart ends active runs, but threads stay resumable.

## Known risks
| Risk | Mitigation |
|---|---|
| SDK option names change (it's on 0.x) | Pin the version. All SDK calls live in `runner.ts`. Check the installed `sdk.d.ts` before changing them |
| The session-store layout is undocumented | Read it only through SDK helpers if they exist, otherwise through one parser in `sessions.ts` with tests |
| A user-level `settings.json` added later could add hooks or allow rules | The guard still runs first. Settings shows the active setting sources |
| Plan meters work only with a subscription login | Show "n/a" with an API key |
| Many SSE connections | One stream per tab, filtered by thread client-side |
| Long runs lost on restart | Show "interrupted, resume?" on threads whose last state was running |
| Commit fails when git has no user.name/user.email | The commit box shows git's own error; set the identity once with `git config --global` |
| Usage meters use the SDK's experimental usage call | If it changes or fails, the header shows "Plan limits unavailable"; nothing else depends on it |
| Images sent in a message are not shown again after a reload (history shows the text only) | The model still has them in the session |
| During drafting the mode switch shows the project's mode, not the run's Auto override | Cosmetic; the review banner says drafting is running |
