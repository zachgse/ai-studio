# Requirements

## Goal
Give Claude Code a web interface for starting and building projects. Using the app should be the same as using the CLI: same engine, same login, same cost, same skills. It adds a UI, a docs-first project setup, and one anime agent, Weeblet.

## Users
One user (the owner), on their own Windows machine, in a browser at `http://127.0.0.1:3000`.

## In scope

### Phase 1: Core chat
- R1.1 Projects sidebar: every folder directly in the projects root (default `~/Documents/Projects`, changeable in settings) is listed automatically, plus projects created in any other folder. Pick one and type: that starts a Claude Code session in its folder, as running `claude` there does. Only projects outside the root can be removed from the list.
- R1.2 Threads per project: create, rename, delete and resume. Threads are SDK sessions, so they can also be resumed with `claude --resume`.
- R1.3 Chat streams token by token. Tool calls show as collapsible rows. Thinking can be collapsed.
- R1.4 Permission modes: Auto (the default; like the CLI in the editor, commands, edits and subagents run without asking; risky calls still ask and secrets are denied), Ask (confirm every call the CLI would ask about), Plan. Each project remembers the last mode used.
- R1.5 Permission modal: Allow once / Allow for this session / Deny with a note. The guard runs before the modal: secrets are refused, and risky calls always ask (no session option). **Later** hides a request without answering it, and a "Weeblet needs you" bar in that thread brings it back, so other threads stay usable.
- R1.6 Question modal for AskUserQuestion, with options plus free text.
- R1.7 Plan card: Approve and build (switches to Auto and continues) or Revise (sends your notes back).
- R1.8 Model and effort picker for each thread.
- R1.9 Several threads can run at the same time. Each thread has one active run and a Stop button.
- R1.10 Weeblet behaves like the CLI agent, including subagents (built-in, global and project ones). An Agent row shows the subagent's model and steps.
- R1.11 Reuse across projects: Weeblet reads all global skills and saves tested snippets and setups to the two library skills. Creating or changing any other global skill always asks.

### Phase 2: Docs
- R2.1 New-project wizard: name, folder, location (any local folder, typed or browsed; default the projects root), a stack preset (optional), a choice of docs, the model and effort, and a mode: **Quick** (one paragraph) or **Detailed** (notes for each doc).
- R2.2 Docs: `CLAUDE.md` and `docs/requirements.md` are always included. `architecture.md`, `database.md`, `design-system.md`, `implementation.md` and `TODO.md` are optional. Each is made from a template: your version in settings, else the file in the boilerplate folder (default `00-CLAUDE-BOILERPLATE` in the projects root), else the app's default.
- R2.3 Weeblet drafts the docs. You review them in the docs pane, then click **Approve and start**, or **Approve all** without reading.
- R2.4 Docs pane: view and edit any of the project docs in markdown with a preview. You can pin a doc to a message.
- R2.5 In an existing project, Weeblet can draft any of the docs that are missing.
- R2.6 Weeblet keeps the docs current while it builds, as CLAUDE.md's guidelines require. Doc edits are flagged.

### Phase 3: Changes and git
- R3.1 New projects get `git init`.
- R3.2 Changed-files pane: files changed since HEAD, each with a diff. Doc files carry a badge.
- R3.3 Commit button with a message field. Weeblet commits only when you ask.

### Phase 4: Polish
- R4.1 Weeblet character, animated for each state (see design-system.md).
- R4.2 Header: plan usage meters (5-hour and weekly) and the cost of each thread.
- R4.3 `/skill` and `@file` autocomplete. Skill pins for each project and each message.
- R4.4 Image paste or drop into the chat.
- R4.5 Browser notification and a tab-title badge when a thread finishes or needs you.

## Out of scope (v1)
Terminal pane, code editor, an agent-team editor, a database, auth, remote or LAN access, mobile layout beyond a basic single column.

## Acceptance
- A project created in the app can be resumed in the VS Code Claude Code extension with `claude --resume`, and a CLI session shows up in the app.
- A write outside the project folder is denied, even after you click Allow. The global skills folder is the one exception (R1.11).
- The four phases each pass their Playwright smoke test (see implementation.md).
