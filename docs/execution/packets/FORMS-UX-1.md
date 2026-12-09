# FORMS-UX-1 — the generic record form and record page share a sticky header with Save and Cancel, in the approved new look

Status: ROUND 3 DONE
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47701494009
Tier: ordinary (no Critical path; presentation only, the write contract is untouched)
Base: round 1 `33dc15ded` (run 47630119068) + `origin/main` + `origin/packet/VISUAL-DESIGN` · Code tip: `9ffb6dca9`
Design: `docs/design-notes/FORMS-UX.md` (slices 1, 2, 4, 5 + owner addendum 2026-12-06), `docs/design-notes/VISUAL-DESIGN.md` (V12, V1, V1b, V2)

## Claims — round 1 (unchanged, see `33dc15ded`)

1. Each field is `div.form-field#form-field-N`; hint and error lines in `aria-describedby`; required legend only when a mark is drawn. ~~One 40rem column~~ — **changed by the owner (round 3, 2026-12-06): see claim 15.**
2. A refused save draws a focused error summary and inline `Error: …` lines; with script the browser pop-up becomes the same words; typed values kept.
3. One Save, a Cancel and a status line; Saving… and double-submit guard; Ctrl/Cmd+Enter; unsaved edits raise `beforeunload`. Write contract unchanged.

## Claims — round 2 (owner addendum)

4. A generic form (not a document editor) and a generic record page get one page header (`data-page-header`): a region labelled by its `h1`, holding the trail, record type, title (`New <type>` / `Edit <record name>`), state badge and, on a form, an `Unsaved changes` mark.
5. The command bar shares the header's grid row and both stick at the top, so Save and Cancel exist once and stay in view; on a phone the form band is title + Save and no bottom bar repeats it (record commands keep the phone's bottom bar).
6. With script the band condenses to one line once scrolled (IntersectionObserver sentinel; the row keeps its height, so nothing jumps); without script it just sticks at full size.
7. A form laid out in two or more Customize sections lists them in the header (in-view section marked, a refused section flagged); a phone gets a Jump to section menu.
8. A new record starts at its first field; Ctrl/Cmd+S saves; Escape is Cancel and asks first when an edit is unsaved; after a save focus lands on the record heading; `scroll-padding-top` keeps focused fields and the error summary below the band.
9. The trail lives inside the header (drawn once); an edit form's trail is List › Record › Edit.

## Claims — VISUAL V12, V1, V1b, V2

10. V12: `test/unit/web-surface-generic-styling-ratchet.test.ts` scans the stylesheet, tokens and 15 generic renderers for selectors, classes, branches or qualified ids naming any of the 300+ authored entity, surface, module or field names (plus business words); 17 known hits are a baseline that may only shrink; four negative controls.
11. V1: approved light and dark palette, `--field-border` (3:1), `--danger`, card/pop shadows, radii, type and spacing scales, `--row-h`; comfortable is the `:root` default, `[data-density=compact]` the opt-in.
12. V1b: Inter (pinned `@fontsource/inter` 5.3.0) served as same-origin WOFF2 like Plex; CSP `font-src 'self'` unchanged; Plex Sans retired, Plex Serif and Mono kept.
13. V2: 14px body and cells, 12px captions, 15px section and 24px sans record titles, 8px cards with the card shadow, 6px controls, ghost and danger button hooks, 22px badges, 3:1 input edges with hover/focus/error; monospace by identifier kind only (the positional title-column rule is gone).
14. Everything is keyed by surface role, field kind, tone or generic hook; the V12 ratchet holds it, and the screenshots show a Customize-built type and Party getting the same look.

## Claims — round 3 (owner, 2026-12-06: "the fields being vertical is wasting a lot of space")

15. The generic form lays fields out in a grid matching the record page's details grid: 4 columns at the card width, 2 at container ≤1000px, 1 at ≤560px (a phone). Keyed only by control kind (`textarea`, address editor, files block, signature kind, line table) — those and any `form-field--wide` take the full row; everything else takes one cell. Fields align to the top, so an error line never skews a row. Each Customize section stays its own grid. DOM order is unchanged, so tab order is reading order. Header, Save/Cancel and section list unchanged. The V12 ratchet holds (CSS only; no entity or field names).

## Round 3 notes

