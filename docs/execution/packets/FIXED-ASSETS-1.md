# FIXED-ASSETS-1 — Fixed assets and straight-line depreciation on the shared journal

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/FIXED-ASSETS-1` from `claude/batch-240` at `3071170a5`. Migration `0184_fixed_asset_register.sql` (next free number; renumber at merge). Critical path touched: `db/migrations/**`.
Merge: only after owner approves the rulings below

## Scope (today, missing, this slice)

- Exists: core role `fixed_asset` (`0071_ledger_journal_core.sql`); THE writer `ledger_write_entry` (one entry per transaction, closed-books refusal, balance trigger, origin claims; latest body `0155`); explicit permissions read from published roles by `ledger_may` (`0157`); half-even nowhere.
- Missing: any asset register, schedule, depreciation run, reversal or disposal.
- Built: `platform.fixed_asset_register/preview/depreciate/reverse_depreciation/dispose/read` (SQL, all through the writer), canonical arithmetic `packages/canonical-model/src/fixed-asset-depreciation.ts`, provider service `packages/postgres-provider/src/fixed-asset-service.ts` (preview, then one transaction per asset).
- Any owner-built record (entity ID + record ID; no type named) becomes an asset against a cost line that is already posted to a fixed-asset account (bill line, cash purchase, opening entry). Registration posts nothing: no double counting; one line can be one asset only.
- Not built (follow-ups, one line each):
  - FIXED-ASSETS-2 gateway operations: declare the actions as ledger capabilities in the release so a published role grants them and the trust plane writes audit rows (today: attribution columns only).
  - FIXED-ASSETS-3 Customize and AI drafter: widen the existing ledger-dimension declaration with a "depreciable" flag and draft it from both paths; validate the record is live in the release.
  - FIXED-ASSETS-4 declining balance method; split one cost line across several assets.
  - FIXED-ASSETS-5 sale of an asset through a customer invoice; a void of the capitalized bill must retire the asset (not blocked today).

## Rulings for the owner

1. Accumulated depreciation account: recommended, a normal "fixed asset" account that carries a credit balance (no new account type); rejected for now, a new "accumulated depreciation" account type, which needs a ratified ledger role (ADR-0093 door 2).
2. First month: recommended, a full month's depreciation in the month the asset is placed in service; rejected, start the next month or prorate by days.
3. Disposal month: recommended, no depreciation in the month of disposal and every earlier month must be posted first; rejected, a full or partial month at disposal.
4. Undoing a month: recommended, the reversing entry is dated the same day as the original and is refused if that month is closed (reopen first); rejected, post the reversal in the current open month.
5. Missed months: recommended, a run posts only the month asked and shows assets that are behind; rejected, automatic catch-up of every missed month.
6. Sale proceeds: recommended, the person picks a cash or other asset account for the money received; rejected for now, requiring a customer invoice (follow-up 5).
7. Gain or loss: recommended, one chosen income or expense account takes both (credit = gain, debit = loss); rejected, two separate accounts.
8. Rounding (from the brief): each month is rounded half-even, the last month takes the remainder, and tiny amounts post zero months rather than overshoot.
No tax treatment and no variance role are chosen.

## Claims

1. Every posting is one balanced entry through `ledger_write_entry`, company-scoped, refused in a closed period, never edited: a reversal is the writer's exact mirror.
2. One live depreciation per asset and period (`fixed_asset_depreciations_live`); a repeat or a concurrent duplicate returns the first entry.
3. Periods post in order at the recomputed, previewed amount; never past cost minus residual; the last period makes the total exactly cost minus residual.
4. Disposal removes the whole cost and every live (never reversed) unit of accumulated depreciation.
5. Each action needs its own explicit permission (`assets_configure`, `assets_depreciate`, `assets_dispose` on `northstar.ledger:capability.fixed_assets`) that a published role grants for the company.

## Controls

`test/evidence/fixed-assets-1.expected-red.json`, all killed by `test/postgres/fixed-assets.test.ts`: `fa-period-once` (claim 2), `fa-never-below-residual` and `fa-total-exact` (claim 3), `fa-disposal-clears` (4), `fa-cost-line-company` (1, company), `fa-explicit-permission` (5).

## Decisions

- New permission IDs (the brief requires an explicit permission); granted by no shipped role.
- Depreciation, reversal and disposal entries use the writer's `posting` kind with fixed-asset rule IDs; no writer change.
- Schema snapshot: additions only, applied as a patch because local collation reorders 8 unrelated lines; CI verifies.

## Gates

CI tier: pending full
Lane gates and counts: see the final lane message. Local `test/postgres/migrations.test.ts` reds 3 snapshot checks on this machine's collation, identically on the base.

## Test it yourself

With PostgreSQL available (`scripts/dev/fake-docker.sh` on PATH as `docker`):

```
node --import tsx --test test/unit/fixed-asset-depreciation.test.ts
node --import tsx --test test/postgres/fixed-assets.test.ts
node test/helpers/expected-red.mjs run --manifest test/evidence/fixed-assets-1.expected-red.json
```

In plain terms: buy a 1,000.00 machine (the purchase is posted as usual), register it with a 3-month life. Preview March: 333.33 due. Post it; posting again changes nothing. April 333.33, May 333.34; the machine's book value is now 0. Undo May: an exact opposite entry appears and May can be posted again. A second machine is sold for 900.00 after two months of 100.00: the entry removes 1,200.00 cost and 200.00 depreciation and books a 100.00 loss.
