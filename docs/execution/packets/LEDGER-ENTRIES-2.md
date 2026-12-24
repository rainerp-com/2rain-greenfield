# LEDGER-ENTRIES-2 — one press that takes back a press with two entries

Status: BUILT (joined by batch 264; its full CI run is named there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51490789579
Lane 2026-12-23, `packet/LEDGER-ENTRIES-2` from `packet/LEDGER-ENTRIES-1`. Tier: Critical (the posting kernel). Migration 0273, no reader. No account, tax, screen or Customize choice. One EXECUTE for the runtime login, on `platform.ledger_plan_mirrors`: it takes locks and gives no right. Used by at least two trades: a rental company that takes back "unit lost and billed", a repair shop that takes back "parts taken and job invoiced".

## What it does
A unit left at 9,400.00 and an invoice of 11,300.00 was issued in one press. One later press voids the invoice, which keeps its number, and puts the unit back at 9,400.00: two opposite entries, dated the day of that press, or nothing. The door is `planJournalMirrors` in `entry-plan.ts`; its header says what to lock first and what to call after. Nobody calls it yet. `test/helpers/mirror-undo-world.ts` is the whole press and can be copied.

## Locks, all before the first entry
| step | what | how |
|---|---|---|
| caller | stock identity keys; the customer's key; the records in the one order of 0056 | waits |
| door 1 | invoice row; customer's key; its supplied lines; its recognition rows; the place; the stock keys | asks: held, or free, or "try again" at once |
| door 2 | number series; the original entries by ID; items by ID, with the part a merged one leads to; the stock period; the books | waits, at most four seconds |
Void by hand takes the supplied lines before the customer's key, so door 1 may not wait. Behind the counter a void also takes the keys of its asset source (0212) and bank receipt (0199), as alone: whoever has them waits for no books row. Void takes no number and no key of an order line (0262); the series is held because the brief lists it. The lock on an original protects no figure (entries never change); it makes two undos of one entry follow each other.

## Claims
1. Every figure of the example, both orders of the two undos (U1, U2). The same press twice, two people at once: each entry is mirrored once (U2, U6).
2. A plan of undos accepts those it names, of their own document, and no other entry; a plan of new entries and one of undos refuse each other (K5).
3. Two POSTED undos of one day, or nothing (U0, U4). An inactive stock account or a closed today refuses the press before anything is written (U5, U9); confirmed alone the put-back is held, as before.
4. A payment, a credit, a void in between: the words of the single undo (U5, U8).
5. A slip whose entry was held and later released is undone like any other; still held, it is refused by its own put-back (U11).
6. Each lock class: K1, K2, K6. After its plan the undo waits for nobody (K3). Beside a payment, a credit, a void, a void of a credit, Issue, a slip and a transfer nothing is half done and the database ends nobody (R1 to R7).
7. Without the door everything is as it was: two undos are refused (U3), and each alone writes the same lines (U7).

## Decisions
- The caller names documents, not entries; the database finds the entry of each. Entries are counted: with fewer than two there is no plan and nothing is held.
- A document undone already is no reason for the plan to speak: its operation refuses it. The very put-back that was confirmed by hand answers "done" when it is pressed again, as today; then the press voids the invoice and nothing is mirrored twice (U8).
- 0273 replaces only the check function; `ledger_write_entry`, `ledger_plan_entries` and the two undos are not restated. Five controls of LEDGER-ENTRIES-1 follow that function into 0273.
- `mirrorRefusalSentence` holds the sentences for what the plan refuses; the caller shows them.

## Listed
- An undo that comes after another movement of the same item must be given the moment of the press again and be reviewed again (`INVENTORY_DOCUMENT_COST_ORDER`), as the put-back alone (R6).
- Not planned, refused as before: a credit note, a receipt, a supplier's bill, a part return, a carry-in, more than one company.
- A press exactly at midnight whose two entries fall on two days is refused and can be pressed again.
- A list of steps does not reach the door: it has no step that voids or puts back.

## Gates
In the sandbox, Node 22.22.2, PostgreSQL 16 with `en_US.UTF-8`: typecheck, eslint and prettier on touched files, `regen-shared --check`, `check:schema`, `pack-postgres-shards --check` (301 shards, as before; ten other files moved between shards).
- New: `mirror-undo` 12 of 12, `mirror-undo-locks` 30 of 30, `mirror-refusal` (unit) 2 of 2.
- Around it: `ledger-entry-plans` 10, `step-posting-locks` 26, `-books` 9, `-words` 9, `step-posting` 7, `-approval` 5, `ledger-intercompany` 11, `migrations` 10, `document-stock-part-return-books` 10: all pass. 125 unit tests of steps and the ledger pass (one file was ended by the sandbox's memory limit and passed when run again).
- Again after merging LEDGER-ENTRIES-1 da23844ff (with batch 263), at cf98e282d: both new files, `step-posting-locks`, `-books`, `ledger-entry-plans`, typecheck, `check:schema`, the static check of all controls. The other files above and the red runs are from before that merge.
- An app that has not added it: nothing in the compiler, Customize, the canonical model or the pages changed; `check:app-release` finds the shipped release byte for byte the same.
- Controls: all 29 of this packet and the five re-pointed ones red and restored. Six ran through `check-expected-red --run`; the other 28 had their mutant half run in separate worktrees against one green run, with the exact set of failures compared.
- One architecture test fails here and on the base alike: "matrix lock and legacy-process waits fail busy at their bounded deadline" (`repository-hygiene`).
- Not verified: no GitHub run; the peak size of the test database was not measured; a merge of parts before the undo was tested with a stand-in for the merge lookup; BATCH-264 adds one undo after a real merge (U12).

## Test it yourself
There is no button yet. `node --import tsx --test test/postgres/mirror-undo.test.ts` runs the example with every figure in about three minutes.
