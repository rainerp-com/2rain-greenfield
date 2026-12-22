# CLOSE-1 — close and reopen the books per company, checked under the books lock and audited per move

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48907526544
Critical (migration `0152_ledger_books_close.sql`, provisional, renumbered at merge). Design `docs/design-notes/GL-CLOSE-FX.md`
§6 with design-read amendments 1-6 and ACCOUNTING-STATUS amendments 5, 9, 10. Branch `packet/CLOSE-1` from
`origin/packet/TRAIN-3` `5ea65f0fd`, `origin/main` merged at `c42d0f106`. `ledger_write_entry` is not edited. Stops: none.
Fix round per `docs/execution/reviews/CLOSE-1-review.md` ruling (items 1-4, 6, 8-11, 13, 14; 5, 7, 12 recorded below).

## Claims
1. Close (`ledger_apply_books_close`, permission `books_close` only) moves `closed_through` strictly forward; it refuses by
   name a date not after the stored one, a stale prior, today or later, a day before books start − 1, unstarted books,
   (span `year`) a day not a fiscal year end, and `ledger.closeReversalDue: N` while N scheduled reversals not posted are
   due on or before the close date (not acknowledgeable). The direction CHECK on the audit row is the second guard.
2. Reopen (`ledger_apply_books_reopen`, its own permission `books_reopen`) moves it strictly back with a typed reason
   (≤ 500 chars, refused by name over it); entries are untouched and the writer accepts days after the new date again.
3. Every move is exactly one append-only row of `platform.boundary_lock_events`; the column itself (row trigger
   `ledger_companies_closed_through_audited`) refuses any UPDATE of `closed_through`, by the setter or an owner statement,
   that is not the second half of an event row its own transaction wrote (`ledger.closeUnaudited`).
4. Close takes the company row FOR UPDATE before any check; a document a writer commits while Close waits is counted.
5. Coverage is `platform.ledger_posting_coverage` by name. Absent, refused, over budget, or listing fewer documents than
   it counts → `ledger.closeCoverageUnknown`, never acknowledgeable.
6. Known missing documents refuse unless the person typed the exact digest of that set; the close row keeps the set
   itself (`exceptions`, one seek key per document, length = count by CHECK). Over 50 refuses with the limit named.
7. A balance projection that differs from its lines refuses; books holding real lines (debit-only, credit-only and
   both-sided accounts) close. Over 50,000 lines in the months closed refuses by name with the limit.
8. A member of one company cannot close or reopen another; a grant attested in another tenant is refused.
9. After a real Close nothing posts into the closed date: only the writer writes journal entries, lines or balances,
   no non-owner role may, and every kind and date basis it accepts is refused at that date (route table in the test).

## Decisions
- Fiscal year: no table; "Close year" = Close with span `year`. Books lock and stock lock stay separate (D12).
- Due reversals (ruling 1): a guarded by-name read of REVERSE-1's `platform.ledger_scheduled_reversals`; a no-op only
  while that table does not exist; present but unreadable as named, Close fails. Tested on a stand-in table.
- Owner fixtures that set or reset `closed_through` without a Close go through `test/helpers/ledger-closed-through-fixture.ts`
  (`session_replication_role = replica`, superuser only): journal-core, open-item-posting, hosted-card-collection.
- Granting Close also grants journal read (`ledger-capability-executor.ts` BOOKS_CLOSE): the count needs it (review 13).
- Limits (review 14, no limit raised): over 50 missing documents or 50,000 lines in the months closed refuse naming the
  limit; a month over 50,000 lines cannot close at any step until CLOSE-2 pages the check.
- Recorded (ruling): AR/AP = subledger and "no held items" are CLOSE-2's (review 7), as is reading the review, audit
  rows and reopen reason in the product (review 12).
- `open-item-fixture` narrows the unbound-permission acknowledgement to the package's own census, as the release build
  does for a recorded revision (the archived base of `hosted-card-collection` predates books close and reopen).
- Two new operations re-record the booking-slot digests and X9 pin. Land after ACCT-STATEMENTS-1, -TAX-RETURN-1, -DOC-COVERAGE.

## Landing conditions (bind the integrator)
- Whichever of CLOSE-1 and REVERSE-1 lands second adds a merged-tree PostgreSQL test (close refused while a real
  obligation is due) and a control on the read; and retargets `close-route-writer` to the live `ledger_write_entry`
  (REVERSE-1 redefines it; the live-target gate names it) and adds the reversal worker to the route table (review 6).
