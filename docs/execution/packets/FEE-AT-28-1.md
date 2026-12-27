# FEE-AT-28-1 — a fee charged once, billed with the first bill of the time it belongs to

Status: BUILDING (code final; the gates below are being filled)
CI tier: pending full
Branch `packet/FEE-AT-28-1` from `packet/BATCH-277` 13bc904ac. Critical: money. Finding F3 of TASKS-RENTAL.
Trades: equipment hire (delivery), storage and leasing (a set-up fee with the first month), lending out tools. No trade word is in the code.

## What was missing
Rent whose 28-day price is reached is billed at once; a fee charged once beside it waited for the end. The way round (periods of 15 days) fits one set of prices only.

## What is new: one more answer to "When it is billed" on a fee rule
"With the first bill of the time it belongs to": `schedule: {kind: "onServiceEnd", orWith: "firstTimeBill"}`, for amounts charged once at the start. Without the word a rule keeps its bytes, digest, reader and bills.
- **The time it belongs to:** every rule for time, or for an amount that repeats, that the same Generate bills for the same record. Fee on an order billed with its lines: those of any line. Fee on a line: that line only. Metered use, percentages and other such fees do not count.
- **When:** with the first period this press bills such a charge above 0.00 for, whatever made that bill; else, while that time goes on, not at all, also when the fee's own agreed end has passed; else (the time is over, none was billed) by itself.
- **On a draft:** when the time comes off a draft, the fee comes off with it and returns with the next bill.
- **Once:** the coverage that exists. One occurrence for each record and rule; a credit leaves it billed, a void releases it with the time. A rule made after the first bill: the fee goes with the next one.

## Where
- `canonical-model/billing.ts` (the word, its refusals, surface reader 261, provisional), `billing-evidence.ts` (`owed: "withTime"`), `domain/billing/quote.ts`, `arrears.ts`.
- New `postgres-provider/billing-with-time.ts`: the one place that says when. Generate, its preview and the daily run (`billing-generate.ts`), the charge so far and "Ready to bill" (`charge-so-far.ts`) ask it.
- `booked-record-draft.ts`, the approver's text, the assistant's guidance and schema. ADR-0083, one paragraph.
- Migration 0353: `staff_member_closed_part` and `staff_part_waits` (0352's texts, one line more each). **Closed in the real sign-in**; its price rule form does not offer the answer, a typed one is refused in words. No table, grant, permission, role, account or tax rule.

## Claims (exact amounts, PostgreSQL)
1. 120.00 / 480.00 / 1,200.00 and 30.00: day 16 nothing, day 17 1,230.00 on one invoice, day 28 and the end nothing more. 100.00 / 300.00 / 1,000.00 and 45.00: day 17 nothing, day 22 1,045.00.
2. Back on day 2: 270.00 with the bill of the end. The second period: 240.00, no fee.
3. Two people at one moment: once. Voided and run again: both, once. The fee credited: never again by itself.
4. Hand-over put right after the invoice: billed once. While it is a draft: both off, both back when the price is reached again. Three days down: three days later. Exchanged: once.
5. By calendar month: 250.00 and 80.00 on 1 February, then 250.00. Billed 28 days ahead: at the hand-over. Nobody ran the daily run for three months: three drafts, the fee on January's only.
6. Rent of 0.00: no bill while it runs, 25.00 at the end.
7. An order of two units (30.00 for the order, 12.00 a unit): nothing while both are out, though the order's own dates are over; 402.00 with the first unit back; 912.00 for the second. The first unit's hand-over taken back: the 30.00 leaves the draft too.
8. Pure: three units at 30.00 are 90.00; the quantity it was invoiced for stands.
9. Releases without it are the same bytes (`company-rule` pins of two customers, unchanged).

## Where it meets its neighbours
- RENT-STOPS-1: only through what the time rules bill; when the rent ends earlier the fee follows. Both touch `arrears.ts` and `charge-so-far.ts` in other places.
- STAGE-BILLS-1: bills through Generate, which gives it the fee.
- Both state the staff functions again and take a reader rung: the join renumbers and keeps every line.

## Controls (`test/evidence/FEE-AT-28-1.expected-red.json`, 7, all red and restored)
`fat-fee-billed-again`, `fat-fee-makes-a-bill`, `fat-last-period`, `fat-order-before-its-units`, `fat-alone-on-a-draft`, `fat-closed-in-sign-in`, `fat-set-waits-in-sql`. 27 older ones that name the last text of the two staff functions point at 0353.

## Gates
@@GATES@@

## Decisions
- The fee follows any rule for time of the record, not one named rule: a record with two of them has one first bill.
- Only what is charged once at the start: an amount at the end is not known before it, so it is refused in words.

## Filed
- A live fee rule is changed as today: rolled back, or made again. Made again under another name beside its own invoiced fee, it bills that record again, as every fee rule does today.
- The page says “Delivery” goes with the first bill of the time it belongs to; the preview of Generate does not repeat it.

## Test it yourself
1. Ask the assistant for a price rule: 120 a day, 480 a week, 1,200 for 28 days, billed as soon as the 28-day price is reached; and a delivery of 30, once, on the first invoice of the rent. Approve, publish both prices.
2. Hand something over 17 days ago, press Generate charges: 1,230.00 on one draft. Press again: nothing. Return it: nothing more.
