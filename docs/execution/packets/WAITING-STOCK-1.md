# WAITING-STOCK-1 — Free stock goes to the line that waits longest

Status: BUILDING (code final; the last controls and gates are running)
CI tier: pending full
Branch `packet/WAITING-STOCK-1` from `packet/BATCH-270` at `50bda0f31`. Critical: stock, the posting kernel. No migration, permission, grant, role, account, option or reader rung.

## What was wrong, what it does now
MAKE 24: 6 arrive that name no job, K needs 4, L needs 4: expected 4 and 2, got 0 and 0. REPAIR S32: 3 arrive, 2 and 2 needed: expected 2 and 1, got 0 and 0. Whoever pressed first took it. Now what becomes free is held, in the transaction that frees it, for the line that waits longest, then the next.

| Worked (K needs 4, L needs 4, K is older) | K | L | Free |
|---|---|---|---|
| 6 arrive, no name | 4 | 2 | 0 |
| a person lets K's go | 0 | 4 | 2 |
| a person lets L's go too | 0 | 0 | 6 |
| 1 more arrives | 1 | 0 | 6 |

- **A waiting line:** of a type whose lines can be ordered for ("Order what its lines are short of"), its record at a step where an arrival is held (a draft too), the item kept in stock, same item, place and unit. It needs = to take, less held, less what is on order for it (`supplyFacts`, the one reading of every page).
- **Order:** the moment the line was made, from its change document; nobody types it.
- **How much:** what became free just now, less what the arrival's own lines got; never more than is free after every reservation.
- **Doors:** a receipt, goods finished into stock, goods taken in again, a put-back (not what is set aside), Release of a hold (a record's or a sales order's), a move that lets go, a line lowered or removed.
- **Let go:** never back at once to the line, or the record, that let go. A line whose hold a person let go is served again only by an arrival: else two waiting lines pass the goods to and fro and nobody can free them.
- **Never:** an item followed by lot or serial number; a place where units of that item are kept for booking (a unit can be booked before it is here); another company; a record whose declined approval is unanswered.
- **Pages:** the arrival: "Held from what came here ... 4 EA Sample PUMP for Job K, line 1", with a link, and later what became of it. The job: "4 EA here and held for this record". Who may not read the record or the reservations gets neither name nor figure. The text the approver of "Order what its lines are short of" reads says it too.

## How
`waiting-stock.ts` (new) chooses; `line-stock-hold.ts` stays the one writer of holds; the kernel reads each new hold back. The hold's number ends in the head of the arrival's ID ("from 9f1c22aa"), so no column and no migration; its reason is that of every arrival's hold, so the rollback check of 0270 counts it.
**Locks:** stock keys, then the named and the waiting records in one ID order, then the item rows. ADR-0094 point 9 holds: no existing line row after a record's. A move has its own record's row first, so two crossing moves can deadlock; PostgreSQL ends one and the server repeats it (tested).

## What can stop work that is live today
- Another job, or a sale, is refused goods that arrived for nobody while an older line waits, **also a line of a draft**. Way out: "Let go", lower the line, or cancel.
- Taking "Order what its lines are short of" off is refused while such a hold lives, as for every arrival's hold.
- A bill, a stock value or a movement never changes by it.

## Proof
- New, PostgreSQL: `waiting-stock` 9, `-races` 4 (two connections, forced order), `-back` 4 (put-back, two companies, numbers, pages), `-booked` 1, `-clicks` 1 (Chromium: receive, read both pages, let go).
- PROOF-2's own files on this code, in a scratch copy: `proof2-make-build` and `proof2-repair-hours` green with the edits under "For the join".
- Neighbours green: @@NEIGHBOURS@@
- Older tests changed, because the new rule applies in them: `part-for-record-cost` (shelf stock now comes before the job), `holds-without-shipment` and `holds-ordered-for-removed` (what is let go goes to the job that waits there).

## Controls (`test/evidence/WAITING-STOCK-1.expected-red.json`, 15)
@@CONTROLS@@
- Two companies have a test and no control: two filters each keep them apart, so taking out one line changes nothing.

## Gates
@@GATES@@

## Not verified
- Hosted CI. The time of a receipt with thousands of waiting lines (one set read before and one after the locks). No test of their own: goods taken in again and goods finished into stock (the same lines of code as a receipt), what is set aside, a declined approval.

## For the join
- PROOF-2: in `proof2-make-build.test.ts` "TODAY WRONG 24" expects `['4', '2']`; in `whoWaits` L's Open is refused ("Only 0 of SEAL"), K opens, K's cancel gives L the rest, L opens. In `proof2-repair-hours-days.ts` `oldestFirst` expects `[2, 1]`. Both lose "TODAY WRONG".
- For GitHub: the 15, and every older entry whose file changed: `line-stock-hold.ts`, `inventory-posting-service.ts`, `fulfillment-lifecycle.ts`, `module-runtime-interpreter.ts`, `ordered-for-read.ts`, `ordered-on-words.ts`, `component-registry.ts`, `surface-runtime.ts`.

## Decisions, and what the owner may change
- A line whose goods are on order (an open order, not a draft) does not take free stock: it is covered, and the line with nothing ordered would go short.
- Stock that lay free before is not swept up by a later arrival: only what comes is given.
- Left free as today: a count that finds more, a built-in goods receipt or transfer, a cancelled built-in sales order, a booking that ends, a declined approval.

## Test it yourself
1. A type with "Order what its lines are short of" on. Two jobs, each 4 of one part; the first is older.
2. Receive 6 on an order that names no job. The arrival's page names both jobs: 4 and 2.
3. On the first job press "Let go", then Release: the second has 4. Let that go too: all 6 are free.
4. Receive 1: the first job has it.
