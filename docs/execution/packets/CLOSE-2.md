# CLOSE-2 — the books close gets a readiness checklist: declared checks decide, person items are evidence, AI prepares
Status: BUILT (gates green locally; full CI rides a train)
CI tier: full (pending)
Critical (migration `0142_close_readiness.sql`, provisional; it replaces CLOSE-1's Close definer, findings and review). Design `GL-CLOSE-FX.md` §3, §6
on `origin/packet/GL-CLOSE-FX-DESIGN`, design-read amendments 3 and 7, owner D1-D12 "all as recommended" (2026-12-11), CLOSE-1 rulings
items 7, 12, 14. Branch `packet/CLOSE-2` from `origin/packet/CLOSE-1` `fc19d3cb3`. `ledger_write_entry` is not edited. Stops: none.

## Claims
1. Readiness block (generic; no `ledger_` name in its tables or functions): checks registered per gate (a command's capability ID) with mode
   `required` (refuses by its own name), `acknowledgeable` (refuses until the exact sha256 digest of every failing check's exceptions is typed,
   `readiness.exceptionsChanged`) or `shown`; an answer off the contract is `unknown`, never a pass, never acknowledgeable.
2. The acknowledged check exceptions themselves are kept on the close's audit row (`checks_digest`, `check_exceptions`).
3. Held postings (review 7): a stock receipt whose journal is held and unreleased, dated on or before the close date, is an exception; the check
   runs after the books lock, so one committed while Close waits is found. INV-BOOKS-RECEIVE's tables by name: absent = none; unreadable = Close fails.
4. Receivables and payables tie-out (review 7): per currency, control lines (receivable D−C, payable C−D) = side-signed open balances of issued,
   posted, non-void items of that direction, one snapshot; a difference fails with both figures; another company's items never count.
5. Person items: append-only versions per gate, company and period; their own permission `books_close_prepare`; company-scoped; a stale version
   or a move to another period is refused; a ticked item never waives a declared check.
6. Paging (review 14): coverage is read page by page (up to 1000 missing documents acknowledged, each kept); the projection is scanned before the
   lock without a cap and rechecked after it only where entries numbered past the scan posted (≤ 50,000 lines): a 50,001-line month closes.
7. Review readers (review 12): the company page's third Books inquiry, "Close checklist" (same grant as the trial balance; the assistant reads it):
   every check and its state, Prepare close (what blocks, how to clear it, proposed items, the Close Task's inputs with both digests), the period's
   items, the settings awaiting the accountant, and the books lock's audit rows with each reopen reason (paged). Refuse-then-acknowledge via the gateway.
8. The AI prepares and never closes: Close, Reopen and the item put are `humanRequired` in the released catalog; Prepare close only proposes.

## Decisions
- Gate = `northstar.ledger:capability.ledger_books_close` (operation IDs are namespace-bound). CLOSE-1's three checks stay in the Close definer.
- Amendment 7's "revaluation current" / "exchange obligations pending" and REVREC's `ledger_schedule_due` register with FX-4 / FX-3b / REVREC: no table yet.
- Held postings are acknowledgeable (a release posts on an open day); held reversals stay CLOSE-1's never-acknowledgeable `closeReversalDue`.
- Tie-out runs at a snapshot before the lock over all dates (an item balance has no history), void and never-posted items left to coverage.
- Item put is a confirmation-class ledger op like every ledger write here (no automation principal); AI drafts, a person confirms (amendment 3: filed).
- D2/tax and D4 stay open with the accountant: settings in `ledger-close-settings.ts`, Recommended in force (no second settings table, amendment 3),
  shown as "Awaiting your accountant"; D4's role list explicit (deposits and credit in, sales tax and stock out, currency clearing in).
- Coverage acknowledgement 50 → 1000 now that it pages; the 50,000-line cap now bounds only the under-lock recheck. No CI or shard limit raised.
- The review with no day asked uses the last day of the month before the company's today.
- `platform.readiness_checks` joins the closed tenant-independent registry (shared-immutable-catalog): disclosed bridge in `tenant-completeness.ts`.
- Prepare close and the settings live in canonical-model (press law PRESS013); the held check is ledger-owned (PRESS006).
- 0142 restates CLOSE-1's direction CHECK unchanged beside the live Close so `close-forward-only` still removes both guards.
- CLOSE-1 test edits: coverage fixture pages; 51 missing now acknowledgeable, 1001 refuse; the 50,001-line case closes, a recheck over the cap refuses.

## Landing conditions (bind the integrator)
- Second of CLOSE-2 / INV-BOOKS-RECEIVE (0146 on TRAIN-7): merged-tree test of a real held receipt refusing Close; retarget `held-found`.
- CLOSE-1's conditions carry; with ACCT-DOC-COVERAGE also close on a real 51-missing answer (two pages; its seek keys are passed back verbatim).

## Controls (test/evidence/CLOSE-2.expected-red.json; 11, plus CLOSE-1's 20 re-run, 11 retargeted to 0142)
- C1 `readiness-required`, `readiness-unknown` · C1/C3 `readiness-digest` · C2 `readiness-kept` · C3 `readiness-held-locked`, `held-found`
- C4 `tieout-difference`, `tieout-side-sign`, `tieout-company` · C5 `item-permission`, `item-append-only`

## Gates
At `7671a74af`: typecheck clean; eslint and prettier clean on changed files; `test:unit` 1549 tests, 1549 pass, 0 fail;
`check:language-coverage` pass; `node scripts/regen-shared.mjs` (CLASSIFIED 713 → 723, nothing left to regenerate); `db/schema.snapshot.json`
regenerated (142 migrations), `check:schema` PASS, fresh-tenant replay snapshot regenerates identical. PostgreSQL (sandbox recipe):
`close-readiness` 6 subtests pass (~55 s, postgres-65: 320 + 140 = 460 s), `close-subledger` 3 (~47 s, postgres-66: 380 + 90 = 470 s),
`ledger-close` 21 (~57 s, postgres-64 estimate unchanged). `check-expected-red.sh --run`: all 31 CLOSE-1 + CLOSE-2 entries reproduced and
restored (27 at `7ebebef95`, 3 at `eec31dfe0`, 1 at `7671a74af`; later commits change manifests only). Architecture: live-target, tenant
completeness, module press law, boundaries pass; red and pre-existing on the base: ledger-journal-core date-cast pin, hygiene matrix lock.
Full CI: rides a train.

## Test it yourself
1. Sandbox recipe, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/close-readiness.test.ts` — 6 parts pass:
   checks decide Close, a ticked item does not, items keep every version, held stock blocks until acknowledged, and through the app a person
   reads the checklist, acknowledges, closes, reopens with a reason and sees it in the history.
2. Same for `test/postgres/close-subledger.test.ts` (3 parts: notes and receipts tie out; a changed customer balance shows 2.00 vs 3.25).
3. In the app: open a company with books started → Inquiries → "Close checklist", pick "Close books through". Read "Prepared for you": it says
   what blocks and what to type. Add your own items with the Task "Put close checklist item". Then "Close books through" with the two digests shown.
4. Reopen with a reason; the checklist's history shows who, when and why.

## Filed
- CLOSE-1's 0141 trips `ledger-journal-core` "accounting dates come only from the resolver" (`::date` casts); red on `origin/packet/CLOSE-1` too.
- A real supplier-bill tie-out (payable items) belongs with ACCT-AP-AGING-1's fixture; here the payable control side is proven on a raw line.
- Hygiene "matrix lock … bounded deadline" is red on the base too (environment).
- A checklist cursor that fails to unseal restarts the history at page one instead of saying the report changed.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CLOSE-2","base":"fc19d3cb3df499577435c504453cf15e6437d642","head":"1cbe7e0af05f4d3652409f05de2d767f86f4c1b7","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/release/current-policy-bindings.json","db/migrations/0142_close_readiness.sql","db/schema.snapshot.json","docs/execution/audits/AI-COVERAGE.md","docs/execution/packets/CLOSE-2.md","package.json","packages/canonical-model/src/ledger-close-prepare.ts","packages/canonical-model/src/ledger-close-settings.ts","packages/canonical-model/src/readiness-checklist.ts","packages/dev-tooling/src/tenant-completeness.ts","packages/domain/src/app/capability-children.ts","packages/domain/src/bookkeeping/close.ts","packages/domain/src/bookkeeping/definition.ts","packages/domain/src/bookkeeping/index.ts","packages/domain/src/bookkeeping/reports.ts","packages/postgres-provider/src/ledger-capability-executor.ts","packages/postgres-provider/src/ledger-report-read-model.ts","test/architecture/engines.manifest.json","test/architecture/expected-red-live-target.test.ts","test/architecture/ledger-journal-core.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/architecture/tenant-completeness.test.ts","test/evidence/CLOSE-1.expected-red.json","test/evidence/CLOSE-2.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/helpers/assert-composed-inventory.ts","test/helpers/reachability-producers.ts","test/postgres/close-readiness.test.ts","test/postgres/close-subledger.test.ts","test/postgres/ledger-close.test.ts","test/unit/close-prepare.test.ts","test/unit/inventory-definition.test.ts"],"symbols":[{"path":"packages/canonical-model/src/ledger-close-prepare.ts","name":"prepareClose"},{"path":"packages/canonical-model/src/ledger-close-settings.ts","name":"CLOSE_ACCOUNTANT_SETTINGS"},{"path":"packages/canonical-model/src/readiness-checklist.ts","name":"ReadinessCheckSchema"},{"path":"packages/domain/src/bookkeeping/close.ts","name":"LEDGER_CLOSE_ITEM_PUT_CAPABILITY_ID"}]}
```
