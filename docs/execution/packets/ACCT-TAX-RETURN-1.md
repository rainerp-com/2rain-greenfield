# ACCT-TAX-RETURN-1 — GST and PST return summary for one company and period, tied to the ledger tax accounts

Status: AMENDED (built; full CI rides an integration train; Critical review owed)
CI tier: full (pending)

Branch `packet/ACCT-TAX-RETURN-1` from `origin/main` `aae9fe1a0`. Critical: `db/migrations/0138_ledger_tax_return.sql` (provisional number; renumbered at integration). Read only: no filing, no posting, no journal writer touched. Brief: `docs/execution/audits/ACCOUNTING-STATUS.md` §2 on `packet/ACCOUNTING-STATUS-1`.

## Claims
1. `platform.ledger_tax_return(company, release, fence, epoch, from, to)` returns, per currency and GST registration (an `unregistered` bucket kept), CRA GST34 lines 101, 103, 104, 105, 106, 107, 108, 109 from the frozen tax evidence; 104 and 107 are always 0 (no adjustments are recorded).
2. A separate PST summary per provincial component (BC PST, SK PST, MB RST) and registration bucket: taxable sales, exempt sales, tax collected, tax paid on purchases (non-recoverable).
3. Every figure is an exact decimal to the cent; the TypeScript reader never turns an amount into a float.
4. The tie-out shows each component's evidence figure beside the period movement of the ledger tax lines (`tax_payable` credits net, `tax_recoverable` debits net) and the difference; with every document posted the difference is 0.00.
5. Tax-account lines with no component (manual or opening entries) are listed apart; taxed documents with no journal entry are counted (`coverage`).
6. Drill-down lists every issue and withdrawal behind the figures (day, tax point, signed amounts, components, entry number); a source identity shows only through its own released read, else it is withheld and still counted.
7. Visible only with journal read on the company AND the released bookkeeping report permission (resolved from the journal inquiry's binding, never by name) on the company master.
8. Never across companies or tenants: every read is keyed by the company and the trusted tenant and environment.
9. A void counts, reversed, in the period of its reversing journal entry; a later void never changes an earlier period.

## Design read applied (`docs/execution/reviews/ACCOUNTING-STATUS-1-design-read.md`)
- 5. Coverage: `documentsWithoutEntry` and `withdrawalsWithoutEntry`; `readInstant` and `entryCounter` carry the "Posted through" instant. **STOP for the orchestrator:** built-in Sales and Purchasing documents write no tax evidence and no disposition, so they are absent from this return and cannot be counted generically from the tax read. Ruled 2026-12-11 (`docs/execution/reviews/ACCT-TAX-RETURN-1-stop-ruling.md`): the count is one shared Books piece built with ACCT-STATEMENTS-1; no mount until it covers documents that write no disposition; built-in posting gets its own design packet; this packet stays out of trains until its Critical review and follow-up round.
- 6. Named "GST and PST return summary"; return lines are a label map (`GST_RETURN_LINES`); HST is any federal-jurisdiction component a tenant adds.
- 7. Unregistered bucket kept per jurisdiction; taxable and exempt base shown; recoverable (line 106) and non-recoverable input tax shown separately.
- 8. Withdrawals dated by the reversing entry (fallback: later of tax point and the company business day of `withdrawn_at`); red `tax-return-void-period`.
- 16. Module: Books. Not mounted in the released app in this slice, so no `builder.ts`/app JSON edit collides with ACCT-STATEMENTS-1; mount follows statements (ruling 2026-12-11).
- 17. No new operation. When mounted, the read is available to the assistant under the same grant as a person.

## Decisions
- No released query or screen yet: the orchestrator ruling has tax return adopt the generic report form statements builds; this slice ships the SQL read and its typed reader.
- Self-assessed PST is returned as `null`: tax evidence on main has no self-assessment fact. Filed below.
- An issue counts on its tax point; the ledger dates the entry on the document date. A declared tax point in another period shows as a tie-out difference, by design.
- Reuses `ledger_report_access`, `ledger_may`, `ledger_visible_source`; no existing function changed.
- Schema snapshot: only the three `ledger_tax_return` entries added; local regeneration also reordered an overloaded `attest_booking_approval` (local collation), not taken. Fresh-tenant snapshot unchanged.

## Controls (`test/evidence/ACCT-TAX-RETURN-1.expected-red.json`)
- `tax-return-permission` (claim 7): journal read alone opens the return → killed by "the report permission and the company grant are both required".
- `tax-return-company` (claim 8): drop the company predicate on the evidence → 3 kills (lines, tie-out, coverage).
- `tax-return-gl-tie` (claim 4): ledger side stops netting debits against credits → 3 kills (tie-out, December reversal, unposted flag).
- `tax-return-void-period` (claim 9): withdrawal dated on its tax point → 2 kills ("a later void rewrote October").

## Gates (local, sandbox recipe, PostgreSQL 16)
- `test/postgres/ledger-tax-return.test.ts`: 6 pass (73 s). Expected-red `run`: 4 reproduced red, killed exactly as declared, restored green.
- `typecheck`, `eslint`, `prettier --check` on changed files: clean. `test/unit/ledger-tax-return.test.ts`: 3 pass.
- `test:unit`: the only failures were the shallow clone (`git show` of old commits) and the not-yet-committed tree; after fetching those commits and committing, every failing file re-ran green (206 pass).
- Architecture: `expected-red-live-target` 13 pass after moving `CLASSIFIED` 680 → 684 (shared pin; parallel lanes bump it too, resolve by sum at integration); `repository-hygiene`, `ledger-journal-core`, `module-press-law`, `renumber`, `test-reachability` pass except one test needing `docker ps`; the harness kill/SIGINT/SIGTERM tests in `dependency-boundaries` fail under the fake-docker shim. Both environment only.
- `scripts/check-records.sh`: exit 0; one build-mode warning, the dictated `CI tier: full (pending)` wording.
- Full CI not dispatched (instruction); it rides the integration train.

## Test it yourself
1. Sandbox recipe, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-tax-return.test.ts` — 6 passing.
2. What it shows: October for a BC company with an invoice (100.00 + GST 5.00 + PST 7.00), a credit note (20.00), a supplier bill (200.00, GST 10.00 recoverable, PST 14.00) and an unregistered SK sale (50.00): line 101 = 140.00, line 103 = 7.00, line 106 = 10.00, line 109 = -3.00; BC PST collected 5.60, paid 14.00; SK PST 3.00 unregistered; every tie-out difference 0.00.
3. A December void of an October invoice leaves October unchanged and shows -0.50 GST in December. An unposted invoice shows a 1.50 difference and coverage 1; a manual 0.25 entry to GST payable appears under unattributed.
4. A reader without the bookkeeping report permission, or reading the second company, gets nothing.

## Filed
- Self-assessed PST (BC, SK, MB) needs a recorded fact on supplier documents; none exists on main.
- Mount as a Books report on the generic report form after ACCT-STATEMENTS-1; label `readInstant` "Posted through".

```record-claim
{
  "schemaVersion":"northstar.record-claim/v1","packet":"ACCT-TAX-RETURN-1","base":"aae9fe1a0a0672ab15b5ce8ef6e9083a921346d9","head":"e0ed31be33b5eb000a9f57a09b298b224f891121",
  "changedPaths":[
    "db/migrations/0138_ledger_tax_return.sql","db/schema.snapshot.json","package.json","packages/postgres-provider/src/ledger-tax-return-read.ts",
    "test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/ACCT-TAX-RETURN-1.expected-red.json","test/helpers/reachability-producers.ts",
    "test/postgres/ledger-tax-return.test.ts","test/unit/ledger-tax-return.test.ts"
  ],
  "symbols":[{"path":"packages/postgres-provider/src/ledger-tax-return-read.ts","name":"taxReturnFigures"}]
}
```
