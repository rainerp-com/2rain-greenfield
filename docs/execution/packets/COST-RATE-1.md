# COST-RATE-1 — What an hour costs, by any field of the hour

Status: DESIGN (building goes on with what does not depend on the read)
CI tier: pull request
Branch `packet/COST-RATE-1` from origin/main b4d5630f7b. Critical: money. Migration 0408 (the next free number; 0427 would leave a gap). All names and amounts are invented.
**RULE ZERO.** Which blocks make this? "Pay rates" of any record type with a clock (`declareLabourCost`), widened; no new kind, table, page or button. Can a company build the same without us? Yes, in Customize. Proof: "Kiln loads", a type no code names.
**A company adds this by** letting a rate be for work and ticking what it may name, **sees then** jobs costed with the closest rate, **and without it** an hour costs what the person's own rate says, as today.

## Grants
None. No function, login, right or role is new for anybody; six inner functions are stated again and two inner ones added, PUBLIC nothing. The one a login may call among them keeps its name, arguments and checks: `platform.labour_rate_apply`, which refuses more than before.

## What is there (BOOKS-CHECK-0 is wrong here: "by person and day only")
MADE-COST-1 (0406, on main) built most of this brief: a rate names up to three things, a choice or a link of the record or an answer at the clock; `labour_rate_for_hour` picks the closest; `labour_cost_for_record` (a job) and `cost_hours_of` (made goods) both ask it; 105.00 is tested in `rate-asks` and `made-cost`. **Missing, and built here:**
1. Other fields than a choice or a link, and fields of a record one link away.
2. Two rates equally close: today the one written last wins, in silence.
3. An hour in the books is worth another amount at the next press when a rate or a field changes. Today "put the cost so far" would book that difference.

## 1. What a rate may name
- Of the record the hour runs on, or of a record it links to: a choice, a yes/no, a text, a whole number, a number, an amount, a day, a link. Still at most three, still "is exactly this". Not offered: a stage, a number given by itself, a value worked out from others (they move while the work goes on); times and measured quantities.
- Offered as "Kiln" and, one link away, "Kiln: Size". In the design: `by: [{ through?: relation, fieldId, kind }]`; in the member an ID, or `relation/field`. On the line: `matches` with the same key. Lines and designs of before keep their bytes.
- The page asks each: a list for a choice and a yes/no, a record picker for a link, a box for the rest. An amount "2" and "2.00" are one value; a text is compared as it is written, without blanks at its ends.
- What the hour was is read as today: the answer its clock got, else what the record, or the linked record, says now. Nothing there: the rate does not fit.

## 2. The closest
**The price list's rule** (`rankedPriceSql`): what is said decides first, then the later start; equal in all of it is refused. For hours, as 0406 has it: most named, then the person, then the later day. **Only what the price list refuses is new here: equal in all three, on another condition.**
- A new line is refused when another line of the company says as many things, starts the same day, names the same person or, like it, none, says something else, and one hour could be both. It could not when both name the same field with two values (two records merged into one are one value).
- "The pay rate was not added: it would be as close as the rate from 2031-05-01 for Kiln: Large. An hour that is both would have two rates. First add a rate that names both, or start one of them on another day."
- **The way out:** a rate that says more, of what the two say together, and has begun by that day. It wins for every hour that is both, so the two may then stand beside each other. A rate that is a person's does not count as that way out for two that are nobody's.
- The same condition on the same day stays what it is: a correction, the last one written counts.
- Rates written before stand as they are, and are counted as before. Two that become equal later, by a merge of records, also go by the last written; it cannot be known when they are set up.
- **Two people at once:** two that are equally close name the same person or both none, and the writer's lock is one for each person and one for none. So the second waits, and is refused or is the correction.

## 3. In the books
- A press keeps, for each hour it counted, the rate it used (`cost_hours.rates`, beside the seconds it keeps today). While that hour waits on an account or is in goods, that rate counts for it, whatever was changed since: a rate, a field, a link. Its seconds still follow a correction of the time.
- Taken back whole (the existing presses): the hour is out of the books and is asked again. That is also the way to put a wrong rate right.
- Presses made before this migration kept no rate: as today.
- An hour without a rate is counted as missing, never as zero: unchanged.

## 4. Who sees what
- Reading and adding rates: the two rights by name only, unchanged. No condition stands on the record, in a list, an export or an answer of the assistant.
- A rate **is a person's** when it names one, links to one, or names anything of a record that is one ("Potter: Grade"): it is never booked, as today, so nobody reads it out of the cost of goods.
- Who adds a rate about a linked record must be allowed to read records of that type, else the rate is refused: with the rate and the job's figure one could else ask what one may not see. A field that some role does not see cannot be named by a rate, and one that is named cannot be hidden: the existing rule for hidden fields finds it by its ID.

## 5. Taken off, changed
- The choice is changed or taken off in Customize, for that company alone. Lines stay. A line that names something no longer offered still counts while the field is there; when the field is gone it fits no hour, and the hours are named as missing.
- An older server cannot read the wider part: a new reader number, only for designs that use it. The kind stays closed in the real sign-in.

## Cost
One read of the record, and one for each link used, for each job. No read for each hour more than today.

## Tests (red first)
On Kiln loads: 2 h at 40.00 and 1 h at 25.00 are 105.00 by a field of the kiln; each kind of field; the same three hours in a made good; equal rates refused, named, let through beside the closer one; two people at once; another company untouched; a rate changed after the press books nothing; taken off and on again. Controls: the tie, the lock, the kept rate, the person one link away, the right to read, the company. The full rounds of 0220 and 0406.

## Left out
Ranges ("more than 5 t"): a yes/no worked by the company says it. Two links away. A tie between two records merged into a third.
