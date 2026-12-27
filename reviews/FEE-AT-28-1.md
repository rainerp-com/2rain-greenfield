Verdict: ACCEPT
717dd4a67ce8689fd09ba4ab09efa67e8cb5ba4f

# FEE-AT-28-1: a fee charged once goes on the first bill of its time
Read from the code against base 13bc904ac. Nothing was run by the reviewer. The record still says BUILDING and has no Controls or Gates section: the verdict is on the code, and those two must be filled before the join. No code that the record names is missing.

## Blocking
None.

## Traced, to the cent
- 1,200.00 + 30.00 = 1,230.00 on one invoice at the moment the 28-day price is reached. The fee keeps the one occurrence it always had, the start of the service, so it can never be a second charge.
- Issued: not again. Credited: stays billed, as every other line. Voided: fee and time are released together and come back together, once. A new run after either finds the same occurrence.
- Two presses: the coverage locks of all members are taken before anything is read, so the second press sees the first one's lines.
- The start of the hire moved after the invoice: same occurrence, nothing more and nothing back. Moved while a draft stands: fee and time are both stale and are made again together.
- Exchange, down time, billed ahead, a monthly bill, the daily run with several periods: the fee goes with the first bill of the time. A hire of two days: at its end. Time that costs nothing: the fee alone, at the end.
- Per unit: with that unit's own time. Per order: with the first bill of any unit. The quantity of an invoiced fee stays.
- A fee rule without the new word runs the same code with the same evidence bytes; none of its bills moves.
- Closed in the real sign-in in both places (`staff_member_closed_part`, `staff_part_waits`): compared with the text of 0352, each has exactly one row more. No role, right, ledger role or grant.

## Tests owed (none costs a round)
1. A fee per unit with a quantity: 2 x 30.00 = 60.00 with the first bill; the quantity later 1 or 3: nothing back, nothing more.
2. See Filed 1: the price of the fee agreed anew, 30.00 to 40.00, while January's draft stands and the run also bills February: 40.00 once.

## Join notes
- 278 has migrations 0353 to 0355 and surface reader 261: renumber the migration and take the next free reader. 278 does not touch the billing files.
- 279 RENT-STOPS-1 changes `arrears.ts`, `billing-quote.ts` and `charge-so-far.ts` as well: keep both sides; the fee follows the end that the stop gives the time. Joined test: the rent stops on day 18, one bill, the fee of 30.00 on it once, nothing on the next run.
- 279 STAGE-BILLS-1 adds `agreedStop` and `lockCovers` before the coverage locks in `billing-generate.ts`: that lock stays first, the turn of the fee is asked after all locks. A record with an agreed total stops Generate, and so also the fee.
- 279, and in 281 BILL-ACCOUNT-1 (`staff_part_waits`) and REPORT-OPENS-1 (`staff_member_closed_part`), state the same functions again: one last text with every row of all of them.

## Filed
1. `billing-with-time.ts:93-107`: only the fee went stale while January's draft time stands and the same run bills February: the fee moves to February's draft. Right amount, once, on the later of two bills. Asking the standing draft first would cure it.
2. A fee without a price now refuses the first rent bill, in words, and no longer only the last one.
3. A fee in another Generate than its time waits for the end of the service.
4. An order's fee whose units were all left out of the press, with its own dates over, is billed alone.
