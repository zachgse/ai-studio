'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { DocKey, Project } from '@/lib/types';
import { docInfo } from '@/lib/docs';
import { api } from '@/lib/client/api';

export type Attachment = { id: string; name: string; mediaType: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'; data: string; url: string };
export type SendExtras = { skills: string[]; images: Attachment[] };

type Skill = { name: string; description: string; scope: 'user' | 'project' };
type Option = { value: string; label: string; detail?: string };
type Ac = { kind: 'skill' | 'file'; start: number; end: number; query: string };

type Props = {
  project: Project;
  running: boolean;
  pinnedDocs: DocKey[];
  onUnpinDoc: (key: DocKey) => void;
  onSend: (text: string, extras: SendExtras) => Promise<void>;
  onProjectChanged: () => void;
  /** The mode, model and effort controls, on the left. */
  children: ReactNode;
  /** Shown right before the Image and Send buttons (Stop). */
  actions?: ReactNode;
};

/** Keep the current list (and so the highlighted row) when new results are the same. */
const sameList = (a: Option[], b: Option[]) => a.length === b.length && a.every((o, i) => o.value === b[i].value);

const TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;
const MAX_IMAGES = 5;
const MAX_BYTES = 5 * 1024 * 1024;

/** The `/word` or `@word` being typed at the caret, if any. */
function tokenAt(value: string, caret: number): Ac | null {
  const m = /(^|\s)([/@])([^\s/@]*(?:[/\\][^\s@]*)*)$/.exec(value.slice(0, caret));
  if (!m) return null;
  const query = m[3];
  if (m[2] === '/' && /[/\\]/.test(query)) return null; // a path, not a skill
  return { kind: m[2] === '/' ? 'skill' : 'file', start: caret - query.length - 1, end: caret, query };
}

function readImage(file: File): Promise<Attachment | string> {
  if (!(TYPES as readonly string[]).includes(file.type)) return Promise.resolve(`${file.name}: only PNG, JPEG, GIF or WebP images`);
  if (file.size > MAX_BYTES) return Promise.resolve(`${file.name}: larger than 5 MB`);
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => {
      const url = String(r.result);
      resolve({ id: `${Date.now()}-${Math.random()}`, name: file.name || 'pasted image', mediaType: file.type as Attachment['mediaType'], data: url.slice(url.indexOf(',') + 1), url });
    };
    r.onerror = () => resolve(`${file.name}: could not be read`);
    r.readAsDataURL(file);
  });
}

