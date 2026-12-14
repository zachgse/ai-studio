'use client';

// Weeblet: Claude Studio's own, original anime swordsman (see docs/design-system.md).
// One inline SVG; the pose is a data attribute and CSS does the animation.
import { useEffect, useState } from 'react';
import { POSE_LABEL, type Pose, type PoseInfo } from '@/lib/weeblet';

const INK = '#1b1d3a';
const HAIR = '#262a66';
const COAT = '#2b2f78';
const SUN = '#ffd23f';
const PINK = '#ff4f9a';
const SKIN = '#ffe4d1';

/** Head and hair: shared by the full figure and the mini avatar. */
function Head() {
  return (
    <g className="wb-head">
      <path d="M28 60 Q24 20 58 19 Q92 20 88 60 L86 76 Q72 66 58 68 Q44 66 30 76Z" fill={HAIR} stroke={INK} strokeWidth="2" />
      <ellipse cx="58" cy="53" rx="26" ry="25" fill={SKIN} stroke={INK} strokeWidth="2" />
      <ellipse cx="42" cy="64" rx="4.5" ry="2.4" fill={PINK} opacity=".35" />
      <ellipse cx="74" cy="64" rx="4.5" ry="2.4" fill={PINK} opacity=".35" />
      <g className="wb-eyes">
        {[47, 69].map((x) => (
          <g key={x}>
            <ellipse cx={x} cy="56" rx="5" ry="7" fill={INK} />
            <ellipse className="wb-iris" cx={x} cy="57" rx="3.6" ry="5" fill="#6a4cff" />
            <circle className="wb-iris" cx={x - 1.6} cy="53.4" r="1.7" fill="#fff" />
          </g>
        ))}
      </g>
      <path d="M41 46 L52 47.5 M64 47.5 L75 46" stroke={INK} strokeWidth="2" strokeLinecap="round" />
      <path className="wb-smile" d="M53 67 Q58 71 63 67" stroke={INK} strokeWidth="2" fill="none" strokeLinecap="round" />
      <path className="wb-frown" d="M53 69 Q58 65.5 63 69" stroke={INK} strokeWidth="2" fill="none" strokeLinecap="round" />
      {/* messy fringe with one pink streak and a star clip */}
      <path d="M31 54 Q29 23 58 21 Q87 23 86 54 L80 41 L75 51 L69 36 L61 49 L55 34 L47 49 L41 38 L36 52Z" fill={HAIR} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <path d="M55 25 Q60 33 57 46" stroke={PINK} strokeWidth="3.4" fill="none" strokeLinecap="round" />
      <path d="M77 28 l2 4.2 4.6.6-3.4 3.2.9 4.6-4.1-2.3-4.1 2.3.9-4.6-3.4-3.2 4.6-.6z" fill={SUN} stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
    </g>
  );
}

/** The curved single-edged blade. Its origin is the gripping hand; the guard sits 6 above. */
function Blade() {
  return (
    <g className="wb-blade">
      <g transform="translate(0 -6)">
        <path d="M-2.5 0 Q-1.5 -26 6 -44 Q5 -24 2.5 0Z" fill="#eef1ff" stroke={INK} strokeWidth="1.2" />
        <path className="wb-glow" d="M-1.8 -3 Q-1 -26 5.4 -41" stroke={PINK} strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <path className="wb-sheath" d="M-4.2 1 Q-3.2 -27 5.5 -47 Q10 -26 4.2 1Z" fill={INK} stroke={SUN} strokeWidth="1.3" />
        <ellipse cx="0" cy="0" rx="6.5" ry="2.3" fill={SUN} stroke={INK} strokeWidth="1.2" />
        <rect x="-1.9" y="1" width="3.8" height="11" rx="1.5" fill={COAT} stroke={INK} strokeWidth="1.2" />
        <circle cx="0" cy="13" r="2" fill={SUN} stroke={INK} strokeWidth="1" />
        <circle cx="0" cy="6" r="4.6" fill={SKIN} stroke={INK} strokeWidth="1.2" />
      </g>
    </g>
  );
}

