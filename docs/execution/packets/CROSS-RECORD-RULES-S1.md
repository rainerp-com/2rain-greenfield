# CROSS-RECORD-RULES-S1 — a move that waits for a linked record (guardMove linkedIn)

Status: AMENDED (fix round; full CI rides an integration train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48681589256
Design `docs/design-notes/CROSS-RECORD-RULES.md` (Status AMENDED, A1-A15 folded) §2, slice S1 · Critical paths touched: none · no migration, no rung, no new shard (PostgreSQL test in `postgres-73`) · stops: none.

**Plain words.** In Customize an owner says, on Assembly's Start: *needs the linked Fabrication to be Done*. Pressing Start too early gives one sentence, *"A-1 cannot start yet: Fabrication F-1 is Open, not Done."*, and only to someone who may read that Fabrication; anyone else (no grant, another company, archived, dangling or empty link) reads *"A-1 cannot start yet: it needs the linked Fabrication to be Done."* The assistant drafts the same rule from listed choices. The person sees that sentence on the page where they pressed Start (record page, board, form), with the code `MODULE_TRANSITION_GUARD_REFUSED` as its reference line.

**Good to know.** The rule is checked only at the moment of the move: if the Fabrication later goes back a stage or the link is changed, the Assembly stays Started. A rule cannot yet be removed or changed in Customize (only rolled back with its release); removing one is a follow-up (S2).

## Claims
1. `guardMove` {entity, action (label), requires: {kind: linkedIn, link, states (labels)}, message?} is a Customize patch kind in its own draft; apply compiles it to ONE X3 `formulaRules` guard (TRUE-only), bound to every active move into the action's target state (X3 A3), predicate "link → target's derived state field equals one of the states", anchored on the link. No runtime concept, no migration, no rung (rung 17's binding).
2. Apply refuses in one sentence (§2.3): unknown action (lists the actions), a machine moved by the system, no such link to a type with stages, an unreadable target type, an unknown stage (lists the stages), and (A10) a move decided by a customer link.
3. The refusal names the blocking record only to a person who may read it (A8): the guard's own get authorization in the row's company gates the read, and company and archive are predicates of the naming query; otherwise no name and no count. The title is the target's list title column only when its get selects it; the stage word is a lifecycle label.
4. An empty link refuses (A9) with the sentence that names no record; the form and the preview say so ("If no Fabrication is linked, start is refused.").
5. Screen form "Rule on an action" (one per record type and link) and the drafter (`guardMove` choice of listed IDs over the `guardMoves` catalog in `targets.ts`) produce the same member; the preview sentence is "Start and Resume on Assembly will be refused unless the linked Fabrication is Done."
6. `guardMove` joins the upgrade replay (a retired linked type replays as RETIRED_TARGET).
7. The web shows the guard's own sentence, escaped, for `MODULE_TRANSITION_GUARD_REFUSED` on whichever surface submitted the move (record page, board, form); the postgres journey presses Start on the record page and reads it (review FIX 1).

## Controls (`test/evidence/CROSS-RECORD-RULES-S1.expected-red.json`)
| # | Claim | Revert → red |
|---|---|---|
| C-a1 `guard-move-binds` | the guard binds every move into Started | bind the moves into the other states → Start passes: `C-a1 guard skipped` (also A9, C-a2, C-a3) |
| C-a2 `guard-move-crossed-company-named` | a crossed company is never named | drop the company predicate of the naming read → `C-a2 crossed company named` |
| C-a3 `guard-move-title-to-non-reader` | the title only to a reader | name without the get authorization → `C-a3 title named` |

## Gates
- Local (Node 22.23.5, apt PostgreSQL 16 via fake-docker): typecheck, eslint, prettier; `test:unit` 1416 pass (the one red is the expected-red frozen-tree check, uncommitted at the time); postgres `guard-move` 5/5 and `x3-guarded-moves` 9/9; expected-red: all three controls killed locally (`guard-move-binds` 4 declared kills; `guard-move-crossed-company-named` and `guard-move-title-to-non-reader` 1 each, at 3b5d4d118); the architecture suite was not run to completion locally (its Docker harness tests hang without Docker).
- Full CI: dispatch 1 (48602158412, 036f979fc) cancelled before it started: the C-a2 mutation carried `$$`, which the runner's `String.replace` turns into `$` (the TIME-CLOCK-1 lesson), so its control was re-cut; dispatch 2 (48604368939, 3b5d4d118) cancelled while queued when main moved (#230 LINK-SET-LATER-S1; conflict in `package.json` test:unit only); merged origin/main at be6804eba (guard-move, x3-relevant unit suites and the postgres journey green locally); dispatch 3 (48617303549, be6804eba) red in 3 of 100 jobs: the unit inventory in `repository-hygiene.test.ts` lacked `guard-move-customize` (fixed); `rental-customize-discovery` BILLING-BINDINGS subtest hit the 90 s sandbox compile limit and shard 61 `docgen-raise` crashed inside Node's type stripper (`ERR_INTERNAL_ASSERTION: memory access out of bounds`), both in sandboxed compiles this slice does not change (`guardMoveTargets` costs under 1 ms); the guard-move journey (shard 73) and all else green. Dispatch 4 (48633785043, da52431d8): 98 of 100 jobs green; `Unit tests` red only on the same `SANDBOX_TIMED_OUT` (subtest 48), which other lanes hit today too (48649780497, 48645018169; locally this branch is no slower than main: 34.7 s vs 39.3 s); a failed-jobs re-run cannot pass (language coverage refuses attempt-1 reachability evidence as stale), so it was cancelled. COMPILE-PERF-1 (#264) addresses the sandbox time. Dispatch 5 (48676306724, 8fe130fcf) cancelled while queued for the review fix; dispatch 6 at ea708ad2a (line 4).

## Fix round (review FIX 2)
- Review `docs/execution/reviews/CROSS-RECORD-RULES-S1-review.md` FIX 1: the web showed the generic "cannot yet present in plain language" page for `MODULE_TRANSITION_GUARD_REFUSED`. Now `moveRefusalOf` (`apps/web/src/validation-refusal.ts`) takes the guard's own sentence and the submit path re-renders the page it was pressed on with it as feedback (`moveRefusalHtml`, `component-registry.ts`: escaped text, "Reference: MODULE_TRANSITION_GUARD_REFUSED"); record and form headers and lists show it through `feedbackHtml`, the board in its title slot. Any other refusal, or a page that cannot re-render, keeps the catalog page. No server or guard change.
- Tests: `guard-move.test.ts` subtest "review FIX 1" presses Start on A-5's record page through `submitSurfaceRuntimeIntent` and asserts the sentence, with the Fabrication titled `<b>F-5</b>` shown escaped (red with the web branch disabled: 1 subtest); two unit tests in `guard-move-customize.test.ts` (sentence and reference; an HTML title escaped).
- Merged a parallel session's FIX 1 (ea708ad2a, 8d5bed2f2: a "Not yet" panel without the reference line); this round's web code is kept (one renderer, reference line) and its HTTP subtest ("the record page shows the sentence…", through the real server) now also asserts the reference line. Its note edits (rule-id wording, S3 naming-read narrowing) are kept.
- FIX 2: dispatch 5 (48676306724, 8fe130fcf) was never red (queued when last read); dispatch 6 (48681589256) is on ea708ad2a, before this merge, so it is not the final tip. The record closes on a green run on the final tip, which rides an integration train.
- Local (Node 22.23.5, apt PostgreSQL 16 via fake-docker): typecheck, eslint, prettier, records check; `test:unit` 1407/1409 on a shallow clone, the 2 reds (`calculated-display`, `customization-board`) read pinned historical commits and pass 20/20 after unshallowing; postgres `guard-move` 7/7 after the merge, `x3-guarded-moves` 9/9.
- Residual (review note 2): rules both ways (A waits for F, F waits for A) can deadlock two simultaneous moves; the person may see a raw failure until S2 (A11 b).

## Test it yourself
1. `corepack pnpm dev`, open Customize. Make record types Fabrication and Assembly (each with Number; belong to one company); on Assembly add a link Fabrication. Give Fabrication the stages Open → In progress → Done (actions Begin, Finish) and Assembly Planned → Started (action Start). Approve and Activate.
2. Record types and fields → "Rule on an action: Assembly waits for the linked Fabrication": Action Start, tick Done, Add. The preview reads "Start on Assembly will be refused unless the linked Fabrication is Done. If no Fabrication is linked, start is refused." Approve and Activate.
3. Create F-1 (Open) and A-1 linked to it; press Start on A-1: the page shows "A-1 cannot start yet: Fabrication F-1 is Open, not Done." with "Reference: MODULE_TRANSITION_GUARD_REFUSED". Begin F-1, press Start again: "… is In progress, not Done."
4. Finish F-1; Start on A-1 succeeds. Create A-2 with no Fabrication; Start: "A-2 cannot start yet: it needs the linked Fabrication to be Done."
5. Ask the assistant: "make Start on Assembly wait for its Fabrication to be done"; confirm the draft shows the same preview.
6. Automated: `node --import tsx --test test/unit/guard-move-customize.test.ts`; with PostgreSQL `test/postgres/guard-move.test.ts`.

## Decisions
- Review (`docs/execution/reviews/CROSS-RECORD-RULES-S1-review.md`, FIX): item 1 fixed (claim 7); item 2 is this record's close. Residuals: two rules both ways (A waits for F, F waits for A) can deadlock two simultaneous moves and show a raw failure until S2 (A11 b); the naming read ignores a query narrowing (none is wired; S3 owns it); untested: "cannot be read here", the system-moved apply sentence, an owner sentence with the appended title.
- `linkedIn` only; `ownIn` is S2 with everyIn/noneIn (the note's S1 line, amended).
- Rule ID `<ns>:rule.custom_guard_<type>_<action>_<n>` (the note's `rule.guard_…` with the tenant `custom_` prefix `addValidation` requires); the runtime names only guards with that prefix, so hand-typed X3 guards keep their static message.
- The runtime reads the labels it names with (entities, stages, actions, list title, get selections) from the pinned definition in the storage loader (runtime login role, cached per release); the module role never reads release tables.
- The default sentence is stored as `"{Type} cannot {action} yet: it needs the linked {Target} to be {states}."`; the runtime recognises it and puts the record's own title first; an owner's sentence replaces it and gets "({Target} {title} is {stage}.)" appended only when readable.
- New refusal code `CUSTOMIZE_GUARD_MOVE_INVALID` (repairable: the drafter chose an ID not offered).
- Eval: a scripted-model drafter test here; a live-scored build-eval case is a dated exception owned by S2 (`EVAL_CASE_EXCEPTIONS.guardMove`).
- PostgreSQL test in existing shard `postgres-73` (260 → 460 of 480 s estimated); no new shard, no `.github` change.
- Design: A15 is the design read's housekeeping item (it numbers A1-A14 and announces fifteen).
