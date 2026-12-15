// File and command rules, checked on every tool call before the permission modal.
// Ported from ai-agency lib/mission.ts check() and adapted to one agent per project.
// Pure: no I/O, so it is unit-tested directly (tests/unit/guard.test.ts).
import path from 'node:path';

export type GuardContext = {
  /** The project folder: the only place writes are allowed. */
  projectDir: string;
  /** Reads are allowed anywhere under this folder (the projects root). */
  readRoot: string;
  /** Home folder, used to expand "~" in commands. */
  home?: string;
  /** Extra folders Write/Edit may touch, e.g. the CLI's plan folder (~/.claude/plans). */
  extraWriteDirs?: string[];
  /** The user's global skills: readable. Markdown can be saved in the library skills; any other skill always asks. */
  skills?: { dir: string; libraries: string[] };
};

export type GuardVerdict =
  | { kind: 'deny'; reason: string }
  /** Allowed, but always goes to the permission modal, whatever the mode. */
  | { kind: 'ask'; reason: string }
  | null;

type ToolInput = Record<string, unknown>;

const SECRET = /^(\.env(\..*)?|.*\.(pem|key|p12|pfx)|id_(rsa|ed25519|ecdsa)(\.pub)?|\.npmrc|credentials(\.json)?)$/i;
const SECRET_GLOB = /\.env|\.(pem|key|p12|pfx)\b|id_(rsa|ed25519|ecdsa)|\.npmrc|credentials/i;
const NO_WRITE_DIRS = new Set(['node_modules', '.next', '.git']);
const READ_TOOLS = new Set(['Read', 'Glob', 'Grep', 'LS']);
const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
/** Tools that touch no files. The mode and the modal still decide on them. */
const FREE = new Set(['TodoWrite', 'WebSearch', 'WebFetch', 'Skill', 'AskUserQuestion', 'ExitPlanMode', 'BashOutput', 'KillShell', 'KillBash']);
/** The app is single-agent: subagents are never allowed. */
const NO_SUBAGENTS = new Set(['Agent', 'Task']);

