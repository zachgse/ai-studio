'use client';

import { useEffect, useState } from 'react';
import type { UsageInfo, UsageWindow } from '@/lib/types';
import { api } from '@/lib/client/api';

function resetText(iso: string | null): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (isNaN(t)) return '';
  const ms = t - Date.now();
  if (ms <= 0) return 'resetting now';
  const min = Math.ceil(ms / 60000);
  if (min < 60) return `resets in ${min}m`;
  if (ms < 86400000) return `resets in ${Math.floor(min / 60)}h ${min % 60}m`;
  const d = new Date(t);
  return `resets ${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

function Meter({ label, w }: { label: string; w?: UsageWindow }) {
  const pct = w ? Math.round(w.pct) : 0;
  const lvl = pct >= 90 ? ' hot' : pct >= 70 ? ' warn' : '';
  return (
    <div className={`meter${lvl}`} title={w ? `${label}: ${pct}% used, ${resetText(w.resetsAt)}` : `${label}: unknown`}>
      <span className="ml">{label}</span>
      <span className="mbar" role="meter" aria-label={`${label} usage`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <i style={{ width: `${w ? Math.max(2, Math.min(100, w.pct)) : 0}%` }} />
      </span>
      <b>{w ? `${pct}%` : '–'}</b>
      <small>{w ? resetText(w.resetsAt) : ''}</small>
    </div>
  );
}

/** Plan meters in the header. Re-read every 2 minutes and shortly after each finished run. */
export default function Usage({ tick }: { tick: number }) {
  const [usage, setUsage] = useState<UsageInfo | null>(null);

  useEffect(() => {
    const load = (refresh: boolean) => void api<{ usage: UsageInfo }>(`/api/usage${refresh ? '?refresh=1' : ''}`).then((r) => r.ok && setUsage(r.usage));
    const t = setTimeout(() => load(tick > 0), tick > 0 ? 1500 : 0);
    const iv = setInterval(() => load(false), 120_000);
    return () => {
      clearTimeout(t);
      clearInterval(iv);
    };
  }, [tick]);

  if (!usage) return <div className="usage hint">Reading plan limits…</div>;
  if (!usage.available) return <div className="usage hint" title={usage.error ?? 'This login has no plan limits to show (API key?)'}>Plan limits unavailable</div>;
  return (
    <div className="usage" aria-label="Plan usage">
      <Meter label="5-hour" w={usage.fiveHour} />
      <Meter label="Weekly" w={usage.sevenDay} />
    </div>
  );
}
