# ACCT-TAX-RETURN-1 — GST and PST return summary for one company and period, tied to the ledger tax accounts

Status: AMENDED (fix round 1; confirm read owed; mount + coverage count owed per stop ruling)
CI tier: full (pending)

Branch `packet/ACCT-TAX-RETURN-1` from `origin/main` `aae9fe1a0`. Critical: `db/migrations/0138_ledger_tax_return.sql` (provisional number). Read only: no filing, no posting, no journal writer touched. Brief: `ACCOUNTING-STATUS.md` §2 on `packet/ACCOUNTING-STATUS-1`. Stop ruling: `docs/execution/reviews/ACCT-TAX-RETURN-1-stop-ruling.md`.

## Claims
1. `platform.ledger_tax_return(company, release, fence, epoch, from, to)` returns, per currency and GST registration (an `unregistered` bucket kept), CRA GST34 lines 101, 103-109 from the frozen tax evidence; 104 and 107 are always 0.00.
2. A PST summary per provincial component (BC PST, SK PST, MB RST) and registration bucket: taxable and exempt sales, tax collected, tax paid on purchases (non-recoverable); self-assessed is `null` (not recorded).
3. Every figure is an exact decimal printed to at least the currency's minor unit; the reader never makes a float.
4. Tie-out per component and role: evidence, ledger, difference, timing (documents whose event and entry fall in different periods, listed one per row in `timing`) and unexplained; `taxReturnTies` is clean only when every unexplained is zero, coverage is zero and nothing is unattributed.
5. Tax-account lines with no component are listed apart; taxed documents and voids with no journal entry are counted (`coverage`).
6. Drill-down lists the period's events (first 500, `documentsOmitted` beyond) with day, tax point, entry day and number; a source identity shows only through its own released read (checked for listed rows only).
7. Visible only with journal read on the company AND the released bookkeeping report permission (resolved by binding) on the company master.
8. Never across companies or tenants: evidence and ledger reads are keyed by the company and the trusted tenant and environment.
9. A charge counts on its tax point; a credit note in the period it is issued (its entry date, else the business day of its assessment); a void, reversed, on the later of its issue day and its reversing entry's day (else the business day of the withdrawal). A later void or credit never changes an earlier period, and a counted issue never loses its void.
10. More than 20,000 events in the period answers `narrow`; the reader tells `refused`, `narrow` and a page apart (`taxReturnAnswer`).

## Fix round 1 (review `docs/execution/reviews/ACCT-TAX-RETURN-1-review.md`, orchestrator ruling)
- A1 credit note dated on issue: `7c85d58a`; test `fc68a1d1`; control `tax-return-credit-period` (`e100f4ce`, `de02ece5`). Accountant to confirm s. 232(3) before anyone files.
- A2 void never before its issue: `7c85d58a`; test `fc68a1d1`; control `tax-return-void-before-tax-point`.
- A3 timing vs unexplained, `entryDay` per document, `timing` list, claim 4 corrected: `7c85d58a`, scale fix `fc68a1d1`; control `tax-return-timing`.
- A4 cap counts the period's events: `7c85d58a`; edge test (20,000 page / 20,001 narrow, history ignored) `fc68a1d1`; control `tax-return-period-cap`.
- B5 `entry_kind='posting'` on the issue/void joins; B6 visibility for listed rows only; B9 bucket by the federal part's own registration (the catalog accepts a back-dated `effectiveFrom`, 0085): `7c85d58a`; B9 test `fc68a1d1`.
- B7 tests (unposted void, visible identity, exempt base, non-recoverable GST, federal fallback, MB RST, USD, narrow, documentsOmitted) and B8 (unregistered rows are input tax and zero-tax sales; no unregistered output): `fc68a1d1`.
- B10 `taxReturnAnswer` (refused / narrow / page; unknown shape throws); money via `tax_return_money`, so zero prints `0.00`: `7c85d58a`.
- B11 controls `tax-return-credit-sign`, `-recoverable-split`, `-ledger-company`: `e100f4ce`, `de02ece5`. Snapshot: `7733d20b`.

