# STARTER-INSTALL-1 — Install a ready-made app from existing blocks

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730
Base `origin/packet/BATCH-251L` `cacd284d7`; its three later commits merged once at `b242149d0` before the final gates. No migration, permission or grant; no Critical path; no dependency; no workflow dispatched.

**Start.** Exists: the six designs as an owner clicks them (`test/helpers/owner-clicks-purchase-designs.ts`), the Builder's preview, save and send (`staff-field-preview.ts`) over the drafters in `linked-document-draft.ts`, the worker's own check of a design (`matchesLinkedDocument`), the author's request lines. Missing: any starter, runner, panel or progress, and proof that all six designs live in one company. Slice: a starter as data, one generic runner, a panel on Customize, a link on Today, and one journey that installs all six and trades on them. Follow-ups: under Gaps.

## What was built

- **Starter as data**: `packages/domain/src/starters/distribution.ts`, six steps, shipped as `apps/web/release/starters.json` (written by `apps/web/scripts/generate-starters.ts`; a unit test holds the file to its source).
- **Generic runner**: `packages/customization/src/starter.ts` turns a step and its names into the Builder's own choices, reads a saved change back as a step, and works out progress. `packages/postgres-provider/src/staff-starter.ts` reads the live application and the saved changes; it writes nothing.
- **Panel** on Customize (Locations): each step as not started, ready to preview, draft saved, waiting, ready on Decisions, live, or did not go live, with the reason. One form for the next step: names and number prefix only. Save draft and Send for review are the Builder's own.
- **Today** links a person who may customize to the panel while no queue has work, the lists behind Today's tiles show nothing recent and the starter is unfinished; it does not offer it beside record types of the company's own design; with no location yet, it links to the location form first.
- All six designs fit one application; no drafter change was needed and the names in the charter were all accepted.

## Claims a reader can test

1. An owner of an empty company installed all six steps by clicking, one approval per step, then bought 10 at CAD 2.50, received, was billed and paid, sold 6 for CAD 60, shipped, invoiced and collected; 4 on hand and a balanced trial balance of CAD 85.00 on the product's pages (`starter-install.test.ts`).
2. A step whose links are not live is refused on preview, save and send (`starter-install-guard.test.ts`).
3. The same step saved and sent twice makes one change and one request; under other names while it waits it is refused.
4. A person who may not customize sees no panel and no link, and a direct post is refused.
5. A step posted with any other Builder choice is refused (400); the server makes every choice but the names.
6. A step reads live only when a change with its links, labels and stock, billing and settlement choices was switched on, the switch verified, and its record types are active. Number formats, extra columns, the stock limit, progress, entered units and the invoice's amount label are not compared, so a person's own design that matches in the rest can read as the step. Progress has no stored tick: the journey replaces the staff worker process after step 2 and carries on.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)

- PostgreSQL on the merged tree: `starter-install` 1/1 (711 s in its phases; 723 and 843 s in the two runs before the merge), `starter-install-guard` 1/1. Before the merge, on the same packet code: `staff-field-preview` 5/5, `owner-clicks-purchase` 1/1, `owner-clicks-sale` 1/1 (their click helper changed). Database 365 MB at the end; the fixture already uses `LINEAGE_INSTALL_VOLUME`.
- From opening the starter to the last step live: 569 s in the final run (595 and 680 s before). Longest single wait: 81.2 s for the staff worker to prepare the last step. Slowest page seen: Save draft, 19.4 s.
- Unit, whole, before the merge: 3323 of 3324; the one red needs a clean git tree and met this record being edited (green when re-run). `compile-perf-combined` 5/5 alone on this tree and on the base; it failed once with two database journeys running beside it.
- Integration, whole, before the merge: 466 passed, 0 failed, 2 skipped. Architecture: 6 red here (docker, root user or lock timing), and the same 6 red on the base `b242149d0`; 4 others were this packet's and are fixed.
- `tsc --noEmit` 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; expected-red validate OK (4885 entries).
- Found by looking at screenshots, fixed and unit-tested: a closed step said "Opens once and Purchase orders are live".
- NOT verified: GitHub CI, any time on GitHub runners, a real deployment, a phone-sized screen.

## Controls (`STARTER-INSTALL-1.expected-red.json`, each run red and restored here)

`starter-closed-step`, `starter-live-needs-switch`, `starter-waiting-step-once`, `starter-names-only`, `starter-invite-author`, `starter-step-exact`. `starter-names-only` first survived: its cases were refused by other rules too, so two whole choices were added to the test.

## Review round 1 (ACCEPT with notes; `claude/review-STARTER-INSTALL-1`)

