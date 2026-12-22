# NARROW-SCREENS-1 — the signed-in app is usable on a phone

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/NARROW-SCREENS-1` from `packet/BATCH-251L` `cacd284d7`, merged once more at `12b491d25` (billing only, no file in common but `ci.yml`). No migration, permission, grant or dependency. Stops: none.

## What exists, what was missing, the slice
- **Exists.** One look for every page (`apps/web/src/ledger-styles.ts`) with compact layouts below 900 and 800 px: a menu drawer, lists as cards, Tasks as a sheet from the bottom. Several browser specs already check for no sideways scrolling at 390 px (`look.composed-application.spec.ts`, `order-entry.spec.ts` and others), on first-party pages.
- **Missing, measured on this base at 390 and 768 px.** The menu and account buttons were 32 px, Assistant 36, the finder 34; breadcrumbs, Files, More, the remove-line and close buttons, Fill open quantities, Open receipt and Back to order were also under 44. Fields were set in 11 to 14 px, so a phone zooms into them. The words on a confirm button were cut off ("nfirm Hand over Rental u"), and on clocking in they pushed the page to 414 px wide. The table on the stock confirmation page ran its columns together. The first sign-in page had no stylesheet at all.
- **Built.** One block at the end of the shared stylesheet, one staff stylesheet used by both sign-in hosts, and one measurement with no page or record type in it, run over a walk of the working pages.
- **Follow-ups, not built.** Listed at the end.

## Claims, each checked at 390x844 and 768x1024 with touch
1. No page scrolls sideways; nothing pokes out of the page or is cut off by a box that cannot scroll. Wide tables scroll inside themselves.
2. Every link, button, field and disclosure is at least 44 px both ways (a link inside a sentence is exempt; a tick box counts with its label), and the words on it fit it.
3. Every field is set in 16 px or more. A number input asks for the number pad: this already held, and is now checked.
4. Every control has a name for a screen reader: this already held, and is now checked.
5. A control brought into view by the least scroll, as focus does it, is not under a stuck bar.
6. The main action works by tapping it: the walk does the work and does not only look at it.

Walked: Today, the menu, two lists, search and filters, a new record with lines, choosing a linked record, a record with lines, receiving, clocking in and out, preparing and taking parts from stock, hand over and return, with each confirmation and result. Staff: both sign-in pages, enrolling, Today signed in, the account menu, Manage sign-in, Manage staff, Decisions and its pending list.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16 by fake-docker, the machine's Chromium 159)
- PostgreSQL files added: `narrow-screens` 1/0 (postgres-189), `narrow-screens-staff` 1/0 (postgres-190). Both use a 1024 MB volume through `LINEAGE_INSTALL_VOLUME`; peak size was not measured.
- Existing browser specs, run with a scratch config that points at the machine's Chromium: all 182 in the default test folder: 177 pass, 3 skip themselves (evidence screenshots), 2 fail. Both failures happen the same way on the untouched base: the `message-catalog` one below, and the `staff-signin` journey, which stops at `staff-browser-journey.ts:240` after its own 403 check. That journey was run by hand with `channel: 'chrome'`, on this branch and on the base, because its pinned Chromium is not on this machine.
- Contract, styling ratchet, hygiene, CI architecture and shard-packer tests: 155 pass, 1 fails. The failure is hygiene's "matrix lock and legacy-process waits", which needs a real `docker ps`; it fails the same way on the base.
- Not run: the full unit suite and the existing PostgreSQL files (none was edited).
- After the merge, run again: both new PostgreSQL files, typecheck and the checks below. The browser specs and the two controls ran before it.
- typecheck, eslint and prettier on touched files, `regen-shared --check`, `pack-postgres-shards --check`, `check:app-release`, `check:boundaries`, `expected-red validate` (4881 entries): clean.
- Stylesheet weight: 127,443 to 129,706 bytes (25,396 to 25,919 with gzip). No budget was changed.

## Controls
No claim here is about silent harm to data. Two controls show the checks bite; both ran red and restored here:
`narrow-confirm-words-cut-off`, `narrow-sign-in-unstyled`.

## Test it yourself
1. Run `corepack pnpm dev`, open the printed address in a browser, and set the window to a phone (390 wide).
2. Open the menu, then Purchase orders, then New. Fill it in, press Save and place, then Receive. The confirm button shows all its words and nothing needs sideways scrolling.
3. To see every step as a picture, make an empty folder and run, with PostgreSQL available:
   `NARROW_SCREENS_OUT=<folder> node --import tsx --test test/postgres/narrow-screens.test.ts`

## Decisions, one line each
- The rules apply below 900 px, where the menu becomes a drawer, not to touch screens wider than that.
- The first sign-in page and the short "Signing in" page now load `/auth/staff.css`, a fixed file served without signing in; their security policy already allowed a stylesheet from the same host. This changes their look on a desktop too.
- The staff pages' links and choice boxes grew to 44 px on every width.
- The demo-only "Switch person" control was enlarged too, so the check needs no exception.
- The walk moves the booking clock in the test database, as `linked-step-return` does.

## Not verified, and follow-ups
- **A bug seen, not fixed (wording is out of scope):** clocking in shows the raw text `{timeClock.myName}` in the Task's title and on its Review and Confirm buttons. `surface-composition.ts` prints `action.label` there and not `taskLabel(...)` (lines 3795, 4287, 5453, 5455). It shows on a desktop too. TIME-NOTES-1 is the nearest lane.
- "Back to order" is shown on records that are not orders, and the stock confirmation shows a raw time (`2026-12-22T06:29:20.072Z`).
- No real phone, Safari or screen reader was used: Chromium's touch emulation only.
- Not walked: Customize, the assistant panel, maps, calendars, boards, reports, customer links, a decision being confirmed, and dark colours.
- `message-catalog.spec.ts`, "the slot renderer resolves the same catalog as the page renderer", fails here and fails the same way on the untouched base.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"NARROW-SCREENS-1","base":"12b491d256004e9f4fd028b28aaa3503a75188e3","head":"20103633df1e43fe09ec7f867bd5d10cb0fa4bda","changedPaths":[".github/workflows/ci.yml","apps/api/src/staff-erp-transport.ts","apps/api/src/staff-identity-http.ts","apps/api/src/staff-protocol.ts","apps/web/src/ledger-styles.ts","apps/web/test/browser/measure-narrow.ts","package.json","scripts/run-matrix.sh","test/evidence/NARROW-SCREENS-1.expected-red.json","test/helpers/narrow-screens-fixture.ts","test/helpers/narrow-screens-walk.ts","test/helpers/narrow-screens-world.ts","test/postgres/narrow-screens-staff.test.ts","test/postgres/narrow-screens.test.ts"],"symbols":[{"path":"apps/web/test/browser/measure-narrow.ts","name":"measureNarrow"},{"path":"apps/api/src/staff-protocol.ts","name":"STAFF_STYLE"},{"path":"test/helpers/narrow-screens-walk.ts","name":"walkNarrowScreens"}]}
```