- Tests: new browser case `FORMS-UX-1 round 3: form fields sit in a responsive grid…` (1280 shows several per row, 390 one per row, long text spans the grid, reading order = DOM order). The round-1 "one column" pin now asserts a grid at 1280 and one column at 390 (the 640px width cap is gone). The round-2 header case uses a 300px-high window at 1280 so the shorter form still scrolls.
- Screenshots: **the cloud lane has no Docker, so `shoot.ts` (Equipment, Party) could not run.** The replaced `after-custom-create`, `-scrolled`, `-edit-error` and the new `after-custom-create-long` (1280 and 390) were taken from the fixture `master` form by the env-gated browser case `FORMS-UX-1 round 3 evidence` (`FORMS_UX_GRID_EVIDENCE_OUT`); `-long` adds a Notes textarea to that form and has no files block (the fixture has none). `after-party-create-*` is NOT replaced and still shows the old single column; rerun `shoot.ts after` where Docker exists.
- Goldens: `section-blocks-s1/golden-renders.json` moved by the surface stylesheet digest only (run 47699346312 caught it; hash recomputed from `SURFACE_STYLESHEET.href`, method checked against the previous tip). Code tip `b94489d51`; full CI run above is green on it.
- Sandbox: DB-backed browser specs (catalog, location, party, customer-defaults, declared-list, table-behavior) cannot run here (no Docker); they are covered by the full CI run.

## Decisions

- Save lives once, in the header band, at every width (owner: "not shown twice"); VISUAL §6's repeated end-of-form row is not built, because two Save buttons also break every page-wide `getByRole('button', {name:'Save'})`.
- Phone record pages keep commands in the bottom bar (VISUAL §5); only the title sticks there.
- State badge: the record's state label toned by its List's status-column role; with none found, the existing badge stays.
- No neutral contrast pair added: the neutral tone resolves through `--ink-2` on `--hover`, so the gate still reads 8 pairs.
- Sidebar and page widths stay for V3; the hex ratchet baseline moved 66 → 71 (all inside the token block).
- Intermediate commits V1/V1b leave the section-blocks goldens one digest behind; the final tip is regenerated and green.

## Tests changed, and why

- `surface-data-binding.spec.ts`: UX-FORM-QUIET (Save in the phone bottom bar) and FORMS-UX-1 (Save after the last field) now assert the approved geometry — Save in the sticky header above the first field, in view after scrolling. New round-2 browser case.
- `look.composed-application.spec.ts`: record commands measured against the header band's top (wide) or below the header (phone), since the trail now sits above the eyebrow.
- Edit-title pins (`composed-application`, `inventory-locations`, `inventory-replenishment`): `Edit <record name>` replaces `Edit <type>` (addendum item 1); exact headings still asserted.
- Focus-ring negative controls pinned the old `--ink`, `--accent` and `--side`; they read the approved values, same violations. `repository-hygiene`: the new unit test joins the reviewed inventory.
- `surface-grammar.spec.ts`: two negative controls pinned old colours — the injected "light pair" is now the approved one; the approved success ground is under the chromatic floor, so it is no longer listed in the accent-band red (ink and inProgress still discriminate).
- `surface-assets.test.ts`: Inter replaces Plex Sans in the family list; Plex Sans asserted absent. Goldens: asset digest only.

## Gates

- tsc, `eslint .`, `prettier --check .` clean. Unit 1123 green; V12 + hex ratchets green; architecture surface suites 123/123 incl. contrast pairs.
- Browser (`--workers=1`, sandbox Chromium): surface-data-binding + surface-grammar 60/60; with surface-runtime, party, catalog, location, customer-defaults, files-dropzone-page, declared-list, table-behavior 86 passed; `look.composed-application.spec.ts` green.
- `message-catalog.spec.ts` is red in the sandbox on this branch and on `origin/main` alike, and green in CI.
- Full CI on the code tip: run above (earlier runs 47687675183, 47689829534 found the inventory pin and focus-ring pins fixed since).

## Screenshots (`docs/execution/screenshots/VISUAL-1/`)

`before-*` (origin/main) and `after-*`, whole pages at 1280 and 390: `custom-create`, `custom-create-scrolled` (short window, sticky header), `custom-edit-error`, `custom-record`, `custom-list`, `today`, `party-create`. Made by `shoot.ts` there.

## Test it yourself

1. Customize → add a record type (any name, a few fields) → Open it → New. The cursor is already in the first box. Type something: "Unsaved changes" appears beside the title.
2. Make the window short and scroll: the title, Save and Cancel stay at the top in one slim bar.
3. Press Escape: it asks before throwing your typing away. Press Ctrl+S (Cmd+S on a Mac): it saves.
4. Open the record: the same header, Edit on the right. On a phone width the form shows the title with Save beside it, and nothing at the bottom.
5. Open Customers and suppliers → New: the same look, from the same code.

## Owed

1. A refused edit re-renders titled "New <type>" with a New trail (also on main); the refusal path drops the record context.
2. The refusal banner is still green (`operation-feedback`); field `help` text; per-field server messages; a section-laid-out form in the screenshots.
3. V3–V11, V13 (later packets).
