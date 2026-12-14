import { describe, expect, it } from 'vitest';
import { parseFrontMatter, rankFiles } from '@/lib/server/catalog';

describe('parseFrontMatter', () => {
  it('reads name and description', () => {
    expect(parseFrontMatter('---\r\nname: testing\r\ndescription: "Run the tests."\r\n---\r\n# Body')).toEqual({ name: 'testing', description: 'Run the tests.' });
    expect(parseFrontMatter('# no front matter')).toEqual({});
  });
});

describe('rankFiles', () => {
  const files = ['src/components/Chat.tsx', 'docs/chat-notes.md', 'lib/chat.ts', 'README.md', 'src/app/page.tsx'];
  it('ranks file-name matches, then the start of a name, then shorter paths', () => {
    expect(rankFiles(files, 'chat')).toEqual(['lib/chat.ts', 'docs/chat-notes.md', 'src/components/Chat.tsx']);
  });
  it('matches folders too, after names', () => {
    expect(rankFiles(files, 'src/')).toEqual(['src/app/page.tsx', 'src/components/Chat.tsx']);
  });
  it('lists short paths first with no query', () => {
    expect(rankFiles(files, '', 2)).toEqual(['README.md', 'lib/chat.ts']);
  });
});