function Figure() {
  return (
    <svg viewBox="0 0 150 140" className="wb-svg" aria-hidden="true">
      <ellipse cx="60" cy="132" rx="36" ry="5" fill={INK} opacity=".15" />
      <g className="wb-body">
        {/* long coat with sun trim */}
        <path d="M31 84 Q28 110 21 130 L95 130 Q88 110 85 84 Q72 78 58 78 Q44 78 31 84Z" fill={COAT} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
        <path d="M52 84 L58 116 L64 84Z" fill={INK} />
        <path d="M52 84 L55 129 M64 84 L61 129 M22 129 L94 129" stroke={SUN} strokeWidth="3" strokeLinecap="round" />
        <rect x="31" y="103" width="54" height="5" rx="2" fill={INK} />
        <path d="M33 88 Q22 100 25 114" stroke={COAT} strokeWidth="11" fill="none" strokeLinecap="round" />
        <path d="M33 88 Q22 100 25 114" stroke={INK} strokeWidth="1.5" fill="none" strokeLinecap="round" opacity=".5" />
        <circle cx="25" cy="116" r="4.6" fill={SKIN} stroke={INK} strokeWidth="1.2" />
        <Head />
        {/* short pink scarf */}
        <path d="M37 78 Q58 87 79 78 L80 86 Q58 95 36 86Z" fill={PINK} stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M68 86 L80 101 L71 99 L66 90Z" fill={PINK} stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
        <g className="wb-arm">
          <path d="M84 88 L90 109" stroke={COAT} strokeWidth="11" strokeLinecap="round" />
        </g>
        <Blade />
      </g>
      <path className="wb-swoosh" d="M114 46 Q150 84 116 128" stroke={PINK} strokeWidth="5" fill="none" strokeLinecap="round" />
      <g className="wb-sparks" stroke={SUN} strokeWidth="2.4" strokeLinecap="round">
        <path d="M96 131 L90 124 M103 129 L103 120 M110 131 L116 124" />
      </g>
      <g className="wb-sparkle" fill={SUN} stroke={INK} strokeWidth="1">
        <path d="M122 58 l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" />
        <path d="M18 34 l1.8 4.2 4.2 1.8-4.2 1.8-1.8 4.2-1.8-4.2-4.2-1.8 4.2-1.8z" />
      </g>
    </svg>
  );
}

/** Keeps "done" / "error" up for a few seconds after a run ends. */
export function useRecent(result: { ok: boolean; at: number } | undefined, ms = 4000): { ok: boolean } | undefined {
  const [, tick] = useState(0);
  const left = result ? result.at + ms - Date.now() : 0;
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => tick((n) => n + 1), left + 20);
    return () => clearTimeout(t);
  }, [left]);
  return result && left > 0 ? { ok: result.ok } : undefined;
}

/** The stage above the chat: the figure, a speech bubble, and the state as text. */
export function WeebletStage({ info }: { info: PoseInfo }) {
  return (
    <div className="wb stage" data-pose={info.pose} role="status" aria-label={`Weeblet: ${POSE_LABEL[info.pose]}`}>
      <Figure />
      {info.bubble && <div className={`wb-bubble ${info.pose}`}>{info.bubble}</div>}
      <span className="wb-label">{POSE_LABEL[info.pose]}</span>
    </div>
  );
}

/** Head-only avatar with a ring coloured by the pose. */
export function WeebletMini({ pose, size = 32 }: { pose: Pose; size?: number }) {
  return (
    <span className="wb mini" data-pose={pose} title={`Weeblet: ${POSE_LABEL[pose]}`} style={{ width: size, height: size }}>
      <svg viewBox="27 16 62 62" aria-hidden="true">
        <Head />
      </svg>
    </span>
  );
}
