# CLOSE-1 — close and reopen the books per company, checked under the books lock and audited per move

Status: BUILT (Critical review owed; full CI rides a train)
CI tier: full (pending)
Critical (migration `0141_ledger_books_close.sql`, provisional, renumbered at merge). Design `docs/design-notes/GL-CLOSE-FX.md`
§6 with design-read amendments 1-6 and ACCOUNTING-STATUS amendments 5, 9, 10. Branch `packet/CLOSE-1` from
`origin/packet/TRAIN-3` `5ea65f0fd`. `ledger_write_entry` is not edited (no posting-kernel slot). Stops: none.

## Claims
1. Close (`platform.ledger_apply_books_close`, permission `books_close`) moves `closed_through` strictly forward; it
   refuses by name a date not after the stored one, a stale expected prior, today or later in the company calendar,
   a day before books start − 1, unstarted books, and (span `year`) a day that is not a fiscal year end.
2. Reopen (`ledger_apply_books_reopen`, its own permission `books_reopen`) moves it strictly back with a typed reason
   (≤ 500 chars); entries are untouched and the writer accepts days after the new date again.
3. Every move is exactly one append-only row of `platform.boundary_lock_events`, keyed (owner engine, boundary, scope)
   so the stock lock can adopt it later; the raw setter `ledger_set_closed_through` now refuses any move that is not
   the second half of an event row its own transaction wrote (`ledger.closeUnaudited`): a third caller cannot move it.
4. Close takes the company row FOR UPDATE before any check; every check reads a snapshot after it, so a document a
   writer commits while Close waits is counted.
5. Coverage is ACCT-DOC-COVERAGE's `platform.ledger_posting_coverage`, called by name (no second count). Absent,
   refused (no journal read), over budget or inconsistent → `ledger.closeCoverageUnknown`, never acknowledgeable.
6. Known missing documents refuse (`ledger.closeExceptionsChanged: N missing, digest D`) unless the person typed the
   exact sha256 digest of that set (D11); any change to the set needs a fresh review; over 50 refuses
   (`closeExceptionsTooMany`).
7. A balance projection that differs from its journal lines in the closing window refuses
   (`closeProjectionMismatch`); scans are capped (count budget 10,000; 50,000 lines) and refuse rather than wait.
8. `platform.ledger_close_review` (read-only, journal read grant) shows what Close would check and the digest to acknowledge.

## Decisions
- Fiscal year: no table (amendment 4); "Close year" = Close with span `year`, recorded on the event row.
- Books lock and stock lock stay separate (D12, ruling): Tasks "Close books through" / "Reopen books to" in the stock
  lock's Task shape; the trial balance note now reads "Books closed through" beside the related stock date.
- Coverage window: from the day after the stored date (books start the first time) through the close date.
- AI (amendment 3): both operations are in `capability-children.ts`; Close and Reopen stay humanRequired; the review
  read is under the journal read grant. No other assistant limit exists in this packet, so no setting is owed.
- AR/AP control = subledger and the registered checks (bank, recurring, reversal, revaluation) are CLOSE-2's checklist.
- The close review is a SQL read without a page yet; the person reads the digest from the refusal or the review.
  CLOSE-2 mounts the checklist page.
- journal-core fixtures now set `closed_through` directly as the owner (the setter needs an audit row).
- The authored app gains two operations: the booking-slot chain digests and the X9 release-root pin are re-recorded.
- Land order (amendments 1, 5): after ACCT-STATEMENTS-1, ACCT-TAX-RETURN-1 and ACCT-DOC-COVERAGE (S0) on the Books chain.

## Controls (test/evidence/CLOSE-1.expected-red.json; all 10 killed locally)
- `close-setter-unaudited` -> claim 3 (third caller) · `close-reopen-unaudited` -> claims 2-3 (reopen without its row)
- `close-coverage-unknown` -> claim 5 · `close-exceptions-digest` -> claim 6 · `close-checks-after-lock` -> claim 4
- `close-forward-only`, `close-future` -> claim 1 · `reopen-reason`, `reopen-own-grant` -> claim 2 (wider grant)
- `close-projection` -> claim 7. The existing ACCOUNTING-1 `closedBooks` controls hold the writer's refusal (I6).

## Gates
Local: typecheck, eslint and prettier on changed files, `test:unit`, `check-expected-red.sh` (validate and `--run`
all 10), `ledger-close` (15 pass, about 47 s, shard postgres-64 at 120 s estimate, shard total 390 ≤ 480),
`ledger-journal-core` (41 pass), tenant-completeness, test-reachability, hygiene, live-target. `db/schema.snapshot.json`
regenerated locally; the fresh-tenant replay snapshot regenerated identical. `node scripts/regen-shared.mjs` run.
`rental-customize-discovery` passes (52) inside the unchanged 90 s sandbox limit. Full CI: rides a train.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-close.test.ts` (sandbox recipe in the
   packet prompt) — 15 pass: close, year close, reopen, every named refusal, the lock-wait case and the gateway commit.
2. In the app, open a company with books started: Tasks "Close books through", "Close year", "Reopen books to".
   Until ACCT-DOC-COVERAGE lands, Close refuses "ledger.closeCoverageUnknown" — close cannot be switched on before
   the missing-documents count exists. After it lands, close last month (prior empty); a later entry dated in that
   month is refused; "Reopen books to" with a reason accepts it again.
3. Trial balance header shows "Books closed through <date>".

## Filed
- A document issued with no posting rule takes no books lock, so one dated in a closed period can still be issued
  after Close; the next coverage read shows it (generic issue-time check belongs to ACCT-DOC-POSTING).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CLOSE-1","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"56bc0952baabb5d6f76c56998065711106804849","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/release/current-policy-bindings.json","db/migrations/0141_ledger_books_close.sql","db/schema.snapshot.json","docs/execution/audits/AI-COVERAGE.md","packages/domain/src/app/capability-children.ts","packages/domain/src/bookkeeping/close.ts","packages/domain/src/bookkeeping/definition.ts","packages/domain/src/bookkeeping/index.ts","packages/domain/src/bookkeeping/workspace.ts","packages/postgres-provider/src/ledger-capability-executor.ts","packages/postgres-provider/src/ledger-report-read-model.ts","test/architecture/engines.manifest.json","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/CLOSE-1.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/helpers/assert-composed-inventory.ts","test/postgres/ledger-close.test.ts","test/postgres/ledger-journal-core.test.ts","test/unit/inventory-definition.test.ts"],"symbols":[{"path":"packages/domain/src/bookkeeping/close.ts","name":"bookkeepingCloseActions"},{"path":"packages/postgres-provider/src/ledger-capability-executor.ts","name":"LEDGER_CAPABILITY_EXECUTOR_FACTORIES"}]}
```
