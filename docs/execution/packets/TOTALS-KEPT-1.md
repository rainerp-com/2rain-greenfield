# TOTALS-KEPT-1 — A total stays when a price rule, a booked unit's stock move or a receipt is added

Status: BUILT (joined by batch 260; full CI green there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51396513331
Branch `packet/TOTALS-KEPT-1` from `packet/BATCH-258` 18f22d472. No migration, permission, role, grant, change kind, dependency, reader rung or AI exception. Critical by content (a wrong total is money); no Critical path of AGENTS.md §4 is touched.

## Start
- **Existed:** `capability-inserts.ts` says for each engine which record types it makes. An `unknown` row puts every type of its module, and all that link to it, under the refusal of totals. Billing, the stock engine and the ledger were `unknown`.
- **Missing:** the proof of what they make. In the three-in-one company no rental, unit, job, goods receipt or line of them could be totalled.
- **Slice:** narrow only the rows proven from the executor and the LIVE body of each SQL function it calls; let the stage move a posting declares be seen; say in words what still stands in the way.
- **Follow-ups:** see the end. The first one an owner will notice.

## What each engine really makes (read, then observed on PostgreSQL)
| Engine | Makes | Moves a stage |
|---|---|---|
| Generate charges | its invoice and the invoice lines, only through `writeSuppliedDraft`; the rental is locked and read | no |
| Quote, publish prices | nothing (`billing_publish` writes two platform tables) | no |
| Owner's stock document: receive, take, send back, take back, and a unit's Hand over and Return | the stock engine's own books and holds; the kernel itself refuses any other table (`assertObservedWriteSetIsDerived`) | the one its posting declares; a unit's move none |
| The same, `return` | those, and it writes a quantity on its own lines, so it states its document too | as declared |
| Ledger and bank actions (24), and the ledger post of a document | nothing; every `ledger_apply_*` closure writes platform tables only | only the post, as declared |

**Left unknown, with the reason in the row:** the supplied stock commands; the supplied orders, receipts, shipments, bills and payments (they move stages their operations do not all declare; declaring them changes the shipped design's bytes); issue, apply, void, unapply (same reason; amounts owed stay refused in any case); custody without its declared bound; attachments, tax catalog, valuation, workflow, import and other rows no released action carries (not traced).

## Claims
1. A total binds on each of the three types and on a type it links to, and equals the rows counted by hand, also when both write at once on two connections.
2. Each of the three makes no record it does not state (row census before and after each press).
3. What an engine makes stays refused: invoices, slips, returns, amounts owed, stock books. ADR-0094's obligation is not weakened.
4. A total by STAGE over a type a posting moves is refused by name: "Receive stock" takes no parent lock. This was hidden behind `unknown` before; `aggregateStageField` now reads `documentPosting.state`, the move the posting already declares, so no design changes its bytes.
5. The refusal names the action and what to do. An approval on a type that takes stock is refused on the form in words (compile keeps the code and says the way out). With a price rule in the design, a refusal about counting now blames counting.

**Reader 175 not taken.** The compiled total has the same shape and the same locks as any other; an older runtime reads it right. An older compiler refuses it aloud.

## Which pairs of BLOCK-GAPS-1 change
- Records + totals, Links + totals, Lines + totals: the limit "not where a price rule, a unit's stock move or a receipt works" goes; it stays for invoices and what an engine drafts.
- Price rules + totals: the record can now total its lines; still no price rule reads a total.
- Stock by lines + totals: the lines of a receipt can be totalled. Stages + totals: new limit, not by a stage a posting moves.
- Stock by lines + approvals, and count + price rules: the refusal now has a sentence.

## Controls (`test/evidence/TOTALS-KEPT-1.expected-red.json`), all red and restored here
`totals-kept-generate-makes-invoice`, `-generate-needs-plan`, `-receipt-states-books`, `-unit-move-states-books`, `-return-writes-lines`, `-supplied-stock-unknown`, `-posted-stage-seen`, `-ledger-undeclared-unknown`. A unit test also puts an unclassified writer on each of the three types and is refused.

## Gates (Node 22.22.2)
- PostgreSQL, each run here: `totals-kept` 1/0 (all three engines, five totals, three double writes; about 420 s, database 120 MB at the end); `fab-gaps-3-s1` 2/0; `filtered-aggregates` 6/0.
- Unit: `totals-kept` 10/0, with the three others that test this file 40/0; the 39 unit and compiler files that use the touched functions 848/0 (before the last small rearrangement of `aggregateStageField`, which the 40 and the journey were run after).
- Architecture: 62/1. The one, `repository-hygiene` "matrix lock and legacy-process waits", needs real Docker and fails on the untouched base 18f22d472 too.
- Typecheck, eslint, prettier, `regen-shared --check`: clean. `expected-red validate`: 5,563 entries live. The older `fab3-f2-capability-move-named` and `fab3-f1-default-module-wide` red and restored again.
- **Red first:** the same design and test on the base's product code: all five totals refused ("records the server writes itself"); on this branch all five bind.

## Not verified
Full CI. "Two people" are two pages of the owner on two connections, not two sign-ins. Send back and take back rest on the kernel's own check and the reading, not on a run here.

## Decisions
- The stage a posting moves is read from its posting, not added to `effect.transitions`: old designs keep their bytes and are covered too.
- The refusal kept its first sentence; two unit tests that compare it whole now expect the added one.
- `closeReturnedLines` writes a return's own lines, so `return` states them: else a stored value over them could go stale.

## Follow-ups
- **A total is worked out but not shown on a record page that has its own arrangement** (any type with lines, links or actions): no change kind places it there. Older than this packet; `placeTotals` in the test does it by hand. It decides whether an owner sees the total at all.
- Records that link to something a known engine makes are still refused (the relation closure); could be narrowed where the row is known.
- Issue and void, and the supplied order commands, should declare their moves.
- `capability writer ... posting seat` (`progress.ts`) is still a builder's sentence.

## Test it yourself
1. Customize: on Goods receipts ask the assistant for "the total of Received of its lines, as Received in all"; on Purchase orders "how many Goods receipts, as Arrivals". Before, both were refused; now the draft publishes.
2. Ask on Purchase orders for "how many Goods receipts in stage Received": it is refused and names "Receive stock".
3. On Jobs (its lines take stock at every step), Customize, approval of Open: the form says to choose the steps where Take works first.
