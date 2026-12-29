Verdict: ACCEPT
2728ffd23e58570af2cf8e66273b6b8b0c1da534

Read with git only: `b6b2112f13..2728ffd23e`, against the last part of the order. Nothing was run; what ran, I take from the record. Nothing blocks.

## The three points of the first read
1. **Cured.** The list marks the amounts of a fill (`design-writes.ts`, `filled`), and `agreed-prices.ts` does not apply the invoice exception to them. "Unit cost" that a fill copies onto an invoice's lines is withheld again, also where it was typed by hand; the price beside it is shown. The sentence the approver reads is true again.
2. **Cured.** The record now says for the door: leave out only what goes into the amount the invoice bills. A copied mark-up stays followed.
3. **Cured.** Document forms and tasks of a page are on the list, and the wrong reason is gone from the test.

## Answers
**Every way, not only the example?** For what the design names, yes:
- Fill: amounts are followed on records and invoices; plain numbers of a fill on records only, as main showed them on invoices.
- Step that sets a field, line of a step, step of a company rule, opened record, exchange, button, form, task, typed unit: followed on a company's own fields of records. On an invoice they are shown, as on main and as the order asks.
- Paper: a new one prints through the reader's rights and stores no copy in a field. A kept one opens as printed for staff with the right to files: older, filed, still to be ruled on.
- A company's own code: not known to the design. The form and the approver say so, as on main.

**Is anything shown that main withholds?** No. I compared main's three sources (buttons that make a record, opened records, amounts of a fill) with the new filter one by one. The test holds a copy of main's rule, which I compared with main's text: the same.

**Is anything withheld that people need?** I found nothing. A company's own priced order starts its price from the platform's price fields and price lists, which are not guarded. A company cannot build a form that starts from a cost, and tasks stand on the platform's own pages.

**Is the list complete?** I took every name in the language that ends in FieldId or RelationId, left out those the list uses, and looked at the rest. They are read, or an engine writes them by its own rules (stock, tax, books, evidence of a starting value). None carries a cost or an agreed price past the list.

**Does a new way turn a test red?** A new step, kind of change, section, part of an operation, of a form or of a task: yes. An entry taken off the list: yes, each place has an example that must come out. One gap is left, see Small 1.

**Copied twice.** One copy that is followed is enough, so the stricter answer wins. A fill and a bill button on one field: withheld, as on main.

**A type all companies share.** A cost copied onto a company's own field of it is followed like any other. Money added to such a type was guarded before and still is.

**A role change afterwards.** What is kept is the set of guarded fields of the release, for each choice of shown prices. The person's rights are asked at each read, so a change counts at the next one.

**Red without its cure?** By reading: yes. The new control takes the exception out and two unit tests turn red, each with its own words; the PostgreSQL case reads the same field as the person without costs. All older controls that quote the two files find their text exactly once.

**Anything older weakened?** No. No older test was loosened; `jg-cost-price-followed-onto-lines` follows its moved line and keeps its claim.

**Is a standing design refused?** No. Only `agreed-prices.ts` asks the list; nothing that applies, checks or compiles a design does. So there are no new words of refusal. What changes for a company is that somebody without the right reads "not shown" where a step or a button copied a cost.

## Small (none holds the batch)
1. A new field inside a part that is already ruled on is caught only if its name matches the pattern in the test. Batch 286 has one: `timeClock.asks.atEnd[].fieldId`. A person types it, so no harm. Cure, later: rule on every leaf of the parts that write.
2. The list now takes 6 to 11 ms on the shipped design and is worked out up to three times for each release and choice of shown prices. That is some 30 ms once, more on a large design. Keep the copies beside the other known sets.
3. The record still says that ROLE-PDF-1 "decided" that nobody loses a paper. It is a comment in the code; the ruling is open.

## The join in batch 287
- **The new test will be red on top of 286 until each new thing is ruled on, and that is right.** 28 steps (among them `fillLines`, `writeOff`, `mergeDuplicate`, `countLine`, `fillInTime`, `moveMoney`), two kinds of change (`declareRecordCodes`, `declareClockAsks`) and the section `recordCodes`. Read what each writes before it gets a reason; do not add names only to make it green. `fillLines` presses a fill that is on the list already.
- Shard `postgres-850` is taken: 286 goes to 852. Number it again in `ci.yml`, `package.json`, `run-matrix.sh` and the producers.
- `JOB-GAPS-276.expected-red.json` is changed by both: keep 286's new migration name and this packet's new file and line.
- `agreed-prices.ts`, `linked-step.ts` and `opened-record.ts` are the same on main and in 286: no conflict of meaning.
- CASH-BASIS-1 adds no step, kind or section over 286 and touches neither program file. It meets this packet only in the lists of tests and shards. It stands on an older 286: take the steps and the numbers from 286.
- Run after the join: `design-writes`, `agreed-prices`, `job-gaps-276`, `added-line-costs`, and both controls of this packet.

## Not read
The migrations of 286 and of CASH-BASIS-1, the browser, the pairs of blocks. The 127 writes "taken out once" are the lane's word.
