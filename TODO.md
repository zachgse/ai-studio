# TODO: Claude Studio

Tick tasks (`- [x]` and ~~strike~~) as they finish. Details for each phase are in `docs/implementation.md`.

## Phase 0: Plan and setup
- [x] ~~Grill the design and agree the scope~~
- [x] ~~Write CLAUDE.md~~
- [x] ~~Write docs/requirements.md~~
- [x] ~~Write docs/architecture.md~~
- [x] ~~Write docs/database.md~~
- [x] ~~Write docs/design-system.md~~
- [x] ~~Write docs/implementation.md~~
- [x] ~~Write TODO.md~~
- [x] ~~Scaffold Next.js 16 app (TS, App Router, 127.0.0.1) and `git init`~~
- [x] ~~Install the SDK, server-only, nanoid, react-markdown, remark-gfm, vitest, playwright~~
- [x] ~~Port tokens + fonts into globals.css / layout.tsx~~
- [x] ~~Port and adapt guard.ts with unit tests~~
- [x] ~~Port bus.ts and request.ts~~

## Phase 1: Core chat
- [x] ~~registry.ts + /api/projects (list, add, remove, settings)~~
- [x] ~~sessions.ts: list SDK sessions for a project~~
- [x] ~~runner.ts: start / continue / stop a run for each thread (single agent, resume, partial messages)~~
- [x] ~~Map SDK messages to StudioEvent; record sessionId + cost~~
- [x] ~~pending.ts + canUseTool (guard → mode → session rules → modal)~~
- [x] ~~/api/stream SSE with per-thread replay~~
- [x] ~~/api/threads routes (new, history, rename, delete, send, stop, answer)~~
- [x] ~~Shell + Sidebar (projects, threads)~~
- [x] ~~Chat: streaming messages, collapsible ToolRow and thinking~~
- [x] ~~Composer: mode switch, model/effort picker, Stop~~
- [x] ~~PermissionModal (once / session / deny + note) + "Later" to put a request off~~
- [x] ~~QuestionModal (ported)~~
- [x] ~~PlanCard (Approve and build / Revise)~~
- [x] ~~Concurrent threads across projects~~
- [x] ~~Interrupted-run handling after restart~~
- [x] ~~Phase 1 tests: unit + Playwright smoke + `claude --resume` check~~

## Phase 2: Docs
- [x] ~~Default templates for the six docs~~
- [x] ~~/api/templates + Settings templates editor~~
- [x] ~~Drafting prompts (Quick / Detailed) + doc-upkeep rule in STUDIO_APPEND~~
- [x] ~~Wizard: name, stack preset, doc choices, mode, input~~
- [x] ~~Wizard creates the folder, git init, registry entry, drafting thread~~
- [x] ~~DocsPane: tabs, editor + preview, save~~
- [x] ~~Approve and start / Approve all~~
- [x] ~~Pin a doc to a message~~
- [x] ~~Import an existing folder + draft the missing docs~~
- [x] ~~Phase 2 tests: Playwright wizard smoke~~

## Phase 3: Changes and git
- [x] ~~git.ts: status, diff, commit (execFile)~~
- [x] ~~/api/git routes~~
- [x] ~~ChangesPane: file list, doc badges, diff view~~
- [x] ~~Commit box~~
- [x] ~~Refresh on result + focus~~
- [x] ~~Phase 3 tests: diff parsing unit + Playwright smoke~~

## Phase 4: Polish
- [x] ~~Weeblet SVG (original swordsman design)~~
- [x] ~~Weeblet state machine + animations (idle, thinking, reading, editing, running, waiting, done/error)~~
- [x] ~~Mini avatar + reduced-motion fallback~~
- [x] ~~Usage meters (ported) + thread cost~~
- [x] ~~/skill and @file autocomplete~~
- [x] ~~Skill pin chips for each project and each message~~
- [x] ~~Image paste / drop~~
- [x] ~~Browser notifications + tab-title badge~~
- [x] ~~Phase 4 tests + light/dark browser check~~

## Phase 5: Project list
- [x] ~~List every folder in the projects root; remove the Add project button~~
