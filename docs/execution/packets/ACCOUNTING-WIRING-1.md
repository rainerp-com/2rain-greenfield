# ACCOUNTING-WIRING-1 — Accounting engines reachable by the owner: bank reconciliation completed on the company page

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50611346376
Branch `packet/ACCOUNTING-WIRING-1` from `claude/batch-245` at `ff09e226c`. Migration **0200** (next free; renumber at integration). Slice 2 (bank) built; slices 1, 3, 4 not built (rulings and follow-ups below). No permission or grant added or widened; one GRANT line (below).

## Today, missing, slice (file evidence)
| Engine | What an owner reaches today | Missing |
|---|---|---|
| ROLE-PUBLISH-SIGNED-1 | Reviewer sees the holder count on Decisions (`0195` `staff_release_terms` `roleHolders`) | `staff-main.ts` `erp` composes no draft writer for ANY Customize kind (`pilot-composition-root.ts` `draftStaffPreview` absent in production; only `staff-browser-fixture.ts` passes it). The writer needs the installer login (`openCustomizationService`). |
| BANK-RECONCILIATION-1 | 8 company-page Tasks (`domain/bookkeeping/bank.ts`) | F1, F2 below; and (found here) every step named by bank account was refused from the page when the optional currency was left empty (page sends `null`; `bank_resolve` refuses it) |
| DEFERRED-REVENUE-1 | Recognize / reverse Tasks on the company page | nothing for this lane |
| INTERCOMPANY-2 | Designate / post / reverse Tasks on the company page | Customize posting binding + AI drafter (its STOP: a product fork; account designation is gap b's lane) |
| FIXED-ASSETS-1 | nothing (provider `fixed-asset-service.ts` has no caller) | gateway, audit rows, roles, Customize/AI |
| JOB-PROFITABILITY-2 | read-only profitability on a record page | nothing for this lane |
Slice built: the bank month-end, end to end from the company page (match, review, complete), with F1 and F2 fixed. Not a new feature: the existing Task review step (STOCK-ACCOUNT-SETUP-1's `taskInputReview`) is reused, composed per action.

## Claims
1. F1: a pair (voided deposit and its void; posted fee and its reversal) nets only as of a day on or after both dates (`bank_entry_netted_as_of`). A deposit voided after a period's end stays that period's outstanding item (as of its end), is carried, and nets in the period of the void.
2. F2: `bank_apply_complete` requires `expectedOutstandingCount` and `expectedOutstandingTotal`; when the items it would store differ in count or total it refuses `bank.outstandingChanged` and stores nothing. Checked after the unmatched-lines and difference checks (unchanged).
3. F2 review screen: the Complete Task's review step (`bank-completion-review.ts`) reads `platform.bank_completion_review` as the signed-in person (reconcile permission, `bank_may_read`, NULL otherwise) and shows each outstanding item (entry, date, amount), their count and total, and whether the month is completable; the confirmed input binds that count and total. A typed count or total that differs is refused by name before confirmation.
4. The company page's empty optional inputs (`null`) are dropped like empty text (`bankArgumentsFromPage`), so Match, Post fee, Complete, Reopen and Discard work from the page with the currency left blank.
5. No posting math changed; `ledger_write_entry` untouched; no permission or grant added. The only kernel-adjacent body changed is `bank_open_lines` (one predicate, F1).

## GRANT lines (Critical read)
- `0200`: `GRANT EXECUTE ON FUNCTION platform.bank_completion_review(uuid,uuid,bigint,jsonb) TO north_star_runtime` (as 0199 grants `bank_reconciliation_review`); everything else `REVOKE ALL ... FROM PUBLIC`.

## Rulings for the owner (taken; widen no authority)
- R1 Role composer in production (slice 1): NOT wired. Wiring it needs a production Customize draft writer, which needs the installer login; giving that to the internet-facing `erp` process widens authority. Recommended: a separate `staff drafts` service with its own login behind a local socket that re-verifies the session cookie (the scanner pattern). Needs a charter (it serves every Customize kind, not only roles).
- R2 A month completes only with the confirmed count and total (not "the person ticks each item"); left empty on the page, the review fills them from what it shows.
- R3 Intercompany Customize binding (slice 3) and fixed assets (slice 4): not started; INTERCOMPANY-2's STOP (product fork; account designation belongs to the gap-b lane) still holds.

## Controls (`test/evidence/ACCOUNTING-WIRING-1.expected-red.json`)
- `bank-complete-unconfirmed-items` (claim 2; kills the SQL F2 test and the company-page test), `bank-completion-review-read-check` (claim 3, crossed permission), `bank-void-nets-only-as-of-its-date` (claim 1). `expected-red.mjs run`: `OK (3 expected red(s) reproduced and restored)`, each restored run 24 passing, at measurement commit `01bd1ef60` (= `f62ed736d` + the compiled release; not pushed).
- BANK-RECONCILIATION-1 `bank-complete-difference` retargeted from 0199 to 0200 (0200 replaces `bank_apply_complete`); re-measured at `1ba0ce115` (= `a1068b04b` + the compiled release): `OK (1 expected red(s) reproduced and restored)`, 24 passing restored.

## Gates (lane, Node 22.23.5; repo pin 22.22.2 not installed)
- PostgreSQL 16 (sandbox): `bank-reconciliation.test.ts` 24/24 (3 new subtests: F1, F2 SQL, F2 company page; baseline 21/21), `bank-reconciliation-product.test.ts` 6/6. Schema snapshot regenerated locally (only bank functions moved); fresh-tenant replay snapshot unchanged.
- typecheck exit 0; eslint + prettier clean on touched files; unit `inventory-definition` 15/15 (X9 release-root pin re-recorded: the Complete Task's two inputs); unit `bank-completion-review` 3/3 (new); `expected-red-live-target` 13/13 (CLASSIFIED 1359 -> 1362); `regen-shared --check` current; `repository-hygiene` all pass but the matrix-lock wait test (fails as root in the sandbox, as before).
- NOT verified: full CI (Actions unavailable); Playwright; other PostgreSQL files that load the release.
- **`apps/web/release/app.compiled.json` is NOT committed**: regenerated it is 110,256,715 B, over GitHub's 100 MB refusal (base 103,190,387 B). The tests above ran with it; controls ran on a local measurement commit carrying it. The orchestrator re-derives it at the batch; an ADR-0066 re-baseline is now due for every lane that changes the app.

## Test it yourself
1. Sandbox recipe, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/bank-reconciliation.test.ts`.
2. In the app as the owner, on a company page: Start bank reconciliation (paste the CSV); Match statement lines, leaving Currency empty; Complete bank reconciliation, leaving the two confirm fields empty, Review: the uncleared cheques are listed with their count and total. Confirm: completed.
3. Do it again but write a new payment from the bank between Review and Confirm: the confirm is refused and the month stays open; Review again shows the new item.

## Follow-ups (one line each)
1. STAFF-DRAFT-SERVICE: production Customize draft writer as its own service (R1); then wire `staffRoleHolderLosses` and the role composer in `staff-main.ts`.
2. INTERCOMPANY-CUSTOMIZE: posting binding for the intercompany step through Customize and the AI drafter (needs the charter INTERCOMPANY-2 asked for).
3. FIXED-ASSETS-WIRING: gateway, audit rows, role catalog, Customize/AI for `fixed-asset-service.ts`.
4. RELEASE-REBASELINE: ADR-0066 re-baseline of `app.compiled.json` (over 100 MB once any lane changes the app).
5. BANK-REVIEW-READ (BANK-RECONCILIATION-1 follow-up 1) partly met: the Complete review exists; the match-candidates screen does not.

## Decisions (one line each)
- F2 check placed after the unmatched-lines and difference checks, so a month not yet completable keeps its existing refusal.
- The review read resolves the reconciliation without locking (the apply locks and re-checks everything shown).
- `bank_entry_netted(uuid,uuid)` dropped; its one caller now uses `bank_entry_netted_as_of`.
- X9 release-root pin in `inventory-definition.test.ts` re-recorded (the Complete Task's two inputs; Node 22.23.5).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ACCOUNTING-WIRING-1","base":"ff09e226c30e3255b8084fd99d8e61711ae2dd8c","head":"a1068b04b882a98679d19c0493b1086ae4860dfb","changedPaths":["apps/api/src/pilot-composition-root.ts","apps/web/release/app.authored.json","db/migrations/0204_bank_completion_review.sql","db/schema.snapshot.json","package.json","packages/canonical-model/src/ledger-bank.ts","packages/domain/src/bookkeeping/bank.ts","packages/postgres-provider/src/bank-completion-review.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/ledger-capability-executor.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/ACCOUNTING-WIRING-1.expected-red.json","test/evidence/BANK-RECONCILIATION-1.expected-red.json","test/helpers/assert-composed-inventory.ts","test/helpers/reachability-producers.ts","test/postgres/bank-reconciliation-product.test.ts","test/postgres/bank-reconciliation.test.ts","test/unit/bank-completion-review.test.ts","test/unit/inventory-definition.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/bank-completion-review.ts","name":"bankCompletionTaskInputReview"},{"path":"packages/postgres-provider/src/bank-completion-review.ts","name":"composedTaskInputReview"},{"path":"packages/canonical-model/src/ledger-bank.ts","name":"bankArgumentsFromPage"}]}
```
