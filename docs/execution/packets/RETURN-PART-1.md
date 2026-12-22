# RETURN-PART-1 — put back part of a slip: the kernel and the readers (slices 1 and 2)

Status: PARTIAL (slices 1 and 2 built and pushed; the last controls and neighbour suites are still running in the lane)
CI tier: pending
Branch `packet/RETURN-PART-1` from `origin/packet/BATCH-252` 92c6860c8, joined with its 0cf8313d3. Design: `origin/claude/design-RETURN-PART-1`. Critical: the posting kernel and one migration. Provisional numbers: migration `0227_document_stock_part_return` (0226 is taken), reader rung 144, test shards 196 to 199. No table, role, permission, table grant or EXECUTE grant; the new functions are revoked from PUBLIC and both runtime roles.

**HARD RULE FOR THE JOIN: nothing may publish `documentStock/v7` before slice 2 is joined.** Customize does not write it; only test fixtures do.

**Exists.** A slip comes back whole or not at all: one return per posting and per movement (0100, 0104), an exact copy of its journal (0224), and readers that ask "is there a return?".
**Missing.** Bringing back 2 of 7: at what cost, on which accounts, and every reader counting 2.
**Slice.** A return with its own lines (v7), one database rule for every return, one cents formula, a journal of its own; then every reader on this base counts the quantity. No button yet (slice 3).

## Claims
1. Whatever the version or the writer, what is back of a movement never exceeds what went out. The database locks the original row, then sums; an older snapshot is refused.
2. A part comes back at the cost it went out at; the parts add up to the cent. The executor computes it, the database computes it again and refuses a difference.
3. The journal debits stock and credits cost of sales on the accounts and the record of the original entry; it never touches the receipt clearing account.
4. Zero, negative, too much, another slip's line and the same line twice are refused in words, never trimmed. No lines means everything still out.
5. A retry answers with what that return posted, also after a later return.
6. With the books closed or an account inactive, that part waits alone and releases its own cents. An archived job refuses it.
7. The receipt under parts still out cannot be reversed. The job page keeps counting them, and the job keeps their cost.
8. Planning demand, a line's shipped figure, the next Take and the hold's position count the quantity. Answers for whole returns (v3) are unchanged.
9. The stock check names a movement whose returned cents are not its share.

## Owner may change (rulings taken by the orchestrator)
- **O1.** Designs already published keep whole-slip returns; nothing is upgraded automatically.
- **O2.** Nothing is credited automatically when billed goods come back; that stays with the owner.
- The variance ledger role is untouched: a returned part goes back to the accounts of the original entry.

## Controls (`test/evidence/RETURN-PART-1.expected-red.json`, 14)
Red and restored so far: `return-part-last-cent`, `-old-cost`, `-over-issued`, `-race`, `-job-count`, `-replay`, `-receipt-in-use`. Still running: `-demand`, `-whole-unchanged`, `-not-a-receipt`, `-job-cost`, `-other-slip`, `-held-release`, `-slip-line`.

## Older controls moved, none dropped
45 entries whose function or line moved now name it in 0227 or in its new wording; the mutation is the same. Changed by meaning: `x9-valued-unique` (now the sum rule), `cos2-put-back-not-counted`, `document-books-retire`, `line-returned`, `x9-valued-mirror` (names two more tests it kills). For the orchestrator to run: every entry `git diff origin/packet/BATCH-252 -- test/evidence` shows.

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
Green: typecheck; `regen-shared --check`; expected-red validate; 117 neighbour unit tests; `document-stock-part-return` 10/10, `-part-return-books` 10/10, `-part-return-rule` 7/7, `line-stock-part-return` 4/4. Neighbour PostgreSQL suites and the replay schema snapshot are still running.

## Not verified
Full CI. Any screen: nothing here can be clicked. Speed of the sum on an item with very many returns (there is an index; not measured). The hold's own suite with a v7 design: its position uses the same SQL as Take, which is tested. TAKE-QUANTITY-1's "Put back" column and BILL-TAKEN-1's `stock_line_out` are not on this base.

## Test it yourself
```
export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/document-stock-part-return.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/line-stock-part-return.test.ts
```
In plain terms: the first takes 3 pieces that cost 10.00 and brings them back one at a time: 3.33, 3.34, 3.33, and the stock books agree after each. The second orders 6, takes 6, brings 2 back, and reads that 2 are needed again. There is nothing to click yet.

## Decisions (one line each)
1. The return line's parent is called `relation`, as in every other posting, so the existing freeze of posted lines covers it.
2. The database function for "returned so far" states the quantity only; cents follow from the formula, checked at every posting.
3. A return line may not keep more decimals than the slip line (refused at compile): otherwise a rest could never be brought back.
4. An archived job keeps today's sentence ("Restore the record or ask for access to it, then try again"), which already says what to do.
5. One new refusal code, `INVENTORY_DOCUMENT_RETURN_QUANTITY`, listed in `apps/web/src/plain-refusals.ts` so its sentence reaches the page.
6. `line-stock-draft.ts`: only what Take counts changed; its Put back still serves whole returns.

## For slice 3
`test/helpers/part-return-design.ts` shows the design Customize must write: a line table on the return (it needs a text field), a required link to the slip line, the pages under the record's workspace, then the v7 binding. Join: count parts in `line-stock-position-read.ts` (`slipLineBackSql` in `line-stock-guard.ts` gives both columns); a bill needs no change, since a return's stock fact names the slip line.
