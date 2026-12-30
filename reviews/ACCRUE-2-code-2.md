Verdict: ACCEPT
2986901b2042b6cbc61d7fef68e79f3f49025ef7

Second read of ACCRUE-2: 9bc28ba5a2..e9e09dd449 and faef3e0430..2986901b20. The two renaming commits 1f4b407d8d and faef3e0430 were left out, as asked. Read with git only; no test was run by the reader. `read` = packages/postgres-provider/src/no-bill-yet-read.ts, `action` = no-bill-yet-action.ts beside it, `work` = packages/canonical-model/src/no-bill-yet-work.ts.

## Musts

None. The must of the first read is gone in the code, not only in the record.
- `work`, `paidBefore` has no answer "sure" any more. It gives each old pay record that stood at the month-end and was archived or called off later, with those of today that say the same day.
- `read`, `knownThrough` is the only day that hours are counted from. An archived record never sets it. `owedAt` gives no amount while such a record is there and nobody has answered.
- The row names the old and the new record, each with its day in the books.

| Case (40 h at 30.00, paid up to the 15th) | The row for December | December in the end |
|---|---|---|
| Pay up to 31 December, archived on 5 January, entered again with 5 January | "Look first", no draft | nothing is decided yet |
| The person says "was not in the books on 31 December" | "Not here 1,200.00" | 1,200.00 |
| The person says "Paid up to 31 December" | no row | as the ledger has it |
| Our entry of 1,200.00 is posted and right, the wrong day is set right | "Posted for now 1,200.00", and the note asks | 1,200.00 |
| The same, but the pay really was there: "Paid up to 31 December" | "Twice in this month 1,200.00" | 1,200.00 after the opposite |

"Was not in the books" counts for that month-end and those before it, never for a later one (`read`, `notThen`). That is the right way round.

## Did the cure bring a new fault?

- **An amount guessed:** no. An entry stays "Posted for now" only where nothing but the doubt speaks against it, and without the doubt at least as much is owed as was drafted (`work`, `owedRows`, `asks`). Where its own papers left less, where it is in another currency, or where a person said that it does not come, it is "Twice in this month". A draft that is not posted still cannot be posted.
- **A line left out without a word:** no. Work that was taken off whole has a row under "Everything" with the reason and an answer. It is shown once for a work, at the first open month-end; the answer counts for every month-end, so nothing is lost by that.
- **A right widened:** no. No database function, table, login or right is new here. The answers name only what the row named already.

## The five shoulds of the first read

1. Done. "Is for no work of this supplier" is kept once and read for every work of the rule. "Is something else" stays for one work. One thing is left, see should 1 below.
2. Done. The month before counts as well as the next one, which is safer than what I asked, and right.
3. Done. Two real jobs of 1,140.00, the billed one called off: "Not expected 0.00" with the reason; after the answer "Not here 1,140.00", and December holds 2,280.00, which is what both cost.
4. Done. An entry is found by record and account.
5. Done, in the limits.

## Shoulds (none holds the merge; 1 before a company gets these rules)

1. **A posted entry that asks is not under "To look at".** That view leaves out everything that is "Posted for now" (packages/canonical-model/src/no-bill-yet-source.ts, `ready`, "To look at"). Example: our entry of 1,200.00 is posted, then the pay is booked on 31 December. December holds 2,400.00 and "To look at" says "Twice in this month". On 5 January the pay record is archived and entered again with that day. December still holds 2,400.00, but the row moves to "Posted for now" and is gone from "To look at", though it asks a question. The words on the row are right; nobody is led to them. I asked for that state myself and did not see this. Cure: a state of its own for "posted, and something is asked", shown under "To look at". Test: in the second new test of `no-bill-yet-hours`, the row must stand under "To look at" until the person has answered, and not after.
2. **The limits leave out what should 2 now lets pass.** A job that was called off, and is entered again with a day two or more months away, is offered beside its old bill without a word, also with the same name and amount: 1,140.00 twice. The limits name only "another day, name and amount all at once". One sentence.
3. **An answer "is something else" or "is for no work" has no way back.** The page says "until somebody says it another way", and offers no such answer. The way out is "It does not come for December" on each row. Say that beside the answer, or offer the way back; for the answer that counts for all work of a supplier it matters most.

## Tests, controls, the record

- Counted through git: each of the 26 and 9 controls finds its line exactly once in the file it names, and each test it names is there (two names of ACCRUE-1 are put together by the test file itself, as before).
- The new and changed controls are red for their own reason, by reading:
  - `ac2-pay-again` takes out the line that asks: the row shows "Not here 1200.00". In the test with our own entry the state stays the same and the note no longer asks, so it is red by the note, as declared.
  - `ac2-two-accounts` finds one of the two entries only, so the new bill is offered on the other account.
  - `ac2-says-so` takes out the row "Not expected 0.00".
  - `ac2-never-guess` takes 62.00 off 1,140.00, so the entry turns to "Twice in this month" and "no row stands" is the true reason.
- Two of the added kills of ACCRUE-1 (`ac1-paid-hours-again`, and the second one of `ac1-paid-later`) expect only "strictly deep-equal". Any other state would satisfy that. The older kills of these controls are sharper, so it is no hole.
- `part-pairs`: the new part stands beside all 183 others, which is the 366 orders of the record; none is refused.
- The record says what is true, but for should 2. It has 53 lines, and the order allowed 40.

## For the joiner

- `origin/main` f8fca1f721 holds "no_bill_yet", "nobillyet" and "no-bill-yet" nowhere. The two engines no longer share a file name, a provider or a lock key.
- 0414 is taken on main (first stock), and main goes up to 0419. `0414_no_bill_yet.sql` and the books-marks migration of ACCRUE-1 need new numbers, the books-marks one first. The comments in `read` that say "(0414)" follow.
- `test/helpers/part-pairs.json` differs from main's by about 300 lines. Do not join it by hand: take main's and let its own script make the answers of this part again, for main has parts that this branch never saw.
- `db/schema.snapshot.json` is made again after the join, not merged.
- The numbers of the PostgreSQL tests and of the surface reader are taken on main, as said in the first read; `record-names.test.ts` admits one read more here.
