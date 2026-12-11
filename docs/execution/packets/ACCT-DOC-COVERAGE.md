# ACCT-DOC-COVERAGE — one generic count of issued money documents with no journal entry, by reason (S0 of ACCT-DOC-POSTING)

Status: BUILT (review owed; full CI rides a train)
CI tier: full (pending)
Critical paths touched: `db/migrations/**` (0141, a read; no writer, no grant beyond EXECUTE to the runtime role). Stops: none.
Base `origin/packet/TRAIN-3` 5ea65f0f. Design: `origin/packet/ACCT-DOC-POSTING-DESIGN` §4/§6 S0; design-read amendments 1-5, 16-17 and the 2026-12-11 ruling.

## Claims
1. `platform.ledger_posting_coverage(company, release, fence, epoch, from, to, seek, pageSize)` counts every issued record of every
   open-item declaration in the active release (operation catalog + storage plan, by canonical ID; names no entity), per currency
   and reason: `posted`, `zeroTotal` (shown, never missing), and the missing four `noDisposition`, `undeclared`, `booksNotStarted`,
   `voidNotReversed`. Each record takes exactly one reason. A posted or zero-total document is never counted as missing.
2. An issued record with no issue disposition at all (import, restore, a writer bypassing the core) is counted (design red a).
3. Only the asked company's records are read; another company's never count (design red b).
4. A void record stays in the period of its document; void after the window does not remove it (design red c).
5. Amendment 2: a posted issue whose void has no reversing entry counts as `voidNotReversed`; a reversed void does not.
6. Amendment 5: a document in another currency is counted under its own currency; no currency is dropped or filtered.
7. Amendment 5: past its 10 000-candidate budget the read answers `{"kind":"narrow"}`; it never returns a partial count.
8. Amendment 4: totals answer only under the Books read grant (`ledger_report_access`, 0106). A drill-down row names a document
   (type, record, number, date) only to a reader who may read that type (`ledger_visible_source`); otherwise it is withheld and
   still counted. The check runs on the listed page only.
9. Unmounted: no screen, report or assistant tool calls it. `readPostingCoverage` (provider) parses it; malformed is `unavailable`.

## Decisions
- Period: the document date when the release names one (the posting rule's date field); a type with no posting rule names none
  in the release, so its record falls in the business day its issue grant was consumed; a record with neither is counted in
  every period (never dropped). Written in the migration header.
- Archived issued records are counted (design §4 said "not archived"; archiving must not hide an unposted document).
- Amendment 3 (one count; replace ACCT-STATEMENTS-1's inline `undeclared` count) belongs to the mount round; not on TRAIN-3.
- Amendment 1 (X35 onto main as a docs file) is the design packet's / orchestrator's; this packet cites the design branch.
- Amendment 16: no release, compiler or authored change; discovery subtests 48-50 measured 26 s, 29 s, 60 s (limit 90 s unchanged).
- Amendment 17 (inherited core controls on the shipped release) names S1/S2; S0 writes nothing and re-runs none.
- "Posted through T" (design §4.4) is not returned; `readInstant` is. ADR-0093 §6's snapshot rule lands with the mount.
- Line 4 uses the orchestrator's wording; `check-record-ci-tier` warns only (build mode `recordChecksReportOnly`).
- Test shard: postgres-64 (estimate 100 s; local 48 s); shard sum 370 s within the 480 s budget.

## Controls
`test/evidence/ACCT-DOC-COVERAGE.expected-red.json`, nine entries, all reproduced with `test/helpers/expected-red.mjs run`
on 515a2ce3 (exact kill sets, messages bound):
- coverage-zero-not-missing -> 1 · coverage-no-disposition -> 2 · coverage-company-wall -> 3
- coverage-void-kept -> 4, 5 · coverage-void-not-reversed -> 5 · coverage-other-currency -> 6
- coverage-narrow-not-partial -> 7 · coverage-books-grant, coverage-rows-withheld -> 8
Design control (e), the name-law guard: `test/architecture/module-press-law.test.ts` green over 0141.

## Gates
typecheck, `eslint .`, `prettier --check .` green. `test:unit` 1458 tests: 21 failed on a shallow clone (`git show` of an old
commit); after `git fetch --unshallow` all 208 tests of the 10 affected files pass. PostgreSQL:
`test/postgres/ledger-posting-coverage.test.ts` 11/11 (sandbox recipe). `test-reachability`, `module-press-law`,
`expected-red-live-target` green. `node scripts/regen-shared.mjs` (CLASSIFIED 693 -> 702). `db/schema.snapshot.json`
regenerated locally; only the new function and its two grants kept (a local collation reordered an unrelated overload pair; the
CI snapshot job is the arbiter). Fresh-tenant replay snapshot unchanged. Full CI not dispatched (rides a train).

## Test it yourself
```bash
mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-posting-coverage.test.ts   # 11 pass, about a minute
PATH=/tmp/fakebin:$PATH node test/helpers/expected-red.mjs run --manifest test/evidence/ACCT-DOC-COVERAGE.expected-red.json
```
Expected: the first subtest issues a credit note with no posting rule (counted once, reason `undeclared`), a fee note with a
posting rule (not counted) and a zero receipt (shown as `zeroTotal`, not missing); the runner prints nine `MUTATION_RED` lines.

## Filed
- The read is unmounted; statements, tax summary and close call it after S2 (amendment 10). Until S3 it cannot see built-in
  Sales/Purchasing documents (they are not declarations) — design §4.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ACCT-DOC-COVERAGE","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"515a2ce30e508e731df6a9e0a6e4af9b8c0a03b5","changedPaths":["db/migrations/0141_ledger_posting_coverage.sql","db/schema.snapshot.json","packages/postgres-provider/src/ledger-posting-coverage.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/ACCT-DOC-COVERAGE.expected-red.json","test/postgres/ledger-posting-coverage.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/ledger-posting-coverage.ts","name":"readPostingCoverage"},{"path":"packages/postgres-provider/src/ledger-posting-coverage.ts","name":"POSTING_COVERAGE_MISSING_REASONS"}]}
```
