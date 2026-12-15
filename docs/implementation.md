# Implementation

Build one phase at a time. Each phase is usable when it ends. The task list is `TODO.md`. Tick each task when it is done and verified.

## Phase 0: Setup
1. Scaffold Next.js 16 (TypeScript, App Router, no Tailwind) in this folder. Bind dev to 127.0.0.1.
2. Add `@anthropic-ai/claude-agent-sdk`, `server-only`, `nanoid`, `react-markdown`, `remark-gfm`. Dev: `vitest`, `@playwright/test`.
3. Port the tokens and fonts into `globals.css` and `layout.tsx`.
4. Port `guard.ts`, `bus.ts`, `request.ts` from ai-agency, adapted for single-project scope. Add unit tests for the guard first.

## Phase 1: Core chat
Order: registry → runner → stream → UI → modals.
1. `registry.ts` + `/api/projects`. `sessions.ts` lists the SDK sessions for a project dir.
2. `runner.ts`: start/continue/stop a run for each thread, map SDK messages to `StudioEvent`, record `sessionId` and cost.
3. `pending.ts` + `canUseTool` (guard → mode → session rules → modal). Handle AskUserQuestion and ExitPlanMode.
4. `/api/stream` SSE with a per-thread replay buffer.
5. UI: Shell, Sidebar, Chat (streaming text, ToolRow), Composer with the mode switch and model/effort picker, Stop.
6. Modals: Permission, Question, PlanCard.
7. **Verify:** unit tests (guard, store, history). Playwright (`tests/e2e/phase1.spec.ts`): pick a project from the list, send "create hello.txt", approve, see the file; a write outside the project asks, and Deny stops it. `subagents.spec.ts`: a background subagent runs, shows its steps, and its result reaches the reply. Resume an app thread with the CLI (`claude -p --resume <id>`), and check that a CLI session shows in the sidebar with a CLI badge. Done 2026-12-15.

## Phase 2: Docs
1. `templates/*.md` defaults + `/api/templates` + a Settings templates editor.
2. `docs.ts`: the drafting prompt for Quick/Detailed + the CLAUDE.md upkeep rule in `STUDIO_APPEND`.
3. Wizard: name, preset, doc ticks, mode, input → creates the folder, runs `git init`, adds it to the registry, starts the drafting thread.
4. DocsPane: tabs for each doc, editor + preview, save, unsaved marker, Approve and start / Approve all.
5. Import an existing folder → draft the missing docs.
6. **Verify:** unit tests for the drafting prompt. Playwright (`tests/e2e/phase2.spec.ts`): Quick wizard → docs exist with git → edit one → approve → the build message is sent. Import drafting checked in the browser. Done 2026-12-15.

## Phase 3: Changes and git
1. `git.ts`: status, diff for each file, commit (execFile, no shell).
2. ChangesPane: file list with doc badges, diff view, commit box. Refresh on `result` and on focus.
3. **Verify:** unit tests for status and diff parsing (`tests/unit/diff.test.ts`). Playwright (`tests/e2e/phase3.spec.ts`): a file Weeblet writes appears after the run; an outside edit appears on focus with its diff; Commit clears the list. Done 2026-12-15.

## Phase 4: Polish
1. Weeblet SVG + state machine from events. Mini avatar. Reduced-motion fallback.
2. UsageMeters (ported) + thread cost in the header.
3. Composer autocomplete: `/` skills and `@` files from `/api/catalog/:project`. Skill chips (this message, or pinned to the project) and doc pin chips.
4. Image paste/drop → image content blocks.
5. Notifications + tab-title badge for done/waiting.
6. **Verify:** unit tests for poses and the catalog (`tests/unit/weeblet.test.ts`, `catalog.test.ts`). Playwright (`tests/e2e/phase4.spec.ts`, no model run): idle Weeblet, meters, `/` and `@` autocomplete, project pin, pasted image. In the browser with Haiku: image answered, poses waiting → editing → thinking → done → idle, tab title "(1)", notification for an ask in another thread, light and dark. Done 2026-12-15.

## Definition of done (every task)
`npx tsc --noEmit` and `npm test` pass. UI tasks are checked in a browser. Docs are updated if a decision, schema or flow changed. The task is ticked in `TODO.md`.
