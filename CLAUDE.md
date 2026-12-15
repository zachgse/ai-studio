# CLAUDE.md: Claude Studio

## Overview
Claude Studio is a local Next.js web app: a user interface for Claude Code. Its agent, **Weeblet**, is the Claude Code CLI agent under another name: same features and behavior, including subagents. It runs on the Claude Agent SDK with the `claude_code` preset, so cost, login and behavior match the CLI. It runs on 127.0.0.1 only, for one user.
Stack: Next.js 16 (App Router), React 19, TypeScript (strict), `@anthropic-ai/claude-agent-sdk`, plain CSS with tokens, Vitest, Playwright. No database: JSON files in `data/`.

## Commands
| Task | Command |
|---|---|
| Dev server | `npm run dev` (binds 127.0.0.1:3000) |
| Build / start | `npm run build` / `npm start` |
| Type check | `npx tsc --noEmit` |
| Unit tests | `npm test` (Vitest) |
| End-to-end | `npm run e2e` (Playwright, port 3200, own registry in `tests/.e2e-data`). Real Haiku run: costs a few cents. Stop any other `next dev` in this folder first |

## Context index
| File | Contains |
|---|---|
| `docs/requirements.md` | Scope: goals, features per phase, non-goals, acceptance criteria |
| `docs/architecture.md` | File structure, tech stack, data flow, SDK integration, decisions, constraints, known risks |
| `docs/database.md` | Storage: JSON files in `data/`, their schemas, the SDK session store, migrations |
| `docs/design-system.md` | UI: tokens, fonts, components, layout, the Weeblet character and its states |
| `docs/implementation.md` | Build flow: phases, order of work, how each phase is verified |
| `TODO.md` | Phase-by-phase task list. Tick `- [x]` as tasks finish. |

Read only the docs a task needs.

## Agent guidelines
- Work on one phase at a time, in `TODO.md` order. Tick each task the moment it is done and verified.
- Load the matching global skill before you work: `nextjs-development` / `nextjs-best-practices` for routes, `react-development` for components, `typescript-type-safety` for types, `testing` for tests, `frontend-design` / `ui-ux-pro-max` for UI.
- Next.js 16 has changed since your training data. Check `node_modules/next/dist/docs/` or the skill before you use an API.
- When a decision, schema or flow changes, update the doc that owns it in the same change.
- Reuse the working parts of `../ai-agency` (`lib/guard.ts`, `lib/bus.ts`, `components/QuestionModal.tsx`, `lib/usage.ts`, `lib/brief.ts`) by porting them, not by importing across repos.

## Safety and quality
- Weeblet must behave like the CLI. Don't add prompts, options or tool limits to `query()` that change how it works; rules about behavior belong in the user's `CLAUDE.md` files, which both read. The only intended difference is the guard below.
- Every tool call goes through `lib/guard.ts` before `canUseTool` asks the user. In Auto mode (default for new projects) calls the guard has no verdict on run without asking, commands included, like the CLI in the editor. Secrets (`.env*`, keys, credentials) are always denied. Anything else risky always asks, in every mode: writes outside the project, reads outside the projects root, git history, publishing, global installs, other global skills. The two library skills (`ui-snippets`, `dev-playbooks`) follow the mode. Subagents go through the same guard.
- The server binds 127.0.0.1 only. `proxy.ts` refuses any request whose Host is not loopback (DNS rebinding). API routes also check same-origin and the JSON content type, plus `STUDIO_TOKEN` when it is set. If a route's body limit goes up, keep `proxyClientMaxBodySize` above it.
- Never commit to a user's project unless the user clicked Commit or asked for it.
- `npx tsc --noEmit` and `npm test` must pass before a task is ticked. UI tasks also need a browser check.

## Guardrails
- No database, no auth system, no hosting: this app is local-only.
- No orchestrator or team editor: subagents are the CLI's own, started by Weeblet.
- The Weeblet character is an original design (see `docs/design-system.md`). Never model it on an existing copyrighted character.
- Keep files small and focused. Server-only code lives in `lib/server/` and imports `server-only`.