- Review 5: DONE at TRAIN-8: ledger-close closes on the real 0147 count (nothing missing); in the coverage world Close's findings take count, seeks and digest from the real answer (`close-real-coverage-seek`, `-count`); confirm 5: `close-one-writer-catalogue`. 0141 -> 0152. REVERSE-1 is not on TRAIN-8: the due-reversal test and condition 4 stay owed by the second lander.

## Controls (test/evidence/CLOSE-1.expected-red.json; 20, all run red at the head below)
- claim 1: `close-forward-only` (both guards removed; a same-day close commits), `close-future`, `close-own-permission`,
  `close-reversal-due` · claim 2: `reopen-reason` (a supplied reason commits), `reopen-own-grant`, `reopen-later-date`,
  `reopen-reason-length` · claim 3: `close-setter-unaudited` (the trigger; setter and owner UPDATE), `close-reopen-unaudited`
- claim 4: `close-checks-after-lock` · claim 5: `close-coverage-unknown` (unknown taken as none commits),
  `close-narrow-coverage` · claim 6: `close-exceptions-digest`, `close-exceptions-kept` · claim 7: `close-projection`,
  `close-real-lines`, `close-too-large` · claim 8: `close-company-scope` · claim 9: `close-route-writer` (0103 writer).

## Gates
At `bb83749d4` (fix round): typecheck clean; eslint and prettier clean on changed files; `test:unit` 1542 tests,
1542 pass, 0 fail; `check-expected-red.sh --run` of all 20 CLOSE-1 entries: 20 reproduced and restored (validate: OK,
1932 entries in 151 manifests); PostgreSQL (sandbox recipe): `ledger-close` 21 subtests pass (~50 s, shard postgres-64
at the unchanged 120 s estimate), `ledger-journal-core` 41, `open-item-posting` 9, `hosted-card-collection` 1;
`db/schema.snapshot.json` regenerated, the fresh-tenant replay snapshot regenerated identical; `node scripts/regen-shared.mjs`
(CLASSIFIED 703 → 713), live-target 13 pass; `rental-customize-discovery` 52 pass inside the unchanged 90 s sandbox
limit. Full CI: rides a train.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-close.test.ts` (sandbox recipe) — 21 subtests.
2. In the app, a company with books started: Tasks "Close books through", "Close year", "Reopen books to". Until
   ACCT-DOC-COVERAGE lands, Close refuses "ledger.closeCoverageUnknown". The trial balance shows "Books closed through".

## Filed
- A document issued with no posting rule takes no books lock, so one dated in a closed period can still be issued
  after Close; the next coverage read shows it (generic issue-time check belongs to ACCT-DOC-POSTING).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CLOSE-1","base":"c42d0f1066606b04ce34ea9d272ac9e7e3dae086","head":"bb83749d4953ef57009e314a9ccbeaacfcfa968e","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/release/current-policy-bindings.json","db/migrations/0152_ledger_books_close.sql","db/schema.snapshot.json","docs/execution/audits/AI-COVERAGE.md","docs/execution/packets/CLOSE-1.md","docs/execution/reviews/CLOSE-1-review.md","packages/domain/src/app/capability-children.ts","packages/domain/src/bookkeeping/close.ts","packages/domain/src/bookkeeping/definition.ts","packages/domain/src/bookkeeping/index.ts","packages/domain/src/bookkeeping/workspace.ts","packages/postgres-provider/src/ledger-capability-executor.ts","packages/postgres-provider/src/ledger-report-read-model.ts","test/architecture/engines.manifest.json","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/CLOSE-1.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/helpers/assert-composed-inventory.ts","test/helpers/ledger-closed-through-fixture.ts","test/helpers/open-item-fixture.ts","test/postgres/hosted-card-collection.test.ts","test/postgres/ledger-close.test.ts","test/postgres/ledger-journal-core.test.ts","test/postgres/open-item-posting.test.ts","test/unit/inventory-definition.test.ts"],"symbols":[{"path":"packages/domain/src/bookkeeping/close.ts","name":"bookkeepingCloseActions"},{"path":"packages/postgres-provider/src/ledger-capability-executor.ts","name":"LEDGER_CAPABILITY_EXECUTOR_FACTORIES"},{"path":"test/helpers/ledger-closed-through-fixture.ts","name":"setClosedThroughAsOwner"}]}
```
