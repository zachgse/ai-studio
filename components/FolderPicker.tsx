'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client/api';

type Listing = { path: string; parent: string | null; folders: string[] };

/** Browse the folders on this computer. The folder that is open is the one "Use this folder" picks. */
export default function FolderPicker({ start, onPick, onCancel }: { start: string; onPick: (path: string) => void; onCancel: () => void }) {
  const [list, setList] = useState<Listing | null>(null);
  const [err, setErr] = useState('');
  const latest = useRef(0);

  /** `fallback`: show the drives if the folder can't be opened. */
  const open = useCallback(async (path: string, fallback = false) => {
    const id = ++latest.current;
    let r = await api<Listing>('/api/folders', { body: { path } });
    if (!r.ok && fallback && id === latest.current) r = await api<Listing>('/api/folders', { body: { path: '' } });
    if (id !== latest.current) return; // a newer click won, or the browser closed
    setErr(r.ok ? '' : (r.error ?? 'Could not open that folder'));
    if (r.ok) setList({ path: r.path, parent: r.parent, folders: r.folders });
  }, []);

  // Start where the field points; if that can't be opened, start from the drives.
  const first = useRef(start);
  useEffect(() => {
    void open(first.current, true);
    return () => void latest.current++;
  }, [open]);

  const child = (name: string) => (list?.path ? `${list.path.replace(/[\\/]$/, '')}${list.path.includes('/') ? '/' : '\\'}${name}` : name);

  return (
    <div className="picker" role="group" aria-label="Choose a folder">
      <div className="inline">
        <button type="button" className="btn sm" disabled={!list || list.parent === null} onClick={() => list?.parent != null && void open(list.parent)}>
          ↑ Up
        </button>
        <code aria-live="polite">{list ? list.path || 'This computer' : 'Loading…'}</code>
      </div>
      {list && (
        <ul>
          {list.folders.map((f) => (
            <li key={f}>
              <button type="button" onClick={() => void open(child(f))}>
                {f}
              </button>
            </li>
          ))}
          {!list.folders.length && <li className="none">No folders in here.</li>}
        </ul>
      )}
      {err && (
        <p className="err" role="alert">
          {err}
        </p>
      )}
      <div className="actions">
        <button type="button" className="btn sm primary" disabled={!list?.path} onClick={() => list && onPick(list.path)}>
          Use this folder
        </button>
        <button type="button" className="btn sm" onClick={onCancel}>
          Close
        </button>
      </div>
    </div>
  );
}
