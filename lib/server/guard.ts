// File and command rules, checked on every tool call before the permission modal.
// Ported from ai-agency lib/mission.ts check(). Secrets are refused. Anything else the CLI would let you
// approve is never refused here: it goes to the permission modal, in every mode. Applies to subagents too.
// Pure: no I/O, so it is unit-tested directly (tests/unit/guard.test.ts).
import path from 'node:path';

export type GuardContext = {
  /** The project folder: writes anywhere else are confirmed. */
  projectDir: string;
  /** Reads under this folder (the projects root) need no confirmation. */
  readRoot: string;
  /** Home folder, used to expand "~" in commands. */
  home?: string;
  /** Extra folders Write/Edit may touch, e.g. the CLI's plan folder (~/.claude/plans). */
  extraWriteDirs?: string[];
  /** The CLI's own folders for this project (memory, large tool outputs): its own permission rules decide there. */
  cliDirs?: string[];
  /** The user's global skills: readable. Markdown can be saved in the library skills; any other skill always asks. */
  skills?: { dir: string; libraries: string[] };
};

export type GuardVerdict =
  | { kind: 'deny'; reason: string }
  /** Allowed, but always goes to the permission modal, whatever the mode. */
  | { kind: 'ask'; reason: string }
  | null;

type ToolInput = Record<string, unknown>;

const SECRET = /^(\.env(\..*)?|.*\.(pem|key|p12|pfx)|id_(rsa|ed25519|ecdsa)(\.pub)?|\.npmrc|\.netrc|\.git-credentials|\.?credentials(\.json)?)$/i;
const SECRET_GLOB = /\.env|\.(pem|key|p12|pfx)\b|id_(rsa|ed25519|ecdsa)|\.npmrc|credentials/i;
const NO_WRITE_DIRS = new Set(['node_modules', '.next', '.git']);
const READ_TOOLS = new Set(['Read', 'Glob', 'Grep', 'LS']);
const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
/** Tools that touch no files. The mode and the modal still decide on them. */
const FREE = new Set(['Agent', 'Task', 'TodoWrite', 'WebSearch', 'WebFetch', 'Skill', 'AskUserQuestion', 'ExitPlanMode', 'BashOutput', 'KillShell', 'KillBash']);
const SHELLS = new Set(['Bash', 'PowerShell', 'Monitor']);

/** Never allowed, whatever the mode. */
const SECRET_COMMAND =
  /\.env\b|\bid_(rsa|ed25519|ecdsa)\b|\.(pem|p12|pfx)\b|\.npmrc\b|\.netrc\b|credentials|\b(printenv|env)\s*($|[|;&>])|\bGet-ChildItem\s+env:|\bgci\s+env:|\bset\s*($|[|;&>])/i;