- Note 1, fixed: an approved step the staff worker closed or gave up reads "Did not go live" with its reason and is offered again, also when newer requests pushed it off the page's own lines. New end of `starter-install-guard`.
- Note 2: the claim (6), the comment and the control's words are softened; the comparison is as it was. Note 4, fixed: Today no longer offers the starter beside a design of one's own, nor when its lists could not be read. Notes 5 and 6, fixed: "each one reviewed and approved"; Today opens without the link when it cannot be read.
- Listed: note 3 (a later record with the same labels takes the place of a live step, and the steps after it read as not installed) and note 7 (a starter step posted to another Builder is refused without a reason on the page; direct posts only).
- Run again: `starter-install` 1/1 (723 s), `starter-install-guard` 1/1 (165 s), `staff-field-preview` 5/5, `starter-install` unit 7/7 with `surface-runtime-contract` (94 in all), typecheck, eslint, prettier, `regen-shared --check`, expected-red validate (4885 entries). Controls red and restored again: `starter-live-needs-switch`, `starter-step-exact`, `starter-invite-author`; the other three were not run again.

## Gaps and follow-ups

- The menu shows two entries named "Purchase orders" and two named "Sales orders" (built-in and starter) until MENU-VISIBILITY-1; the journey picks the starter's by its link.
- Names and prefixes are all a person may change during install. This packet adds no way to edit a live design.
- Progress reads the newest 500 of the changes that went live or are the person's own. Beyond that an old step could read as not started; its name would then be refused as in use.
- Another author's unsent or waiting step is not shown; if two people send the same step, the second goes stale when the first goes live.
- The panel does not refresh itself (the request list above it does): "Check progress" reloads it.
- Sales orders can be posted out of order (it links to nothing earlier), but the panel offers steps in order only.
- STAFF-PUBLISH-SET-1 had one untested commit at the time; one review for several steps is not used.
- Not tested by clicking: sign-out during an install, and a step the worker refuses. Withdrawn is tested over HTTP; refused, lapsed and closed are unit-tested.

## Test it yourself

1. `node --import tsx --test test/unit/starter-install.test.ts` (15 seconds): seven tests.
2. With PostgreSQL set up as the lane brief says: `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/starter-install.test.ts` (about 12 minutes): `ok 1`, with the seconds per step.
3. By hand, on a staff deployment with `STAFF_ERP_DRAFTING=on`: sign in as the owner of an empty company. On Today press Add the first location, save one, go back to Today and press Open the starter app. For each step: Preview step, Save draft, Send for review, follow Ready on Decisions, approve. Then set up the books on the company page, and buy, receive and sell one item. Expect the new lists in the menu and stock that matches.

## Decisions

- The starter reaches the staff ERP as a release data file, not an import: the name law refuses a new domain import in generic code (PRESS013), and its baseline may only shrink.
- A starter request carries the step and its names only, so nothing else can be altered on the way.
- No limit per slip on sales orders: it would add a required field to every line.
- The last step of the journey is installed under the owner's own names ("Money received", prefix MR).
- `learn-tour.test.ts` lists one more button (Preview step) and names it; no check was loosened.
- Edits outside the lease: `surface-launcher.ts` (Today's link), `customization/src/index.ts` (export), `learn-tour.test.ts`.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "STARTER-INSTALL-1", "base": "b242149d0047c6d04523366251aa32a676163f60", "head": "19a769e9200c964198cd7319b86d302374e48fe2", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/pilot-composition-root.ts", "apps/web/release/starters.json", "apps/web/scripts/generate-starters.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/starter-screen.ts", "apps/web/src/surface-launcher.ts", "apps/web/src/surface-runtime.ts", "package.json", "packages/customization/src/index.ts", "packages/customization/src/starter.ts", "packages/domain/src/starters/distribution.ts", "packages/domain/src/starters/index.ts", "packages/postgres-provider/src/staff-field-preview.ts", "packages/postgres-provider/src/staff-starter.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/STARTER-INSTALL-1.expected-red.json", "test/helpers/owner-clicks-designs.ts", "test/helpers/owner-clicks-starter.ts", "test/helpers/owner-clicks.ts", "test/helpers/reachability-producers.ts", "test/postgres/starter-install-guard.test.ts", "test/postgres/starter-install.test.ts", "test/unit/learn-tour.test.ts", "test/unit/starter-install.test.ts"], "symbols": [{"path": "packages/customization/src/starter.ts", "name": "starterProgress"}, {"path": "packages/customization/src/starter.ts", "name": "requestedStarterStep"}, {"path": "packages/postgres-provider/src/staff-starter.ts", "name": "staffStarter"}]}
```
