/**
 * The single token-definition block for every web surface: the Ledger look
 * (owner ruling 2026-11-17, `docs/design/ledger-spec.md` §1, §3 and §4).
 *
 * The spec's names are the tokens: grounds (`--paper`, `--side`, `--sheet`,
 * `--sunk`, `--hover`), inks (`--ink`, `--ink-2`, `--muted`, `--faint`), rules
 * (`--rule`, `--rule-2`), one deep teal accent and three status families, each
 * with a soft ground. Accent means "you can act / in motion"; success means
 * "done"; they never share a meaning, so the in-progress status rides the
 * accent family and the other three stay outside its hue.
 *
 * This file is the only place in `apps/web/src` where a colour literal may
 * appear: every other site reads a `var(--…)`, and
 * `test/unit/web-surface-hex-literal-ratchet.test.ts` observes that from
 * source. The `token-definition-block` sentinels below are read by the ratchet
 * and by the architecture suite's contrast check. Keep every literal between
 * them.
 *
 * Dark is designed, never inverted (ADR-0035 §10): it redefines the spec's
 * tokens under `prefers-color-scheme: dark` guarded by
 * `:root:not([data-theme="light"])`, and again under `:root[data-theme="dark"]`.
 * Density: `:root` holds comfortable, the default since VISUAL V1 (owner
 * decision 2026-12-06, `docs/design-notes/VISUAL-DESIGN.md` §3.2);
 * `:root[data-density="compact"]` overrides only the density tokens. A list
 * still chooses its own density through its presentation. `--row-y` stays
 * vertical padding; `--row-h` is the table row height.
 *
 * VISUAL V1 values (§3.2-3.5): a cool neutral ground, a 3:1 control edge
 * (`--field-border`), one card and one pop shadow, three radii, a type and a
 * spacing scale, and `--danger` for the one destructive button inside a
 * confirmation. The neutral tone reads `--ink-2` on `--hover`.
 *
 * The status role names (`--status-*-ink` / `--status-*-ground`) resolve to
 * the spec's tokens, so dark mode moves them by moving the spec tokens.
 *
 * Prose names tokens, never literals — a hex in this comment would sit outside
 * the block below and fail the ratchet.
 */
