Verdict: ACCEPT
56c0e1d31fb0cd8e89cb3663cd0f211a4357cc85

Read: 25045e5bb9..56c0e1d31f, with git only. Nothing was run; "green" and "red" below are the words of the record. With this the three slices of the packet are whole.

## Musts

None.

## 1. The must of the last read: cured

`bank_record_matched` leaves out an entry and its opposite while neither is matched, whatever their day, and asks for the entries of the one record. Each way an entry of a record is taken back is there: a paper made void, a carried-in paper made void, the step of a posting rule that turns back, a journal turned back.
- Takings banked, taken back, banked again and matched: 312.50, its opposite, 312.50. The first two are left out, the third is shown, the trip closes.
- A payment of 500.00 made void beside a matched one: the word is "void", it does not count, the order closes. Alone it is "linked with none".
- Taken back and not banked again: still waits. One half matched on a finished statement, then made void: still waits.
- A journal turned back after it was matched waits now. Before it passed, because its opposite names no record; the lane found that itself, and it is right.

The four tests (a) to (d) are there. The control `match-undone-pairs-are-left-out` brings the old question back and stops at the two that were wrong before, by their own words. `entry-take-back-reasons` now asks for `bank_record_matched` too, so a new reason that takes an entry back cannot be forgotten there.

## 2. The opposite: can something that still stands be missed?

Not found.
- An entry is left out only together with its exact opposite, and only where no live match, not even of a part, stands on either. What is left out is always nothing in sum.
- "void" is said only where nothing else of the record stands on an account with statements. A void paper alone never lets an action through; beside others it needs at least one that is matched whole, and no other waiting.
- Three kinds of entry are no longer asked about: reposted, reclassified and reversal. No writer of the program makes the first two, and a reversal is brought in through the entry it turns back.
- A payment that went to the bank in a deposit is still asked through that deposit, and cannot be made void while the deposit stands.

## 3. The shoulds of the last read: all four taken

(1) Two new controls, one for each right in the other company; the test has a person with the one, with the other, and with both. (2) Two tests: both sides of one transfer ticked give one entry; two lines of two accounts for one bill pay it once and the second stays open. (3) The second side says that it is matched together with the other line. (4) The record's limits say it, with the reason.

## 4. What else changed

- **`bankedTypes` (`packages/canonical-model/src/bank-matched.ts`).** Payments could not be chosen for the condition or the event at all: it looked in a place no design has. It reads `openItemPostings` now. Right, still general (the account role decides, no type is named), with a unit test for the payment and for the invoice that does not count. My last read missed it. What it means: every type of payment is newly offered as something to wait for and as a start of an automation. The condition stays closed in the real sign-in; an automation still only creates records, so nothing can match or book by it.
- **`platform.bank_match_lookup`** tells one word more of a line that is matched already: that the other line of the same transfer went with it. No amount, no name, no company.
- The answer of `bank_record_matched` is one of three words instead of yes, no or nothing. Same login. No new function, table, login or right.
- The rest is tests, controls, the record and the snapshot. The snapshot holds the two changed functions and nothing else.

## Shoulds (with the join or the next change here; no round of their own)

1. **A record that is cancelled for good after its rule turned it back.** In a design Draft, Posted, Cancelled, where "Cancel" writes the opposite, a cancelled record can never post again, yet it is answered as "taken back, can be posted again" and waits. The person has a way out, unlike with a void payment: a record that is no longer posted can be archived, and then it does not count, or its link can be changed. But nobody is told. Best: it counts only while an action still leads from its stage to the one that posts. At the least: one sentence in the limits of the record.
2. The list of what ran at this commit does not name `company-rule`, whose pinned texts hold the offers of Customize. Payments are newly offered, so it may be red at the join for that reason alone.

## For the joiner

- **Read `bankedTypes` once more against the joined design**, as the record asks: more offers in Customize and to the assistant, so the pinned texts of `company-rule` are taken again after the join and compared: only new offers may differ.
- **`entry-take-back-reasons`** has a new mark, `noRecord`, and a third function it looks into. CURRENCY-1 changes the same file and adds `currency.exchangeVoid`: it has to say whether its two entries stand for a record. If they do, the pair belongs in `bank_record_matched` as well as in `bank_undone_pairs`.
- **PAY-ONLINE-1** turns a payment back and writes what stayed under a record of its own. That goes well here: the first is "void", the new one counts, if it carries the same link.
- **Numbers.** Main holds up to 0419 now and the next batch has 0420. 0412 to 0415 of this branch come after that, in their order. Readers 304 and 310 stay provisional.
- Unchanged from the last read, and still the most important: `staff_member_closed_part` stands whole in 0414 and 0415 without the lines of FORMULAS-1 that main has; they go into the last one that stands, or the formulas open again in the real sign-in. `platform.bank_match_lookup` is a wrapper since 0415: nobody states it whole again in 0414's words. `ledger_entry_planned` and `bank_match_make` are put together by hand with PAY-ONLINE-1, the first with CURRENCY-1 too.
- The count of controls is 2708 here and has to be counted again.
- For the owner's list, changed since the last read: `bank_record_matched` says one of three words about one record (matched, waits, void), no amount; and every type of payment can now be waited for and can start an automation.
