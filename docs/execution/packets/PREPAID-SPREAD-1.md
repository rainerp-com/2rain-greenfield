# PREPAID-SPREAD-1 — A cost paid for several months waits in an asset account and is booked month by month

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/PREPAID-SPREAD-1` from `origin/main` 28e63b0b0. Critical: money, one migration. Used by at least two trades: insurance of rented machines, yearly licences of a workshop. No trade word is in the code.

## Question for the owner (built as the brief says; nothing waits for it)
**Equal months, or by days?** ADR-0093 §4 knows one split, by days, which income uses: 1,200.00 for a year gives January 101.91 and February 92.06. The brief asks for 100.00 a month, and 333.33, 333.33, 333.34. So costs are equal months, with the same rounding (floor of the running total, the last month takes the rest), and income stays by days. *Recommended:* yes; the ADR then needs one sentence. The same question stands open for income (DEFERRED-REVENUE-1, ruling 1).

## What a person gets
- **A customization.** On the form "Issue posting" of a supplier bill with lines: "Costs paid for several months: wait in Prepaid expense" (or Other current asset). The assistant has the same choice (`spreadCosts`). The lines get "Cost from" and "Number of months". The account is the company's own active account of that kind; with two of one kind and none assigned, the issue is refused in words.
- **The bill:** 1,200.00 goes to Prepaid. Before the yes, the review says "12 monthly shares, 2025-01 to 2025-12: 100.00 a month".
- **Each month,** on the company page, "Review Book the months that are due": one prepared entry, with every share named by bill and month. Nothing is booked before the yes. It is one entry with income over time, if the company has both.
- **Ending early:** when nothing is due, the same button lists the bills with months left. Choose one, read one entry for the whole rest, say yes. It is booked once, dated that day. "Reverse last recognition" takes it back, and the months return on their own days.
- **Voiding** a bill with booked months is refused and names each entry (day and amount) and the way out. With none booked it goes through, and no month comes after it.
- **A closed month** is refused in words before the yes. Close waits while a share is due.

## How
Income's engine (0198), not a second one: same tables, run, reversal, digest, right and Close guard. A row whose role is an expense is a cost, and its two sides are turned round. An early end keeps no state: it is a run that names one bill.
- Migration **0294** here, because the stream must have no gap; 0299 was reserved for me. The integrator renumbers. One new column (`ends_record_id`), no table. `ledger_recognition_review` has one more argument and the same one EXECUTE as before. No role, permission, account kind or wider grant.
- Reader **219**, only for a release with the choice. Shard 356. Both provisional.
- Closed in the real sign-in, in the worker and in the database (`staff_part_waits`): no form writes it, and no name opens it.

## Found on the way, older than this packet, and mended
1. **Nobody could open "Recognize revenue" by clicking.** The company page asked for its review without a company, so every person read "Access denied". Now the record is the company.
2. The two buttons lay over each other on that page (one narrow column each). Each has its own row now. This is the one change that a company without the part can see.
3. A run and a void of one document could wait for each other until the database ended one. The void now takes the rows first, as a run does.

## Company B
`company-rule-pins.json` moved in two of its five words. Both texts were printed and compared with main's. New are only: the optional `spreadCosts` in the assistant's schema of `declareOpenItemPosting`, and one sentence that explains it. B's release, prompt, offers and approver's text are the same bytes.

## Limits, listed
- A bill type that posts already cannot take the choice (as for income), and the ready bill forms do not offer it. An owner needs both before it can be opened in the sign-in.
- A supplier's credit does not lower the months that are left; a bill type with the choice is not offered for credit notes. End it early or reverse the months instead.
- A dated line that also names a job is refused by the ledger's one writer (as for income).
- The choice is between two kinds of account at design time, not an account on each bill.
- "Reverse last recognition" takes back the newest entry only, so other bills in it must be booked again.
- **Read, not run (income):** an invoice voided later, with a month before the void not recognized, seems to keep Close waiting while the page says nothing is due. Costs do not have this; income is unchanged.

## Controls
`test/evidence/PREPAID-SPREAD-1.expected-red.json`: @@CONTROLS@@
Re-pointed to 0294, because it restates their functions: six `revrec-*` of DEFERRED-REVENUE-1 and `batch-268-price-kind-open-in-sql`: @@REPOINT@@
Without a control of its own: that another company cannot end this bill (tested; two checks hold it, so removing one alone shows nothing).

## Gates
@@GATES@@

## Test it yourself
1. `node --import tsx --test test/postgres/prepaid-costs.test.ts`: every figure above, one minute.
2. In the local demo, Customize: make a supplier bill type with lines, then "Issue posting", "Costs paid for several months", Prepaid expense; approve it.
3. Enter a bill dated last month: 1,200.00, cost from the first of last month, 12 months. Issue it.
4. Open the company, "Review Book the months that are due": 100.00. Confirm. Press it again: choose the bill, read 1,100.00, confirm.
5. Try to void the bill: it is refused and names both entries.