export default function Composer({ project, running, pinnedDocs, onUnpinDoc, onSend, onProjectChanged, children, actions }: Props) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [skills, setSkills] = useState<string[]>([]);
  const [images, setImages] = useState<Attachment[]>([]);
  const [note, setNote] = useState('');
  const [ac, setAc] = useState<Ac | null>(null);
  const [options, setOptions] = useState<Option[]>([]);
  const [index, setIndex] = useState(0);
  const [allSkills, setAllSkills] = useState<Skill[] | null>(null);
  const [dragging, setDragging] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const listId = useId();
  /** Last real pointer position: a list opening under a still mouse must not steal the keyboard's choice. */
  const pointer = useRef('');
  useEffect(() => {
    const move = (e: MouseEvent) => {
      pointer.current = `${e.clientX},${e.clientY}`;
    };
    window.addEventListener('mousemove', move);
    return () => window.removeEventListener('mousemove', move);
  }, []);

  // Options for the token at the caret: skills from a cached list, files from the server.
  const show = (next: Option[]) => setOptions((cur) => (sameList(cur, next) ? cur : next));

  useEffect(() => {
    if (!ac) return show([]);
    if (ac.kind === 'skill') {
      if (!allSkills) {
        void api<{ skills: Skill[] }>(`/api/catalog/${project.id}?kind=skills`).then((r) => setAllSkills(r.ok ? r.skills : []));
        return;
      }
      const q = ac.query.toLowerCase();
      const hits = allSkills
        .filter((s) => s.name.toLowerCase().includes(q))
        .sort((a, b) => Number(!a.name.toLowerCase().startsWith(q)) - Number(!b.name.toLowerCase().startsWith(q)));
      show(hits.slice(0, 12).map((s) => ({ value: s.name, label: `/${s.name}`, detail: s.description })));
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      void api<{ files: string[] }>(`/api/catalog/${project.id}?kind=files&q=${encodeURIComponent(ac.query)}`).then((r) => {
        if (live) show(r.ok ? r.files.slice(0, 12).map((f) => ({ value: f, label: `@${f}` })) : []);
      });
    }, 120);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [ac, allSkills, project.id]);

  useEffect(() => setIndex(0), [options]);

  const track = () => {
    const el = box.current;
    if (!el) return;
    const next = tokenAt(el.value, el.selectionStart ?? el.value.length);
    setAc((cur) => (cur && next && cur.kind === next.kind && cur.start === next.start && cur.query === next.query ? cur : next));
  };

  const choose = (o: Option) => {
    if (!ac) return;
    const before = text.slice(0, ac.start);
    const after = text.slice(ac.end);
    let next: string;
    let caret: number;
    if (ac.kind === 'skill') {
      setSkills((s) => (s.includes(o.value) || project.pinnedSkills.includes(o.value) ? s : [...s, o.value]));
      next = before + after.replace(/^\s/, '');
      caret = before.length;
    } else {
      const ins = `@${o.value} `;
      next = before + ins + after.replace(/^\s/, '');
      caret = before.length + ins.length;
    }
    setText(next);
    setAc(null);
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(caret, caret);
    });
  };

  const addFiles = async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) return;
    const room = MAX_IMAGES - images.length;
    const read = await Promise.all(imgs.slice(0, Math.max(0, room)).map(readImage));
    const ok = read.filter((r): r is Attachment => typeof r !== 'string');
    const bad = read.filter((r): r is string => typeof r === 'string');
    if (imgs.length > room) bad.push(`At most ${MAX_IMAGES} images per message`);
    setImages((cur) => [...cur, ...ok]);
    setNote(bad.join('. '));
  };

  const submit = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setText('');
    setAc(null);
    const extras = { skills, images };
    setSkills([]);
    setImages([]);
    setNote('');
    await onSend(t, extras);
    setBusy(false);
  };

  const setPins = async (pinnedSkills: string[]) => {
    await api(`/api/projects/${project.id}`, { method: 'PATCH', body: { pinnedSkills } });
    onProjectChanged();
  };

  const open = !!ac && options.length > 0;
  const active = open ? options[Math.min(index, options.length - 1)] : null;

  return (
    <div
      className={`composer${dragging ? ' drop' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void addFiles([...e.dataTransfer.files]);
      }}
    >
      {(pinnedDocs.length > 0 || skills.length > 0 || project.pinnedSkills.length > 0) && (
        <div className="chips" aria-label="Attached to this message">
          {project.pinnedSkills.map((s) => (
            <span key={`p-${s}`} className="chip skill always" title="Pinned to this project: used for every message">
              /{s}
              <button className="icon" onClick={() => setPins(project.pinnedSkills.filter((x) => x !== s))} aria-label={`Unpin skill ${s} from the project`}>
                ×
              </button>
            </span>
          ))}
          {skills.map((s) => (
            <span key={`m-${s}`} className="chip skill" title="Used for this message">
              /{s}
              <button className="icon pin" onClick={() => void setPins([...project.pinnedSkills, s]).then(() => setSkills((x) => x.filter((y) => y !== s)))} aria-label={`Pin skill ${s} to the project`} title="Use for every message in this project">
                pin
              </button>
              <button className="icon" onClick={() => setSkills((x) => x.filter((y) => y !== s))} aria-label={`Remove skill ${s}`}>
                ×
              </button>
            </span>
          ))}
          {pinnedDocs.map((k) => (
            <span key={k} className="chip">
              {docInfo(k).path}
              <button className="icon" onClick={() => onUnpinDoc(k)} aria-label={`Unpin ${docInfo(k).path}`}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      {images.length > 0 && (
        <div className="thumbs" aria-label="Attached images">
          {images.map((i) => (
            <span key={i.id} className="thumb">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={i.url} alt={i.name} />
              <button className="icon" onClick={() => setImages((x) => x.filter((y) => y.id !== i.id))} aria-label={`Remove ${i.name}`}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="acwrap">
        {open && (
          <ul className="ac" id={listId} role="listbox" aria-label={ac?.kind === 'skill' ? 'Skills' : 'Files'}>
            {options.map((o, i) => (
              <li
                key={o.value}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={o === active}
                className={o === active ? 'on' : ''}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(o);
                }}
                onMouseMove={(e) => {
                  if (`${e.clientX},${e.clientY}` !== pointer.current) setIndex(i);
                }}
              >
                <b>{o.label}</b>
                {o.detail && <small>{o.detail}</small>}
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={box}
          autoFocus // pick a project or thread, then type
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            requestAnimationFrame(track);
          }}
          onClick={track}
          onKeyUp={(e) => ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) && track()}
          onBlur={() => setAc(null)}
          onPaste={(e) => {
            const files = [...e.clipboardData.files];
            if (files.some((f) => f.type.startsWith('image/'))) {
              e.preventDefault();
              void addFiles(files);
            }
          }}
          onKeyDown={(e) => {
            if (open && active) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                setIndex((i) => (i + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
                return;
              }
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault();
                choose(active);
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                setAc(null);
                return;
              }
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          placeholder={running ? 'Add to the current run…' : 'Message Weeblet (/ for skills, @ for files, paste images; Enter to send)'}
          aria-label="Message"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && active ? `${listId}-${options.indexOf(active)}` : undefined}
          rows={3}
        />
      </div>
      {note && <p className="hint err">{note}</p>}
      <div className="bar">
        {children}
        <span className="grow" />
        {actions}
        <input
          ref={fileInput}
          type="file"
          accept={TYPES.join(',')}
          multiple
          hidden
          onChange={(e) => {
            void addFiles([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
        <button className="btn sm" onClick={() => fileInput.current?.click()} aria-label="Attach images" title="Attach images (or paste / drop them)">
          Image
        </button>
        <button className="btn primary" onClick={submit} disabled={!text.trim() || busy}>
          Send
        </button>
      </div>
    </div>
  );
}