// A blocklist can't make a shell safe; it stops the common ways to cause damage outside the change.
const BLOCKED: [RegExp, string][] = [
  [/\bgit\s+(push|reset\s+--hard|clean|rebase|filter-branch|gc|reflog\s+expire|remote|config)\b/i, 'Git commands that rewrite history, publish or change config are off-limits.'],
  [/\b(npm|pnpm|yarn|bun)\s+(publish|unpublish|deprecate|login|adduser|token|owner)\b|\b(vercel|netlify|firebase|fly|railway|heroku|wrangler|supabase)\b[^\n|;&]*\b(deploy|publish|prod|--prod|db\s+push)\b/i, 'Publishing and deploying are off-limits.'],
  [/\b(npm|pnpm|yarn|bun|pip|pipx|cargo|go)\b[^\n|;&]*\s(-g|--global|--location[= ]global)\b|\byarn\s+global\b/i, 'Global installs are off-limits: install inside the project only.'],
  [/\b(sudo|runas|su)\b|\b(shutdown|reboot|mkfs|diskpart|reg\s+(add|delete)|setx)\b|\bformat\s+[a-z]:/i, 'System commands are off-limits.'],
  [/\b(curl|wget|iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b[^\n]*\|\s*(sh|bash|zsh|pwsh|powershell|iex|node|python)\b/i, 'Piping a download into a shell is off-limits.'],
  [/\.env\b|\bid_(rsa|ed25519|ecdsa)\b|\.(pem|p12|pfx)\b|\.npmrc\b|credentials|\b(printenv|env)\s*($|[|;&>])|\bGet-ChildItem\s+env:|\bgci\s+env:|\bset\s*($|[|;&>])/i, 'Secrets and environment dumps are off-limits.'],
  [/\b(rm|rmdir|del|rd|Remove-Item|ri)\b[^\n|;&]*(\s|^)(\/|~|[a-z]:[\\/]?|\.\.)(\s|$|[\\/*])/i, 'Deleting outside the project folder is off-limits.'],
];
/** Allowed, but you always confirm them, even in Auto-accept edits. */
const ALWAYS_ASK: [RegExp, string][] = [
  [/\bgit\s+(commit|checkout|switch|restore|stash|merge|tag|branch\s+-[dDmM]|reset)\b/i, 'Changes git history or branches.'],
];
const ABS_PATH = /(?:^|[\s"'=(])((?:[a-z]:[\\/]|\/(?:c|d|e|home|Users|usr|etc|var|tmp|mnt)\/|~[\\/])[^\s"'|;&<>)]*)/gi;

/** Skill settings that grant tools or run commands: front matter keys, and the !`command` syntax. */
const SKILL_POWERS = /(hooks|allowed-tools)["']?\s*:|!`/i;

/** True if `p` is `root` or inside it. Case-insensitive on Windows. */
export function within(p: string, root: string): boolean {
  const norm = (s: string) => {
    const r = path.resolve(s);
    return process.platform === 'win32' ? r.toLowerCase() : r;
  };
  const rel = path.relative(norm(root), norm(p));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** Is this file inside one of the library skills (ui-snippets, dev-playbooks)? */
export function inLibrary(ctx: GuardContext, file: string): boolean {
  const { skills } = ctx;
  return !!skills && skills.libraries.some((l) => within(file, path.join(skills.dir, l)));
}

/** Saving into the global skills folder. Skills are instructions every project follows, so this is stricter than project files. */
function checkSkillWrite(ctx: GuardContext, abs: string, input: ToolInput): GuardVerdict {
  if (!abs.toLowerCase().endsWith('.md')) return { kind: 'deny', reason: 'Only Markdown files can be saved in the global skills folder.' };
  if (!inLibrary(ctx, abs)) return { kind: 'ask', reason: 'Creates or changes a global skill, which every project uses.' };
  const edits = Array.isArray(input.edits) ? (input.edits as ToolInput[]) : [];
  const added = [input.content, input.new_string, ...edits.map((e) => e?.new_string)].map((t) => String(t ?? '')).join('\n');
  if (path.basename(abs).toLowerCase() === 'skill.md' && SKILL_POWERS.test(added)) {
    return { kind: 'ask', reason: 'Changes what a global skill is allowed to run.' };
  }
  return null;
}

export function checkCommand(ctx: GuardContext, cmd: string): GuardVerdict {
  for (const [re, why] of BLOCKED) if (re.test(cmd)) return { kind: 'deny', reason: why };
  if (/(^|[\s"'\\/=])\.\.([\\/]|$|\s)/.test(cmd)) return { kind: 'deny', reason: 'Commands must stay inside the project folder: no "..".' };
  const home = ctx.home ?? process.env.USERPROFILE ?? process.env.HOME ?? '~';
  for (const [, p] of cmd.matchAll(ABS_PATH)) {
    const abs = path.resolve(p.replace(/^\/([a-z])\//i, '$1:/').replace(/^~/, home));
    if (!within(abs, ctx.projectDir)) return { kind: 'deny', reason: `Commands can only touch the project folder (${ctx.projectDir}).` };
  }
  for (const [re, why] of ALWAYS_ASK) if (re.test(cmd)) return { kind: 'ask', reason: why };
  return null;
}

/** Why a tool call is refused or must be confirmed, or null when the mode decides. */
export function checkTool(ctx: GuardContext, name: string, input: ToolInput = {}): GuardVerdict {
  if (NO_SUBAGENTS.has(name)) return { kind: 'deny', reason: 'Weeblet works alone: subagents are off.' };
  if (FREE.has(name) || name.startsWith('mcp__')) return null;
  if (name === 'Bash') return checkCommand(ctx, String(input.command ?? ''));

  const p = input.file_path ?? input.notebook_path ?? input.path;
  const abs = path.resolve(ctx.projectDir, p ? String(p) : '.');
  if (SECRET.test(path.basename(abs)) || (name === 'Grep' && SECRET_GLOB.test(String(input.glob ?? '')))) {
    return { kind: 'deny', reason: 'Secret files (.env, keys, credentials) are off-limits.' };
  }
  if (READ_TOOLS.has(name)) {
    const ok = within(abs, ctx.readRoot) || within(abs, ctx.projectDir) || (ctx.skills && within(abs, ctx.skills.dir));
    return ok ? null : { kind: 'deny', reason: 'Reads are limited to the projects folder and your global skills.' };
  }
  if (WRITE_TOOLS.has(name)) {
    if (ctx.extraWriteDirs?.some((d) => within(abs, d)) && abs.toLowerCase().endsWith('.md')) return null;
    if (ctx.skills && within(abs, ctx.skills.dir)) return checkSkillWrite(ctx, abs, input);
    if (!within(abs, ctx.projectDir)) return { kind: 'deny', reason: 'Only files inside this project can be changed.' };
    if (path.relative(ctx.projectDir, abs).split(/[\\/]/).some((s) => NO_WRITE_DIRS.has(s))) {
      return { kind: 'deny', reason: 'Generated folders (node_modules, .next, .git) are off-limits.' };
    }
    return null;
  }
  // Unknown built-in tool: let the mode and the modal decide.
  return null;
}
