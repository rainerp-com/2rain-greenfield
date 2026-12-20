# ACCOUNTING-WIRING-2 — Bank month-end finished; intercompany preview shown on the page

Status: STOP (the intercompany Customize binding and its AI-drafter twin need a link from a published change to company account data that the code does not have, plus an edit to release activation, which another lane owns; slice 1 and the rest of slice 2 are built, with gates green in this lane)
CI tier: pending full (no workflow dispatched; sandbox PostgreSQL runs are the evidence)
Branch `packet/ACCOUNTING-WIRING-2` from `origin/packet/ACCOUNTING-WIRING-1` at `0e626b52c`, plus a merge of `origin/packet/RELEASE-SIZE-1` at `ec72b2872` (merge commit `c04526bd8`; the record-claim base). No new migration: **0200 amended in place** (it is unmerged, same topic, and the branch's own base). No permission or grant added or widened; one GRANT line (below).

## Today, missing, slice (file evidence)
| Need | Before | This packet |
|---|---|---|
| 1a Complete binds what was seen | 0200 `bank_apply_complete` binds only the count and total | It also binds `expectedReview`, built from the reconciliation id, its revision and a SHA-256 of the listed items (`bank_review_token`). Any other value is refused with `bank.reviewChanged` |
| 1b Every item reviewable | `shownItems` named 50 items, then "and N more" | 50 items per page. A page input reaches every page, and the bound count covers all of them |
| 1c Wrong older entry number | `bank_resolve` mapped an unknown number to null. The review dropped it; the apply refused it without naming it | `bank_known_entries` refuses it by name (`bank.outstandingRefused: N:L`, or `bank.entryUnknown` for Match) |
| 1d Deposit on the statement, voided next month | Match refused any voided deposit, so the month could not complete | Refused only when the deposit and its void net as of the statement end. A pair with a matched entry never nets, so the void becomes the next month's open line. No posted entry changes |
| 1e Match typed blind | No screen listed candidates (`bank_reconciliation_review` had no caller) | `platform.bank_match_review` plus the `bankMatchTaskInputReview` review step list each unmatched line with candidates (date, amount, reference) and show both sides of each typed pair |
| 1f Release | not committed (over 100 MB) | split per release (RELEASE-SIZE-1), recompiled and committed |
| 2 Preview code | The post Task asked the person to type a code that no screen showed | The new `intercompanyTaskInputReview` reads `ledger_intercompany_review` as the signed-in person, shows both companies' lines and binds the code. A typed code that differs is refused |
| 2 Customize binding and AI drafter | not built | **STOP**, see Rulings R1 |
| 3 Fixed assets | not built | not started (the brief requires slices 1 and 2 to be complete first) |

## Claims
1. A month completes only on the exact review the person confirmed. A same-amount swap, or a discard and restart with no items, is refused with `bank.reviewChanged`. This holds on SQL and on the company page.
2. Every outstanding item the confirmed count covers can be seen on a review page. A page past the last one is refused by name.
3. An older item or a match that names an entry number the company lacks is refused by name and never dropped.
4. A deposit on March's statement that is voided in April is matched in March. April matches its void to the bank's return, and both months complete with no change to any posted entry.
5. The Match review lists candidates with date, amount and reference. Its read requires the reconcile permission (`bank_may_read`), the same check as the Complete read.
6. The intercompany post review shows the plan and binds its code. Ruling 5 is unchanged: the read requires intercompany_post in both companies.
7. Another company's account cannot be bound in an intercompany designation. Codes resolve only in the company doing the designation.
8. No posting math changed and `ledger_write_entry` is untouched. Bodies changed, with reasons: `bank_entry_netted_as_of` (1d: a matched pair does not net), `bank_apply_match` (1c, 1d), `bank_outstanding` (1c: a null entry is refused), `bank_apply_complete` and `bank_completion_review` (1a, 1c).

## GRANT lines (Critical read)
- `0200`: `GRANT EXECUTE ON FUNCTION platform.bank_match_review(uuid,uuid,bigint,jsonb) TO north_star_runtime`, as `bank_completion_review` is granted. All new and replaced functions are `REVOKE ALL ... FROM PUBLIC`.

## Rulings for the owner (taken; none widens authority)
- R1 **Intercompany setup through Customize: not built (STOP).** No Customize change kind names a company's account today; kinds stay at the role level (open-item posting, journal cost object). A binding that picks two companies' accounts would put company-specific data into the release, and publishing would have to write ledger rows during release activation, which another lane owns. Recommended: a charter for a release-to-ledger link, or keep designation as the confirmed company-page Task (built in INTERCOMPANY-2) with the Customize kind carrying roles only.
- R2 The review reference is one text bound by a hidden-in-practice input ("leave empty; the review fills it"). Nothing new is shown to the person beyond the revision.
- R3 A Match candidate's "reference" is the entry's document type or reason code. That is plain, but not a document number.

## Controls (`test/evidence/ACCOUNTING-WIRING-2.expected-red.json`)
- `bank-complete-review-bound` (1a; SQL and page), `bank-review-every-page` (1b; unit and page), `bank-voided-deposit-on-statement-matched` and `bank-matched-pair-does-not-net` (1d), `intercompany-binding-own-company-account` (slice 2). `run`: OK, each reproduced and restored (4 in two runs, then 1).
- Retargeted to 0200 (the match body now lives there): BANK-RECONCILIATION-1 `bank-match-company`, `bank-completed-locked`, `bank-match-voided-deposit`. Re-run after this packet: those 3 plus `bank-complete-difference` OK (4 of 4); ACCOUNTING-WIRING-1's 3 OK after two kill updates: `bank-complete-unconfirmed-items` keeps its SQL kill (the page kill moved to `bank-complete-review-bound`, which now also guards it); `bank-void-nets-only-as-of-its-date` also kills the 1d test.
- Note for writers: `replacement` is applied with JS `String.replace`, so a `$$` in it becomes `$`.

## Gates (lane; Node 22.23.5; digest pin re-checked on 22.22.2: same bytes)
- PostgreSQL 16 (sandbox): `bank-reconciliation` 28/28 (4 new subtests and 1 new page subtest; base 24/24), `bank-reconciliation-product` 6/6, `ledger-intercompany-gateway` 9/9 (2 new; base 7/7). `check:schema` PASS (200 migrations); schema snapshot regenerated.
- typecheck exit 0; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK (4174 entries); unit `bank-completion-review` 6/6, `intercompany-review` 2/2 (new), `inventory-definition` 15/15 (X9 pin re-recorded), `expected-red-live-target` + `regen-shared` 31/31.
- Unit core suite: 17 failures across 7 files (customization, booking-slot-ui, change-kind-descriptors, customization-board, logical-field, line-logical-field, date-time-field). Every one also fails on the base `c04526bd8` in this sandbox, so none comes from this lane.
- NOT verified: full CI; Playwright; the unit walkthroughs; other PostgreSQL files that load the release; fresh-tenant replay snapshot.

## Test it yourself
1. Sandbox recipe, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/bank-reconciliation.test.ts` and `test/postgres/ledger-intercompany-gateway.test.ts`.
2. On a company page, as the owner: start a reconciliation, then open Match with the pairs left empty and click Review. Each statement line is listed with its candidates. Type the pairs, Review (both sides shown), Confirm.
3. Write 55 cheques and open Complete with Review: "55 outstanding items (page 1 of 2 ...)". Edit inputs and type page 2: items 51 to 55. Confirm completes with 55 items.
4. Review Complete, then Discard and start the same statement again, then Confirm the old review: the new month stays open.
5. On "Post intercompany step", leave the preview code empty and click Review. Both companies' lines are shown, and Confirm posts once in each.

## Follow-ups (one line each)
1. INTERCOMPANY-CUSTOMIZE: charter the release-to-ledger link (R1), then the Customize kind, drafter guidance and an EVAL case.
2. FIXED-ASSETS-WIRING (slice 3): gateway, audit rows, role catalog, Customize and AI setup for `fixed-asset-service.ts`.
3. BANK-MATCH-SUGGEST: datalist suggestions for Match pairs need a permissioned read without the bank account (left out on purpose).

## Decisions (one line each)
- 0200 amended in place instead of 0201, so the existing controls keep live targets; three are retargeted.
- `reviewPage` is in the executor's argument keys and is dropped by `bankArgumentsFromPage` before it reaches the ledger.
- The Complete review rejects a page past the last one instead of clamping it.
- The intercompany review lives in `intercompany-review.ts` and reuses `bankStepInputs` (now exported).
- Edits in other topics' files: intercompany Task input made optional and its description shortened (`intercompany.ts`, INTERCOMPANY topic); nothing in release activation, roles or grants.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ACCOUNTING-WIRING-2","base":"c04526bd897e972cc3f0a7f79525b68203202573","head":"9fbd2e3f4eca5197266df32e188c276830ddd2e9","changedPaths":["apps/api/src/pilot-composition-root.ts","apps/web/release/app.authored.json","apps/web/release/app.compiled/4638584615fd59a6f7fa3b9027749c980e4bbbeb8fbf595da803bfd688a28c86.json","apps/web/release/app.compiled/d887f709fb41d6ba7f3dff311b1861d0373a795982ad391a9c8b96dc63cfee68.json","apps/web/release/app.compiled/index.json","db/migrations/0200_bank_completion_review.sql","db/schema.snapshot.json","package.json","packages/canonical-model/src/ledger-bank.ts","packages/domain/src/bookkeeping/bank.ts","packages/domain/src/bookkeeping/intercompany.ts","packages/postgres-provider/src/bank-completion-review.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/intercompany-review.ts","packages/postgres-provider/src/ledger-capability-executor.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/ACCOUNTING-WIRING-1.expected-red.json","test/evidence/ACCOUNTING-WIRING-2.expected-red.json","test/evidence/BANK-RECONCILIATION-1.expected-red.json","test/helpers/assert-composed-inventory.ts","test/helpers/reachability-producers.ts","test/postgres/bank-reconciliation-product.test.ts","test/postgres/bank-reconciliation.test.ts","test/postgres/ledger-intercompany-gateway.test.ts","test/unit/bank-completion-review.test.ts","test/unit/intercompany-review.test.ts","test/unit/inventory-definition.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/bank-completion-review.ts","name":"bankMatchTaskInputReview"},{"path":"packages/postgres-provider/src/bank-completion-review.ts","name":"bankStepInputs"},{"path":"packages/postgres-provider/src/bank-completion-review.ts","name":"shownItems"},{"path":"packages/postgres-provider/src/intercompany-review.ts","name":"intercompanyTaskInputReview"}]}
```
