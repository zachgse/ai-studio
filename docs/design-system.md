# Design system

Neo-brutalist anime style, carried over from ai-agency: thick ink borders, hard offset shadows, bright sky and pink accents, rounded display type. It is denser than ai-agency because this is a working tool, but keeps its personality.

## Tokens (`app/globals.css`)
```css
:root{color-scheme:light dark;
--sky:light-dark(#4fc3ff,#131a48);  --sky2:light-dark(#a9e6ff,#2a2f78);
--bg:light-dark(#eaf8ff,#0d1236);   --card:light-dark(#ffffff,#1a2058);
--ink:light-dark(#1b1d3a,#f3f4ff);  --soft:light-dark(#5a5f86,#b9bde8);
--line:light-dark(#1b1d3a,#05071e);
--pink:#ff4f9a; --sun:#ffd34d; --ok:#3dcf8e; --danger:#ff6b6b;
--bw:3px; --r:14px; --shadow:4px 4px 0 var(--line); --shadow-s:3px 3px 0 var(--line);
--disp:var(--fd),"M PLUS Rounded 1c",sans-serif;
--mono:ui-monospace,"Cascadia Code",Consolas,monospace;
--s1:4px; --s2:8px; --s3:12px; --s4:16px; --s5:24px;
}
```
- Light/dark follows the system through `light-dark()`. A toggle in Settings sets `color-scheme` on `<html>`.
- Focus: `outline:3px solid var(--pink); outline-offset:2px`.
- Motion: everything respects `prefers-reduced-motion` (Weeblet holds still and shows the state as a label).

## Type
| Use | Font | Size |
|---|---|---|
| Logo, panel titles | Dela Gothic One (`--fd`) | 18–40px, stroke + offset shadow on the logo |
| Body, UI | M PLUS Rounded 1c (`--fb`) | 14–16px / 1.5 |
| Code, diffs, tool input | `--mono` | 13px |

## Layout
```
┌ header: logo · Weeblet mini · usage meters · thread cost · settings ┐
├ sidebar 260px ┬ chat (flex) ──────────────┬ side pane 420px ────────┤
│ projects      │ messages                  │ tabs: Docs | Changes    │
│  └ threads    │ Weeblet stage (top, 120px)│                         │
│ + New project │ composer + mode/model     │                         │
└───────────────┴───────────────────────────┴─────────────────────────┘
```
- Below 1180px the side pane becomes a drawer. Below 760px everything stacks into one column.
- Panels: `.panel` = card background, `--bw` border, `--r` radius, `--shadow`. Panel header `.ph` = sun background.

## Components
| Component | Notes |
|---|---|
| Button | `.btn` card + border + shadow-s. `:active` moves 2px and drops the shadow. Variants: `primary` (pink), `ok` (green), `danger` |
| Chip | pinned skills/docs, presets: pill, 2px border, removable × |
| Message | user = pink tint, right-aligned. Weeblet = card, left-aligned, with a mini avatar |
| ToolRow | one line: icon, tool name, short target. Click to open input/output in mono. Colour by state: running sun, ok green, denied danger |
| Modal | centred card, 4px border, 8px shadow, backdrop `#0d1236aa`. Traps focus. Esc = Deny/Cancel |
| PermissionModal | tool + target in mono, then Allow once / Allow for this session / Deny + note |
| QuestionModal | ported from ai-agency |
| PlanCard | sun header "Plan", markdown body, Approve and build (pink) / Revise |
| Mode switch | 3-segment control: Ask · Auto · Plan |
| Meter | ported from ai-agency `.meter` (green → sun at 70% → pink at 90%) |
| Diff | mono, `+` lines green tint, `-` lines danger tint, file header sticky |
| Docs editor | textarea on the left, preview on the right (stacked in the side pane), unsaved dot on the tab |

## Weeblet (the agent)
An **original** anime swordsman. It is not based on any existing character.
- **Look:** chibi proportions, like ai-agency's SVG characters. Dark indigo hair, messy, with one pink streak, and a small sun-yellow star hairclip. A long deep-indigo coat with sun-yellow trim and a short pink scarf. One curved, single-edged blade with a sun-yellow guard and a pink glow line along the edge, worn on the hip. A second, **ice-blue** blade (ice guard and glow) is held in the left hand and moves with the same poses (slashes alternate with the pink one). A "Weeblet" name tag sits above his head. While working (thinking, reading, editing, running) the whole stage is a progress bar: he walks from left to right (creeping toward about 92%, since a run has no known length), slashing forward with both blades at a horned ghost-slime that spawns in front of him every 3 s (pink X and ice shards, then a burst). On "done" he reaches the right end; when it goes idle he walks back to the start. Waiting and error hold his position. All four working poses share this; they differ in the bubble, eye scan and sparks.
- **SVG:** `components/Weeblet.tsx`, one inline SVG with named groups (`#body #eyes #mouth #blade #glow #fx`), animated with CSS classes. No image files.
- **States** (driven by the thread's events):

| State | Trigger | Animation |
|---|---|---|
| idle | no active run | sheathed blade, slow bob, blinks |
| thinking | streaming text or thinking | hand on the hilt, the blade's glow pulses, "…" bubble |
| reading | Read/Grep/Glob | half-drawn blade used as a lamp, eyes scan left and right |
| editing | Write/Edit | slash arc (pink swoosh) for each edit, file name in a bubble |
| running | Bash | blade planted, sparks at the base, command in a bubble |
| waiting | permission/question modal open | guard stance (blade raised), sun "!" bubble |
| done / error | result ok / error | sheathes with a sparkle / kneels, danger bubble |

- **Mini avatar** (32px head only) in the header and on messages. It mirrors the state with a coloured ring: sun while working, pink when waiting, green when done, danger on error.
- **Build notes:** `components/Weeblet.tsx`, viewBox -14 -2 204 142 (hero, name tag and the monster in front; `.wb-runner` is moved along the stage by `--p`, set from `useProgress`). The pose is `data-pose` on `.wb`; CSS moves the right arm (`.wb-arm`, around the shoulder) and the blade (`.wb-blade`, origin = the gripping hand) and toggles the sheath, glow, swoosh, sparks and sparkles. "done" and "error" show for 4 s after a run, then idle. Reduced motion: no animation, the state label gets a sun pill.
