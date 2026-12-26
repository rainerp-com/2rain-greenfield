# WAITING-STOCK-1 — Free stock goes to the line that waits longest

Status: BUILT (code accepted; the record finished by the joining lane of BATCH-272; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51870310147
Branch `packet/WAITING-STOCK-1` from `packet/BATCH-270` at `50bda0f31`. Critical: stock, the posting kernel. No migration, permission, grant, role or account. One operation reader rung, **230** on the joined tree (227 here).

## What was wrong, what it does now
MAKE 24: 6 arrive that name no job, K needs 4, L needs 4: expected 4 and 2, got 0 and 0. REPAIR S32: 3 arrive, 2 and 2 needed: expected 2 and 1, got 0 and 0. Now what becomes free is held, in the transaction that frees it, for the line that waits longest, then the next.

| Worked (K older; the company says "from Draft on") | K needs 4 | L needs 4 | Free |
|---|---|---|---|
| 6 arrive, no name | 4 | 2 | 0 |
| a person lets K's go | 0 | 4 | 2 |
| a person lets L's go too | 0 | 0 | 6 |
| 1 more arrives | 1 | 0 | 6 |
| or: 1 of the 6 goes back to the supplier | 4 | 1 | 0 |

- **From which step a line waits is the company's word** (ruling B1). Nothing said: only where a move of the record holds; a draft or quote takes nothing, and the release keeps its bytes. In Customize, "How ... holds stock", one choice beside the steps: "Its lines wait for stock from this step on". Stored as `orderedOn.waits {from, states}`; compile works `states` out again: the steps a record reaches only through that one. It is offered where the lines can be ordered for.
- **A line needs** what is to take, less held, less on open order for it (`supplyFacts`, the one reading of every page). Item kept in stock, same item, place, unit.
- **Order:** the moment the line was made, from its change document. A line raised later keeps its place; imported lines count from the import; a line made with its record from the record.
- **How much:** what became free just now, less what the arrival's own lines got; never more than is free after every reservation.
- **Doors:** a receipt, goods finished into stock, goods taken in again, a put-back, Release of a hold (a record's or a sales order's), a move that lets go, a line lowered or removed.
- **Let go** (B2): by Release with today's right, at any step, for a hold of free stock; for what was bought for the line, before the step that holds. Never back at once to the line or record that let go; a line whose hold a person let go is served again only by an arrival, else two lines pass goods to and fro for ever.
- **Goods that must leave go** (B3): a return to the supplier and a count take what is missing from holds of free stock, youngest line first, each named in the review before the yes. What was bought for a line, what a move holds, a sale's reservation and booked units refuse as before.
- **Never given:** an item followed by number; a place where units of that item are kept for booking; another company; goods set aside; what a declined approval let go, nor a part to that record.
- **Pages:** the arrival: "4 EA Sample PUMP for Job K, line 1", and later what became of it. After Release the hold's page: "Held for the next in line ... for Job L". A record you may not open is "another record", without quantity; a slip's name needs the right to read slips.

## How
`waiting-stock.ts` chooses; `line-stock-hold.ts` stays the one writer of holds; the kernel reads each back. A hold's number ends in the head of the arrival's ID ("from 9f1c22aa"): no column. Its reason is that of every arrival's hold, so the rollback check of 0270 counts it.
**Locks:** stock keys, the records in one ID order, the item rows. A move has its own record's row first, so a move and an arrival can deadlock: PostgreSQL ends one, and it is posted once more (forced in a test). ADR-0094 point 9 holds.

## What can stop work that is live today
Nothing, until a company chooses the step, except where a move already holds. Then: another job or a sale is refused goods an older line waits for (way out: Let go, lower the line, cancel); the change "Order what its lines are short of" is not taken off while such a hold lives; an adjustment or scrap by hand is refused for goods that are held (a count is not).

## Review round 1 (REVISE at `7036f6c4f`)
B1, B2, B3 as above, each red first by the review's own example. The Job D line is back; `part-for-record-cost`, `holds-*` are as on the base. Small points 1, 2, 3, 4, 6 and 7 done; 5 is said above.
**Speed** (`test/performance/waiting-lines.ts`, 500 waiting lines of one item, 20,000 old reservations, median of 5): a receipt nobody waits for 1,094 ms, one that 500 wait for 1,277 ms, the read for the arrival's page 170 ms.

## Review round 2: ACCEPT (code) at `093672d48`
Its five small points are in `a3905edef`, each with its test: the approver is told that open lines take what is free; the youngest hold gives way first, also the rest of a partly used one; old holds stand beside a return and a count after the choice is taken back; the yes to a return is bound to the names shown; Let go at Open and the review of a count are clicked.

## Customer B (`company-rule-pins.json` moved; both texts printed and compared)
Release bytes, targets, prompt and approver's text are the same. New, additions only: `waitsFrom` in the schema of `extendLifecycle`, and one sentence of guidance for it.

## Controls (`test/evidence/WAITING-STOCK-1.expected-red.json`, 31)
On the joined batch, on GitHub. This lane ended before it had written down which were red here.

## Gates
Run by the joining lane on trees of BATCH-272 (sandbox PostgreSQL 16, Node 22.22.2, Chromium): `waiting-stock` 10, `-booked` 1, `-races` 6, `batch-271-waiting` 5, `shop-stock-pick` 13, `direct-delivery-freight` 6; `-leaves` and `-clicks`: see BATCH-272's record.

## Not verified
Hosted CI; the choice clicked in Customize by an owner (its form, its draft and the service's go-live are tested); a real model call. What gives way is worked out again when it is posted: a line made in between may give way instead of the one named.

## For the join
- PROOF-2: MAKE's design names its first step, REPAIR's (no move holds there) names Open. Without the choice MAKE 24 and REPAIR S32 stay as they are; `waiting-stock` runs both with it.
- TAKEN-LINE-1: what its end of a line frees goes through `passOn`. MOVE-IN-1: decide whether stock moved in serves waiting lines.
- For GitHub: the 31 and every older entry whose file changed here (`git diff --name-only 50bda0f31`).

## Decisions, and what the owner may change
- A line whose goods are on open order takes no free stock. Stock that lay free before is not swept up. Left free: a count that finds more, a built-in receipt or transfer, a cancelled built-in order, a booking that ends.
- The choice needs "Order what its lines are short of": its page is where holds are shown and let go.

## Test it yourself
1. Customize: "How Jobs holds stock", "Its lines wait for stock from this step on": Draft. Approve, go live.
2. Two jobs, each 4 of one part. Receive 6 on an order that names no job: the arrival's page names both, 4 and 2.
3. On the first press "Let go", then Release: the page says the second has them. Send 1 back to the supplier: the review names whose hold gives way.
