import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import { BOILERPLATE, DOCS, docInfo, draftOrder } from '@/lib/docs';
import type { DocKey, Project } from '@/lib/types';
import { getSettings } from './registry';

// Project docs on disk, their templates, and the prompts that draft them.
const REPO_TEMPLATES = path.join(process.cwd(), 'templates');
const userTemplates = () => path.join(process.env.STUDIO_DATA_DIR ? path.resolve(process.env.STUDIO_DATA_DIR) : path.join(process.cwd(), 'data'), 'templates');

export type DocFile = { key: DocKey; path: string; exists: boolean; content: string; mtime: number };

export async function readDocs(project: Project): Promise<DocFile[]> {
  return Promise.all(
    DOCS.map(async (d) => {
      const file = path.join(project.dir, d.path);
      try {
        const [content, stat] = await Promise.all([fs.readFile(file, 'utf8'), fs.stat(file)]);
        return { key: d.key, path: d.path, exists: true, content, mtime: stat.mtimeMs };
      } catch {
        return { key: d.key, path: d.path, exists: false, content: '', mtime: 0 };
      }
    }),
  );
}

/** Write one of the project docs. The path comes from the key, never from the request. */
export async function writeDoc(project: Project, key: DocKey, content: string): Promise<void> {
  const file = path.join(project.dir, docInfo(key).path);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content);
}

// ---------- templates ----------

export type TemplateSource = 'custom' | 'boilerplate' | 'default';

const readText = (file: string) => fs.readFile(file, 'utf8').catch(() => null);

/** Your version from Settings, else the boilerplate folder's file, else the app's own default. */
export async function getTemplate(key: DocKey): Promise<{ content: string; source: TemplateSource }> {
  const custom = await readText(path.join(userTemplates(), `${key}.md`));
  if (custom !== null) return { content: custom, source: 'custom' };
  const { projectsRoot, boilerplateDir } = await getSettings();
  const boilerplate = await readText(path.join(boilerplateDir || path.join(projectsRoot, BOILERPLATE), docInfo(key).path));
  if (boilerplate !== null) return { content: boilerplate, source: 'boilerplate' };
  return { content: await fs.readFile(path.join(REPO_TEMPLATES, `${key}.md`), 'utf8'), source: 'default' };
}

export async function saveTemplate(key: DocKey, content: string | null): Promise<void> {
  const file = path.join(userTemplates(), `${key}.md`);
  if (content === null) return void (await fs.rm(file, { force: true }));
  await fs.mkdir(userTemplates(), { recursive: true });
  await fs.writeFile(file, content);
}

// ---------- drafting prompts ----------

export type DraftInput = {
  name: string;
  docs: DocKey[];
  mode: 'quick' | 'detailed';
  brief: string;
  notes: Partial<Record<DocKey, string>>;
  stack?: string;
};

async function templateBlock(keys: DocKey[], name: string): Promise<string> {
  const parts = await Promise.all(
    draftOrder(keys).map(async (k) => {
      const t = (await getTemplate(k)).content.replace(/\{\{(project )?name\}\}/g, () => name);
      return `### ${docInfo(k).path}\nHolds: ${docInfo(k).about}.\n\n\`\`\`\`markdown\n${t}\n\`\`\`\``;
    }),
  );
  return parts.join('\n\n');
}

const RULES = `Rules for the docs:
- Follow each template's headings. Replace every <!-- comment --> and {{placeholder}} with real content, and leave none behind; delete a section only if it truly does not apply, and say why in one line.
- Values inside {{ }} are suggestions: keep, change or drop each one to fit this project. Leave out notes and tasks that are only about using the template itself, such as copying the folder or deleting a file.
- In TODO.md, write concrete tasks that match the phases, and leave every box unticked.
- Facts, not prose. Tables and lists over paragraphs. Each doc states only what it owns and points to the other docs instead of repeating them.
- Where you had to assume something, mark it "Assumption:" so the user can check it in review.
- CLAUDE.md comes last: its context index lists exactly the docs you wrote, with what each contains.
- The templates in this message are complete and final: don't look for others on disk, even if a CLAUDE.md points to some. Read nothing outside this project.
- Write only these files. Do not write code, install packages or run commands.
- When done, reply with a short summary: one line per doc, then a list of your assumptions.`;

/** The first message of a new project's drafting thread. */
export async function draftPrompt(input: DraftInput): Promise<string> {
  const keys = draftOrder(input.docs);
  const stack = input.stack && input.stack !== 'Let Weeblet decide' ? `Stack: ${input.stack}. Use it unless the brief rules it out.` : 'Stack: choose it yourself from the brief, and record the choice and why in architecture.md (or CLAUDE.md if there is no architecture.md).';
  const what =
    input.mode === 'quick'
      ? `The user gave a short brief. Complete the thought: work out the scope, the users, the features and a sensible design from it.\n\nBrief:\n${input.brief}`
      : `The user gave notes for each doc. Expand them into full docs; keep their decisions.\n\n${input.brief ? `Overall brief:\n${input.brief}\n\n` : ''}${keys
          .filter((k) => input.notes[k]?.trim())
          .map((k) => `Notes for ${docInfo(k).path}:\n${input.notes[k]!.trim()}`)
          .join('\n\n')}`;
  return `Draft the project docs for a new project, "${input.name}". This folder is empty apart from git.

${what}

${stack}

Write these files, in this order, each from its template:

${await templateBlock(keys, input.name)}

${RULES}`;
}

/** For an imported folder: read the code, then draft the missing docs. */
export async function importPrompt(project: Project, missing: DocKey[], brief: string): Promise<string> {
  return `This is an existing project, "${project.name}". Draft the project docs it is missing, from what the code shows.
First map the project: read the package manifest, config files, the folder layout and the main entry points. Read only what you need.
${brief ? `\nThe user adds:\n${brief}\n` : ''}
Write these files, each from its template:

${await templateBlock(missing, project.name)}

${RULES.replace('- CLAUDE.md comes last: its context index lists exactly the docs you wrote, with what each contains.', '- If you write CLAUDE.md, write it last; its context index lists every doc the project has. If CLAUDE.md already exists, add the new docs to its context index.')}`;
}

export const APPROVE_MESSAGE = `The docs are approved. Start building.
Follow docs/implementation.md phase by phase if it exists, otherwise work in small, verified steps from docs/requirements.md. If there is no TODO.md, create one first from the plan, with "- [ ]" tasks grouped by phase, and tick each task as it finishes.
Keep the docs current as decisions change. Start with the first phase now.`;