export const DESIGN_TOKENS = `
/* token-definition-block:start */
:root{
color-scheme:light dark;

--paper:#F6F7F9;--side:#FBFBFC;--sheet:#FFFFFF;--sunk:#F1F3F6;--hover:#EEF0F3;
--ink:#14171C;--ink-2:#3B414A;--muted:#5E6672;--faint:#9AA1AC;
--muted-on-tint:var(--ink-2);
--rule:#E6E8EC;--rule-2:#D5D9DF;--field-border:#8A929E;
--accent:#0E6B75;--accent-hover:#0A5961;--on-accent:#FFFFFF;
--accent-soft:#E2F0F1;--accent-text:#0B5F69;
--danger:#B0241A;--on-danger:#FFFFFF;
--success:#1E6B34;--success-soft:#E5F3E8;
--attention:#8A4B00;--attention-soft:#FCEFD6;
--blocked:#B0241A;--blocked-soft:#FDEBE9;
--scrim:rgba(20,23,28,.38);
--shadow-card:0 1px 2px rgba(16,24,40,.05);
--shadow-pop:0 4px 12px rgba(16,24,40,.08),0 1px 3px rgba(16,24,40,.06);
--shadow-dlg:0 20px 50px rgba(20,23,28,.22),0 2px 8px rgba(20,23,28,.08);
--shadow-bar:0 -6px 18px rgba(20,23,28,.06);

/* Parts of one chart, in this order only: validated for colour-blind readers
   side by side, in light and in dark. Never a status. */
--series-1:#257DE0;--series-2:#F47230;--series-3:#00B894;--series-4:#F2A600;--series-5:#EE7FAC;--series-rest:#9AA1AC;

--status-success-ink:var(--success);--status-success-ground:var(--success-soft);
--status-attention-ink:var(--attention);--status-attention-ground:var(--attention-soft);
--status-blocked-ink:var(--blocked);--status-blocked-ground:var(--blocked-soft);
--status-inprogress-ink:var(--accent-text);--status-inprogress-ground:var(--accent-soft);
--status-neutral-ink:var(--ink-2);--status-neutral-ground:var(--hover);
--skeleton-base:var(--sunk);--skeleton-sheen:var(--sheet);
--focus-ring-surface:var(--accent);--focus-ring-rail:var(--accent);

--f-ui:"Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
--f-doc:"IBM Plex Serif",Georgia,"Times New Roman",serif;
--f-mono:"IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;

--t-caption:12px;--t-small:13px;--t-body:14px;--t-section:15px;--t-title:20px;--t-record:24px;--t-metric:28px;
--s-1:4px;--s-2:8px;--s-3:12px;--s-4:16px;--s-5:20px;--s-6:24px;--s-8:32px;--s-10:40px;
--r-xs:6px;--r-sm:10px;--r-md:12px;--r-lg:16px;

--row-y:12px;--row-h:44px;--ctl-h:36px;--nav-h:32px;--gap:20px;--pad-x:20px;--sheet-y:34px;--sheet-x:40px;
--side-w:212px;--rail-w:300px;--page-max:1240px;--gutter:28px;

--motion-duration:120ms;--motion-easing:ease;
--shimmer-duration:2000ms;
}
:root[data-density="compact"]{
--row-y:8px;--row-h:36px;--ctl-h:32px;--nav-h:30px;--gap:16px;--pad-x:16px;--sheet-y:26px;--sheet-x:30px;
}

@media (prefers-color-scheme:dark){
:root:not([data-theme="light"]){
--paper:#111316;--side:#141619;--sheet:#17191D;--sunk:#1D2024;--hover:#24272C;
--ink:#ECEEF1;--ink-2:#C5CAD1;--muted:#9AA2AD;--faint:#626973;
--muted-on-tint:var(--muted);
--rule:#272A30;--rule-2:#353941;--field-border:#6B727D;
--accent:#4FB3BE;--accent-hover:#6CC3CC;--on-accent:#06191C;
--accent-soft:#11323A;--accent-text:#7FD0D8;
--success:#8AD39A;--success-soft:#16301E;
--attention:#E9B866;--attention-soft:#33270F;
--blocked:#F4978A;--blocked-soft:#3B1C18;
--series-1:#338CED;--series-2:#E76624;--series-3:#00A888;--series-4:#D28E05;--series-5:#E24D8B;--series-rest:#626973;
--scrim:rgba(0,0,0,.6);
--shadow-card:0 1px 2px rgba(0,0,0,.4);
--shadow-pop:0 6px 18px rgba(0,0,0,.5),0 1px 3px rgba(0,0,0,.4);
--shadow-dlg:0 20px 50px rgba(0,0,0,.55),0 2px 8px rgba(0,0,0,.4);
--shadow-bar:0 -6px 18px rgba(0,0,0,.35);
}
}
:root[data-theme="dark"]{
color-scheme:dark;
--paper:#111316;--side:#141619;--sheet:#17191D;--sunk:#1D2024;--hover:#24272C;
--ink:#ECEEF1;--ink-2:#C5CAD1;--muted:#9AA2AD;--faint:#626973;
--muted-on-tint:var(--muted);
--rule:#272A30;--rule-2:#353941;--field-border:#6B727D;
--accent:#4FB3BE;--accent-hover:#6CC3CC;--on-accent:#06191C;
--accent-soft:#11323A;--accent-text:#7FD0D8;
--success:#8AD39A;--success-soft:#16301E;
--attention:#E9B866;--attention-soft:#33270F;
--blocked:#F4978A;--blocked-soft:#3B1C18;
--series-1:#338CED;--series-2:#E76624;--series-3:#00A888;--series-4:#D28E05;--series-5:#E24D8B;--series-rest:#626973;
--scrim:rgba(0,0,0,.6);
--shadow-card:0 1px 2px rgba(0,0,0,.4);
--shadow-pop:0 6px 18px rgba(0,0,0,.5),0 1px 3px rgba(0,0,0,.4);
--shadow-dlg:0 20px 50px rgba(0,0,0,.55),0 2px 8px rgba(0,0,0,.4);
--shadow-bar:0 -6px 18px rgba(0,0,0,.35);
}
:root[data-theme="light"]{color-scheme:light}
/* SCREENS-UPGRADE-1: the accents a company may choose beside the standard teal, and its
   corners. declare-company-look-customize.test.ts measures every pair of colours here. */
:root[data-accent="blue"]{--accent:#1F5FBF;--accent-hover:#194E9E;--on-accent:#FFFFFF;--accent-soft:#E4EDFA;--accent-text:#1A54AB;}
@media (prefers-color-scheme:dark){:root[data-accent="blue"]:not([data-theme="light"]){--accent:#6FA8F0;--accent-hover:#8BBAF5;--on-accent:#07162B;--accent-soft:#15294A;--accent-text:#9CC5F8;}}
:root[data-accent="blue"][data-theme="dark"]{--accent:#6FA8F0;--accent-hover:#8BBAF5;--on-accent:#07162B;--accent-soft:#15294A;--accent-text:#9CC5F8;}
:root[data-accent="indigo"]{--accent:#4B4BC4;--accent-hover:#3D3DA6;--on-accent:#FFFFFF;--accent-soft:#EAEAFB;--accent-text:#4242B0;}
@media (prefers-color-scheme:dark){:root[data-accent="indigo"]:not([data-theme="light"]){--accent:#9A9AF2;--accent-hover:#B0B0F6;--on-accent:#0E0E2C;--accent-soft:#24244F;--accent-text:#B9B9F8;}}
:root[data-accent="indigo"][data-theme="dark"]{--accent:#9A9AF2;--accent-hover:#B0B0F6;--on-accent:#0E0E2C;--accent-soft:#24244F;--accent-text:#B9B9F8;}
:root[data-accent="green"]{--accent:#2A6B3F;--accent-hover:#215633;--on-accent:#FFFFFF;--accent-soft:#E4F2E8;--accent-text:#245C36;}
@media (prefers-color-scheme:dark){:root[data-accent="green"]:not([data-theme="light"]){--accent:#72C08A;--accent-hover:#8BCEA0;--on-accent:#06190D;--accent-soft:#173322;--accent-text:#9AD8AE;}}
:root[data-accent="green"][data-theme="dark"]{--accent:#72C08A;--accent-hover:#8BCEA0;--on-accent:#06190D;--accent-soft:#173322;--accent-text:#9AD8AE;}
:root[data-accent="plum"]{--accent:#86357F;--accent-hover:#6E2A68;--on-accent:#FFFFFF;--accent-soft:#F7E8F5;--accent-text:#742D6E;}
@media (prefers-color-scheme:dark){:root[data-accent="plum"]:not([data-theme="light"]){--accent:#D68FCF;--accent-hover:#E0A6DA;--on-accent:#220B20;--accent-soft:#3B1A38;--accent-text:#E6B5E1;}}
:root[data-accent="plum"][data-theme="dark"]{--accent:#D68FCF;--accent-hover:#E0A6DA;--on-accent:#220B20;--accent-soft:#3B1A38;--accent-text:#E6B5E1;}
:root[data-accent="rust"]{--accent:#A3431C;--accent-hover:#873716;--on-accent:#FFFFFF;--accent-soft:#FBEAE3;--accent-text:#8E3A18;}
@media (prefers-color-scheme:dark){:root[data-accent="rust"]:not([data-theme="light"]){--accent:#EC9A77;--accent-hover:#F2B094;--on-accent:#260F05;--accent-soft:#43200F;--accent-text:#F5BCA4;}}
:root[data-accent="rust"][data-theme="dark"]{--accent:#EC9A77;--accent-hover:#F2B094;--on-accent:#260F05;--accent-soft:#43200F;--accent-text:#F5BCA4;}
:root[data-accent="slate"]{--accent:#3F4C5E;--accent-hover:#333E4D;--on-accent:#FFFFFF;--accent-soft:#E9ECF1;--accent-text:#37424F;}
@media (prefers-color-scheme:dark){:root[data-accent="slate"]:not([data-theme="light"]){--accent:#A7B4C6;--accent-hover:#BAC5D4;--on-accent:#0F141B;--accent-soft:#262D37;--accent-text:#C6D0DD;}}
:root[data-accent="slate"][data-theme="dark"]{--accent:#A7B4C6;--accent-hover:#BAC5D4;--on-accent:#0F141B;--accent-soft:#262D37;--accent-text:#C6D0DD;}
/* What lies behind every page, where a company chose it. Cards stay --sheet, and
   declare-company-look-customize.test.ts measures the words that stand on it. */
:root[data-ground="white"]{--paper:#FFFFFF;--side:#FFFFFF;}
@media (prefers-color-scheme:dark){:root[data-ground="white"]:not([data-theme="light"]){--paper:#0E1012;--side:#121417;}}
:root[data-ground="white"][data-theme="dark"]{--paper:#0E1012;--side:#121417;}
:root[data-ground="warm"]{--paper:#F8F4EC;--side:#FCFAF5;}
@media (prefers-color-scheme:dark){:root[data-ground="warm"]:not([data-theme="light"]){--paper:#151310;--side:#191714;}}
:root[data-ground="warm"][data-theme="dark"]{--paper:#151310;--side:#191714;}
:root[data-ground="sky"]{--paper:#EFF5FB;--side:#F8FBFE;}
@media (prefers-color-scheme:dark){:root[data-ground="sky"]:not([data-theme="light"]){--paper:#0F1419;--side:#13181E;}}
:root[data-ground="sky"][data-theme="dark"]{--paper:#0F1419;--side:#13181E;}
:root[data-ground="sage"]{--paper:#F0F6F0;--side:#F9FCF9;}
@media (prefers-color-scheme:dark){:root[data-ground="sage"]:not([data-theme="light"]){--paper:#101511;--side:#141915;}}
:root[data-ground="sage"][data-theme="dark"]{--paper:#101511;--side:#141915;}
:root[data-ground="rose"]{--paper:#FBF2F3;--side:#FEF9F9;}
@media (prefers-color-scheme:dark){:root[data-ground="rose"]:not([data-theme="light"]){--paper:#161213;--side:#1A1617;}}
:root[data-ground="rose"][data-theme="dark"]{--paper:#161213;--side:#1A1617;}
:root[data-corners="square"]{--r-xs:1px;--r-sm:2px;--r-md:3px;--r-lg:4px}
:root[data-corners="round"]{--r-xs:8px;--r-sm:14px;--r-md:18px;--r-lg:24px}
/* token-definition-block:end */
`;

/**
 * The sentinel pair the ratchet uses to locate the token-definition block, kept
 * here so the gate reads the same two strings this file emits rather than a
 * hand-copied pair that can drift.
 */
export const TOKEN_DEFINITION_BLOCK = Object.freeze({
  end: '/* token-definition-block:end */',
  sourceFile: 'apps/web/src/design-tokens.ts',
  start: '/* token-definition-block:start */',
} as const);
