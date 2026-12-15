// The project docs: keys, paths and what each holds. Client-safe.
import type { DocKey } from './types';

export type DocInfo = { key: DocKey; path: string; title: string; about: string; required: boolean };

export const DOCS: DocInfo[] = [
  { key: 'claude', path: 'CLAUDE.md', title: 'CLAUDE.md', about: 'Project overview, context index, agent guidelines, safety and quality, guardrails', required: true },
  { key: 'requirements', path: 'docs/requirements.md', title: 'Requirements', about: 'Scope: goals, users, what is in and out, acceptance', required: true },
  { key: 'architecture', path: 'docs/architecture.md', title: 'Architecture', about: 'File structure, tech stack, data flow, integrations, decisions, constraints, known risks', required: false },
  { key: 'database', path: 'docs/database.md', title: 'Database', about: 'Database type, schemas, design, migrations', required: false },
  { key: 'design-system', path: 'docs/design-system.md', title: 'Design system', about: 'Everything about the UI: tokens, type, layout, components', required: false },
  { key: 'implementation', path: 'docs/implementation.md', title: 'Implementation', about: 'The build flow: phases, steps, how each is verified', required: false },
  { key: 'todo', path: 'TODO.md', title: 'TODO', about: 'Phase-by-phase task list with checkboxes, matching the build flow', required: false },
];

export const DOC_KEYS = DOCS.map((d) => d.key);
export const docInfo = (key: DocKey) => DOCS.find((d) => d.key === key)!;

export const STACK_PRESETS = ['Let Weeblet decide', 'Next.js + Supabase', 'Next.js + Firebase', 'Next.js, no database'] as const;

/** The boilerplate folder looked for in the projects root when settings name none. */
export const BOILERPLATE = '00-CLAUDE-BOILERPLATE';

/** Docs in their natural order, CLAUDE.md last when drafting (it indexes the others). */
export function draftOrder(keys: DocKey[]): DocKey[] {
  return DOC_KEYS.filter((k) => k !== 'claude' && keys.includes(k)).concat(keys.includes('claude') ? ['claude'] : []);
}