// Allowed, but you always confirm them, even in Auto mode. A pattern list can't make a shell safe;
// it catches the common ways to cause damage outside the change.
const ALWAYS_ASK: [RegExp, string][] = [
  [/\bgit\s+(push|reset\s+--hard|clean|rebase|filter-branch|gc|reflog\s+expire|remote|config)\b/i, 'Publishes, rewrites git history or changes git config.'],
  [/\b(npm|pnpm|yarn|bun)\s+(publish|unpublish|deprecate|login|adduser|token|owner)\b|\b(vercel|netlify|firebase|fly|railway|heroku|wrangler|supabase)\b[^\n|;&]*\b(deploy|publish|prod|--prod|db\s+push)\b/i, 'Publishes or deploys.'],
  [/\b(npm|pnpm|yarn|bun|pip|pipx|cargo|go)\b[^\n|;&]*\s(-g|--global|--location[= ]global)\b|\byarn\s+global\b/i, 'Installs something for the whole computer, not just this project.'],
  [/\b(sudo|runas|su)\b|\b(shutdown|reboot|mkfs|diskpart|reg\s+(add|delete)|setx)\b|\bformat\s+[a-z]:/i, 'Changes system settings or needs admin rights.'],
  [/\b(curl|wget|iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b[^\n]*\|\s*(sh|bash|zsh|pwsh|powershell|iex|node|python)\b/i, 'Runs a script straight from the internet.'],
  [/\b(rm|rmdir|del|rd|Remove-Item|ri)\b[^\n|;&]*(\s|^)(\/|~|[a-z]:[\\/]?|\.\.)(\s|$|[\\/*])/i, 'Deletes something outside the project folder.'],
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
  if (!abs.toLowerCase().endsWith('.md')) return { kind: 'ask', reason: 'Saves a file that is not Markdown in the global skills folder.' };
  if (!inLibrary(ctx, abs)) return { kind: 'ask', reason: 'Creates or changes a global skill, which every project uses.' };
  const edits = Array.isArray(input.edits) ? (input.edits as ToolInput[]) : [];
  const added = [input.content, input.new_string, ...edits.map((e) => e?.new_string)].map((t) => String(t ?? '')).join('\n');
  if (path.basename(abs).toLowerCase() === 'skill.md' && SKILL_POWERS.test(added)) {
    return { kind: 'ask', reason: 'Changes what a global skill is allowed to run.' };
  }
  return null;
}

/** Commands that only read: searching and listing never needs a prompt, in any mode (the CLI allows them too). */
const READ_ONLY = new Set([
  'grep', 'egrep', 'fgrep', 'rg', 'ls', 'dir', 'cat', 'head', 'tail', 'wc', 'pwd', 'echo', 'tree', 'sort', 'uniq', 'cut', 'stat', 'file', 'which', 'where', 'type', 'basename', 'dirname', 'realpath', 'du', 'diff', 'jq',
  'get-content', 'get-childitem', 'select-string', 'get-location', 'test-path', 'measure-object', 'select-object', 'where-object', 'sort-object', 'format-table', 'resolve-path',
]);
const GIT_READ = /^git\s+(-C\s+\S+\s+)?(status|log|diff|show|ls-files|grep|rev-parse|blame|describe|shortlog)\b/i;

/** True when every part of the command only reads. Redirects, substitutions and `find -exec/-delete` are never read-only. */
export function isReadOnly(cmd: string): boolean {
  const c = cmd.replace(/\d?>\s*&\d|\d?>\s*\/dev\/null|\d?>\s*\$null/g, '').trim();
  if (!c || /[>`\n]|\$\(|<\(/.test(c)) return false;
  return c.split(/&&|\|\||;|\|/).every((part) => {
    const seg = part.trim();
    if (!seg) return false;
    if (GIT_READ.test(seg)) return !/\s--(output|ext-diff|exec-path)\b/.test(seg);
    const first = seg.split(/\s+/)[0].replace(/^.*[\\/]/, '').toLowerCase();
    if (first === 'find') return !/\s-(exec|execdir|delete|ok|fprint\w*|fls)\b/.test(seg);
    return READ_ONLY.has(first);
  });
}

export function checkCommand(ctx: GuardContext, cmd: string): GuardVerdict {
  if (SECRET_COMMAND.test(cmd)) return { kind: 'deny', reason: 'Secrets and environment dumps are off-limits.' };
  for (const [re, why] of ALWAYS_ASK) if (re.test(cmd)) return { kind: 'ask', reason: why };
  if (/(^|[\s"'\\/=])\.\.([\\/]|$|\s)/.test(cmd)) return { kind: 'ask', reason: 'Reaches outside the project folder ("..").' };
  const readOnly = isReadOnly(cmd);
  const home = ctx.home ?? process.env.USERPROFILE ?? process.env.HOME ?? '~';
  for (const [, p] of cmd.matchAll(ABS_PATH)) {
    const abs = path.resolve(p.replace(/^\/([a-z])\//i, '$1:/').replace(/^~/, home));
    if (within(abs, ctx.projectDir)) continue;
    // Reading is as free as the Read tool: anywhere in the projects root.
    if (readOnly && within(abs, ctx.readRoot)) continue;
    return { kind: 'ask', reason: `Touches a path outside the project folder: ${abs}` };
  }
  return null;
}

/** Why a tool call is refused or must be confirmed, or null when the mode decides. */
export function checkTool(ctx: GuardContext, name: string, input: ToolInput = {}): GuardVerdict {
  if (FREE.has(name) || name.startsWith('mcp__')) return null;
  if (SHELLS.has(name)) return checkCommand(ctx, String(input.command ?? ''));

  const p = input.file_path ?? input.notebook_path ?? input.path;
  const abs = path.resolve(ctx.projectDir, p ? String(p) : '.');
  if (SECRET.test(path.basename(abs)) || (name === 'Grep' && SECRET_GLOB.test(String(input.glob ?? '')))) {
    return { kind: 'deny', reason: 'Secret files (.env, keys, credentials) are off-limits.' };
  }
  const file = READ_TOOLS.has(name) || WRITE_TOOLS.has(name);
  if (file && ctx.cliDirs?.some((d) => within(abs, d))) return null;
  if (READ_TOOLS.has(name)) {
    const ok = within(abs, ctx.readRoot) || within(abs, ctx.projectDir) || (ctx.skills && within(abs, ctx.skills.dir));
    return ok ? null : { kind: 'ask', reason: 'Reads outside your projects folder.' };
  }
  if (WRITE_TOOLS.has(name)) {
    if (ctx.extraWriteDirs?.some((d) => within(abs, d)) && abs.toLowerCase().endsWith('.md')) return null;
    if (ctx.skills && within(abs, ctx.skills.dir)) return checkSkillWrite(ctx, abs, input);
    if (!within(abs, ctx.projectDir)) return { kind: 'ask', reason: 'Changes a file outside this project.' };
    if (path.relative(ctx.projectDir, abs).split(/[\\/]/).some((s) => NO_WRITE_DIRS.has(s))) {
      return { kind: 'ask', reason: 'Changes a generated folder (node_modules, .next or .git).' };
    }
    return null;
  }
  // Unknown built-in tool: let the mode and the modal decide.
  return null;
}
