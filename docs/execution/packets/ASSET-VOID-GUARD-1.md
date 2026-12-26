# ASSET-VOID-GUARD-1 — The bill of an asset that was sold or scrapped is not voided

Status: BUILDING
CI tier: pending full
Branch `packet/ASSET-VOID-GUARD-1` from `packet/BATCH-274` e581dd90f. Critical: one migration, `0344_asset_void_guard` (0327 in the lane). No question for the owner: no new role, permission, ledger role, account or tax rule.

## What is wrong today
A van bought for 1,200.00 on Fixed asset, registered, then scrapped: the account holds 0.00. The bill is then voided, the cost leaves a second time and the account stands at -1,200.00. The guard on that void (0212) asks only for assets still in service, and its words even advise to dispose of the asset first.

## What exists and is reused
- `fixed_asset_source_guard`, the trigger before every journal entry (0191, 0206, 0211, last text 0212). It already finds the entry that a void, a scheduled reversal, a posting rule's reverse and an intercompany reversal undo, and takes `fixed_asset_source_lock`, the register's lock.
- `ledger_may` with the two permissions that `fixed_asset_read` asks for the register.

## What is new (built)
1. **The guard refuses while any asset registered from the entry is not withdrawn**, a disposed one included. One condition goes; the lock and the search stay.
2. **Words.** In service: withdraw the asset first (its posted months reversed before that). Disposed: its cost has left the books already, so the bookkeeper corrects with a journal entry; withdrawing is never advised. The number stands there only for who may read the register in that company. New refusal name `fixedAsset.sourceDisposed` beside `fixedAsset.sourceCapitalized`.
3. **The words reach the person**: the void of a bill, an intercompany reversal, a posting rule's reverse, a reversal by hand. Today the first two end in a general failure.
4. **A journal entry that waits for its own reversal is not put in service** (`fixed_asset_register`, last text 0206). Without this the reversal would be refused for ever after a disposal and the month could never be closed.

## Every way the cost can leave twice
| Way | Answer |
|---|---|
| Void of the bill after disposal | cured here |
| Bill with several lines: one asset withdrawn, one disposed | cured here (any asset that is not withdrawn holds the entry) |
| Reversing the journal entry of the bill | cannot happen: only a manual journal has a reversal (0154); the guard would refuse it too |
| Typed journal entry with a reversal date | cured here, at the register and at the reversal; without such a date it has no reversal (`ledger.reversalUnscheduled`) |
| Intercompany reversal after disposal | cured here (tested) |
| Posting rule's reverse after disposal | cured here, the same guard and the same condition; tested in service only |
| A disposal and a void at the same moment | the void is refused: an asset is registered before it is disposed of. A void beside a registration waits for it (`fixed_asset_source_lock`) |
| Opening bill taken back | cannot happen: its entry is on opening balance equity, never on a fixed asset account |
| Supplier credit line by line | refused already in CREDIT-LINE-ACCOUNT-1; not built here |
| The cost moved into stock (0261) | cannot happen: takes expense lines only |
| Months of a prepaid cost (0294) | cannot happen: go to expense accounts only |
| Partly disposed asset | cannot happen: a disposal takes the whole cost |
| Disposal undone afterwards | cannot happen: a disposal is set once (`fixed_asset_guard`), its entry has no reversal |

## Changes
- 0344: `fixed_asset_source_guard` (last text 0212), `platform.fixed_asset_register` (last text 0206). No table, grant or new function.
- `reversal-words.ts` (`assetSourceRefusal`; fixed words for a stored reason, which is cut at 200 signs), `open-item-capability-executor.ts`, `ledger-capability-executor.ts`, `posting-rule-step.ts`; the guarantees file.
- Two older tests said "once disposed, it may be undone" (`fixed-assets`, `intercompany-reversal-asset`): that was the fault, they now ask for the refusal.
- Shard 592. `db/schema.snapshot.json`: only the two functions; `attest_booking_approval` keeps the committed order.

## Controls, all run red and restored in the sandbox at a8643fb93
- New: `avg-disposed-holds-its-bill` (money), `avg-number-needs-the-register` (permissions), `avg-reversal-due-not-in-service` (money).
- Older, pointed at 0344: `icra-reversal-refused`, `icra-race-guard-lock`, `icra-race-register-lock`, `prs2-asset-guard-rule-mirror`, `fa-source-void-guard`, `fa-accumulated-not-cost`.

## Gates (sandbox, Node 22.24.0, PostgreSQL 16)
@@GATES@@

## Filed
- **For the orchestrator:** the words name a journal entry, as the brief asks. A typed journal entry cannot touch what is owed to a supplier, so when the bill itself was wrong, what is owed is lowered by a supplier credit on another account than the asset's. One more sentence could say so.
- A typed supplier credit whose ONE account is the asset account is not tied to a bill or an asset, so it can still lower that account beside the register, like a journal entry by hand.
- The void's review does not say it yet; the refusal comes at the confirmation, with nothing written.
- A refused reversal by hand is told in fixed words without the asset's number.

## Test it yourself
1. `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`, then `node --import tsx --test test/postgres/asset-void-guard.test.ts` (about 80 seconds).
2. By hand: a bill of 1,200.00 on Fixed asset; "Put asset in service"; "Dispose of asset" with no proceeds. Void the bill: it is refused, names asset #1 and the way out, and account 1500 stays at 0.00.
3. The same without the disposal: the words say to withdraw the asset. Withdraw it, void the bill: every account is back at 0.00.
