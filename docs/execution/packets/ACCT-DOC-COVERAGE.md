# ACCT-DOC-COVERAGE — one generic count of issued money documents with no journal entry, by reason (S0 of ACCT-DOC-POSTING)

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full (pending)
Critical paths touched: `db/migrations/**` (0141, a read; no writer, no grant beyond EXECUTE to the runtime role). Stops: none.
Fix round: `docs/execution/reviews/ACCT-DOC-COVERAGE-review.md` findings 1-4, 6-8 fixed; 5 deferred (ruling). Base `origin/packet/TRAIN-3` 5ea65f0f. Design: `origin/packet/ACCT-DOC-POSTING-DESIGN` §4/§6 S0; design-read amendments 1-5, 16-17 and the 2026-12-11 ruling.

## Claims
1. `platform.ledger_posting_coverage(company, release, fence, epoch, from, to, seek, pageSize)` counts every issued record of every
   open-item declaration in the active release (operation catalog + storage plan, by canonical ID; names no entity), per currency
   and reason: `posted`, `zeroTotal` (shown, never missing), and the missing four `noDisposition`, `undeclared`, `booksNotStarted`,
   `voidNotReversed`. Each record takes exactly one reason. A posted or zero-total document is never counted as missing.
2. An issued record with no issue disposition at all (import, restore, a writer bypassing the core) is counted (design red a);
   archiving does not remove a record from the count.
3. Only the asked company's records are read; another company's never count (design red b).
4. A void record stays in the period of its document; void after the window does not remove it (design red c). A record counts
   in the period of its document date (or issue day) and no other; a record with neither counts in every period.
5. Amendment 2: a posted issue whose void has no reversing entry counts as `voidNotReversed`; a reversed void does not.
6. Amendment 5: a document in another currency is counted under its own currency; no currency is dropped or filtered. A stored
   value that is not three capital letters is counted under currency `null`, never turning the answer `unavailable`.
7. Amendment 5: past its 10 000-candidate budget the read answers `{"kind":"narrow"}`; it never returns a partial count. The
   budget counts the asked window's candidates (undated ones included), so asking for less is always a smaller ask.
8. Amendment 4: totals answer only under the Books read grant (`ledger_report_access`, 0106). A drill-down row names a document
   (type, record, number, date) only to a reader who may read that type (`ledger_visible_source`); otherwise it is withheld and
   still counted. The check runs on the listed page only. Rows order and seek on (currency, sha256 of type:record): no
   withheld row and no cursor names a type, record or date.
9. Unmounted: no screen, report or assistant tool calls it. `readPostingCoverage` parses it; a malformed answer or cursor,
   or no calendar at an issue instant, is `unavailable`, never an error.

## Decisions
- Period: the document date when the release names one (the posting rule's date field); a type with no posting rule names none
  in the release, so its record falls in the business day its issue grant was consumed; a record with neither is counted in
  every period (never dropped). Written in the migration header.
- Archived issued records are counted (design §4 said "not archived"); 0106 `ledger_visible_source` withholds an archived
  record's identity from every reader, including one with the type's read grant (finding 7; filed below).
- Finding 5 deferred by the orchestrator ruling: a type with no posting rule is bucketed by issue day although its declaration
  may name `documentDateFieldId`; this departs from design §4 (filed below).
- Amendment 3 (one count; replace ACCT-STATEMENTS-1's inline `undeclared` count) belongs to the mount round; not on TRAIN-3.
- Amendment 1 (X35 onto main as a docs file) is the design packet's / orchestrator's; this packet cites the design branch.
- Amendment 16: no release, compiler or authored change; discovery subtests 48-50 measured 26 s, 29 s, 60 s (limit 90 s unchanged).
- Amendment 17 (inherited core controls on the shipped release) names S1/S2; S0 writes nothing and re-runs none.
- "Posted through T" (design §4.4) is not returned; `readInstant` is. ADR-0093 §6's snapshot rule lands with the mount.
- Line 4 uses the orchestrator's wording; `check-record-ci-tier` warns only (build mode `recordChecksReportOnly`).
- Test shard: postgres-64 (estimate 100 s; local 53 s after the fix round); shard sum 370 s within the 480 s budget.

## Controls
`test/evidence/ACCT-DOC-COVERAGE.expected-red.json`, eighteen entries (claims renumbered to this record, finding 8), all
reproduced with `test/helpers/expected-red.mjs run` on 3d715c4b (exact kill sets, messages bound, bound $n kept referenced):
- coverage-zero-not-missing -> 1 · coverage-no-disposition, coverage-archived-counted -> 2 · coverage-company-wall -> 3
- coverage-void-kept, coverage-undated-every-period, coverage-window-applied -> 4 · coverage-void-not-reversed -> 5
- coverage-other-currency, coverage-unrecognised-currency -> 6 · coverage-narrow-not-partial, coverage-window-before-budget -> 7
- coverage-books-grant, coverage-rows-withheld, coverage-withheld-seek -> 8
- coverage-no-calendar, coverage-malformed-cursor, coverage-malformed-answer (unit) -> 9
Design control (e), the name-law guard: `test/architecture/module-press-law.test.ts` green over 0141.

## Gates
Fix round: typecheck, `eslint .`, `prettier --check .` green. `test:unit` 1545/1545 green (after `git fetch --unshallow`; the shallow clone fails 21 `git show` tests as before). PostgreSQL (sandbox recipe):
`test/postgres/ledger-posting-coverage.test.ts` 16/16. `node scripts/regen-shared.mjs` (new unit file listed; CLASSIFIED
702 -> 709). `db/schema.snapshot.json`: regenerated locally, only the 0141 definition kept (the local collation again reorders one unrelated overload pair; the CI snapshot job is the arbiter). Fresh-tenant replay snapshot unchanged. Full CI not dispatched (rides a train).

## Test it yourself
```bash
mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-posting-coverage.test.ts   # 16 pass, about a minute
PATH=/tmp/fakebin:$PATH node test/helpers/expected-red.mjs run --manifest test/evidence/ACCT-DOC-COVERAGE.expected-red.json
```
Expected: the first subtest issues a credit note with no posting rule (counted once, reason `undeclared`), a fee note with a
posting rule (not counted) and a zero receipt (shown as `zeroTotal`, not missing); the runner prints eighteen `MUTATION_RED` lines.

## Filed
- The read is unmounted; statements, tax summary and close call it after S2 (amendment 10). Until S3 it cannot see built-in
  Sales/Purchasing documents (they are not declarations) — design §4.
- Mount round (finding 5): carry the declared document date on the catalog item and prefer it over the issue day.
- Mount round (finding 7): name an archived record to a reader holding its type's read grant (0106 requires `archived_at IS NULL`).
- Later performance packet: the scan is still per company and type; a date index would bound it.
- Mount round (ruling 13-14, TRAIN-7): more than 10 000 issued records with neither a document date nor an issue grant answer `narrow` for every window; salt the cursor hash with a per-tenant secret.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ACCT-DOC-COVERAGE","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"2fcdc1f118d6159ee2dc3523349f4887990e100c","changedPaths":["db/migrations/0147_ledger_posting_coverage.sql","db/schema.snapshot.json","package.json","packages/postgres-provider/src/ledger-posting-coverage.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/ACCT-DOC-COVERAGE.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/ledger-posting-coverage.test.ts","test/unit/ledger-posting-coverage.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/ledger-posting-coverage.ts","name":"readPostingCoverage"},{"path":"packages/postgres-provider/src/ledger-posting-coverage.ts","name":"POSTING_COVERAGE_MISSING_REASONS"}]}
```