## Decisions
- No released query or screen yet: mount on the statements' generic report form and the shared coverage count stay in the later round (stop ruling).
- Rows are per currency, not converted; a GST34 is filed in CAD.
- Reuses `ledger_report_access`, `ledger_may`, `ledger_visible_source`; adds `north_star_internal.tax_return_money` (PUBLIC revoked). No existing function changed.
- Schema snapshot: only `tax_return_money` and its grant added; the local regeneration's `attest_booking_approval` reorder (collation) not taken. Fresh-tenant snapshot unchanged.
- No new test file, so nothing to register; `scripts/regen-shared.mjs` does not exist on this branch or `main`.

## Controls (`test/evidence/ACCT-TAX-RETURN-1.expected-red.json`, 11)
- `tax-return-permission` (7) 1 kill; `-company` (8) 3; `-gl-tie` (4) 5; `-void-period` (9) 3.
- `-credit-period` (9, A1) 2; `-void-before-tax-point` (9, A2) 1; `-timing` (4, A3) 1; `-period-cap` (10, A4) 1.
- `-credit-sign` (1) 4; `-recoverable-split` (1) 3; `-ledger-company` (8) 2.

## Gates (local, sandbox recipe, PostgreSQL 16)
- `test/postgres/ledger-tax-return.test.ts`: 12 subtests pass (90 s; suite estimate 75 -> 95 s, shard 57 at 395 of 480). Expected-red `run`: 11 reproduced red, killed exactly as declared, restored green (8 on `de02ece5`, 3 re-run on `7733d20b`).
- `typecheck`, `eslint` and `prettier --check` on changed files: clean. `test:unit`: 1418 pass, 0 fail.
- Architecture: `expected-red-live-target` pass after `CLASSIFIED` 684 -> 691 (shared pin; resolve by sum at integration); `repository-hygiene` pass except the `docker ps` matrix-lock test (fake-docker shim; environment only).
- Schema snapshot regenerated locally (138 migrations); fresh-tenant snapshot regenerated, unchanged. `scripts/check-records.sh`: exit 0; no claim finding for this packet; one build-mode warning, the dictated `CI tier: full (pending)` wording.
- Full CI not dispatched (instruction); no PR opened.

## Test it yourself
1. Sandbox recipe, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-tax-return.test.ts` — 12 subtests pass.
2. October (BC company): invoice 100.00 + GST 5.00 + PST 7.00; credit note 20.00 issued 10 Oct against it; bill 200.00 (GST 10.00 recoverable, PST 14.00); purchase 50.00 with SK PST 3.00 while unregistered in SK. Line 101 = 90.00, 103 = 4.50, 106 = 12.50, 109 = -8.00; BC PST collected 5.60, paid 14.00; SK paid 3.00 (unregistered); every tie-out row 0.00.
3. A December void of an October invoice leaves October unchanged and shows -0.50 GST in December. A November credit note declaring the 5 October tax point counts in November, not October.
4. An invoice posted 29 May with a 2 June tax point: May shows timing -1.00 and, with a 1.00 unposted May invoice, unexplained 1.00 (not clean); June shows timing 1.00, unexplained 0.00 (clean).
5. A reader without the bookkeeping report permission, or reading the second company, gets `refused`; 20,001 documents on two days answer `narrow`.

## Filed
- Self-assessed PST (BC, SK, MB) needs a recorded fact on supplier documents; none exists on main.
- Mount as a Books report on the generic report form after ACCT-STATEMENTS-1; label `readInstant` "Posted through"; screen says "not recorded" for self-assessed.

```record-claim
{
  "schemaVersion":"northstar.record-claim/v1","packet":"ACCT-TAX-RETURN-1","base":"aae9fe1a0a0672ab15b5ce8ef6e9083a921346d9","head":"7733d20bb91fca1d53c0c7ede51535b53c38815b",
  "changedPaths":[
    "db/migrations/0138_ledger_tax_return.sql","db/schema.snapshot.json","package.json","packages/postgres-provider/src/ledger-tax-return-read.ts",
    "test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/ACCT-TAX-RETURN-1.expected-red.json","test/helpers/reachability-producers.ts",
    "test/postgres/ledger-tax-return.test.ts","test/unit/ledger-tax-return.test.ts"
  ],
  "symbols":[{"path":"packages/postgres-provider/src/ledger-tax-return-read.ts","name":"taxReturnFigures"},{"path":"packages/postgres-provider/src/ledger-tax-return-read.ts","name":"taxReturnAnswer"}]
}
```
