# COST-RATE-1 — What an hour costs, by any field of the hour

Status: BUILT (gates green in lane; one read of the code is owed)
CI tier: pull request
Branch `packet/COST-RATE-1` from origin/main b4d5630f7b. Critical: money. Provisional: migration 0408 (0427 would leave a gap), operation reader 290, shards 859 and 860. All names and amounts are invented.
**RULE ZERO.** Which blocks make this? "Pay rates" of any record type with a clock (`declareLabourCost`), widened; no new kind, table, page or button. Can a company build the same without us? Yes, in Customize. Proof: Kiln loads, Glaze batches and Clay mixes, types no code names.
**A company adds this by** letting a rate be for work and ticking what it may name, **sees then** jobs costed with the closest rate, **and without it** an hour costs what the person's own rate says, as today.

## Grants: none
No function, login, right or role is new for anybody, nothing opens in the real sign-in (the kind stays closed). Three functions a login could call already are stated again with the same names, arguments and checks: `platform.labour_rate_apply` refuses more, `platform.labour_rates_for_record` tells less, `north_star_internal.labour_cost_for_record` is the same figure and tells how many entries count at a person's own rate. Six inner functions are stated again, seven are new, PUBLIC nothing. One column: `cost_hours.rates`.

## Where BOOKS-CHECK-0 was wrong
"By person and day only" is not so: MADE-COST-1 (0406, on main) already let a rate name choices and links of the record, picked the closest, and gave jobs and made goods one rule. Built here is what was missing.

## What a person gets
1. **Any field.** A rate may name up to three things: a choice, yes/no, text, number, amount, day or link, of the record the hour runs on or of a record it links to ("Kiln: Size"). Not offered: what fills itself (a stage, a worked-out value, a number given by itself), times, measured quantities, texts over 500 characters, lists over 20 choices. 2 and 2.00 are one number; capitals and blanks at the ends of a text say nothing; a value the field cannot hold as typed is refused, never rounded.
2. **Two rates equally close are refused and named**, whatever days they start: "it would be as close as the rate from 2031-05-01 for Kiln: Size: Large". The way out it says: first a rate that names both. A later day decides only between rates for the same thing.
3. **What is in the books stays.** An hour that waits on an account or is in goods keeps the rate and currency it was put there with, for the next press and on the job's page. Taken back whole, it is asked again: the way to put a wrong rate right.
4. **Who sees what.** The two rights by name are unchanged. A rate about a linked record is added only by who may read such records; list and refusal show such a value only to who may read them. A rate that names anything of a person's record is that person's and never booked. A field a rate names cannot be hidden from a role (the existing rule finds it).
5. **Before something a rate may name goes away** the approver, and the page that rolls back, read: hours not in the books go to the next closest rate, or are named as without one. No rate and no amount is told there: who approves may have no right to rates.
6. Beside the job's labour: how many entries count at a person's own rate, which goods never take. Only where rates are for work.

## The closest
As 0406: most named, then the person, then the later day. The price list refuses what is equal; it can go by the day because a person ranks its lists. Rates have no rank, so (design read, M1) the day decides only between rates for the same thing. One place decides (`labour_rate_for_hour`), one place asks it (`labour_hours_rated`), for jobs and for goods. Rates written before stand as they are; the next raise of one asks for the closer rate first. Two that become equal by a later merge of records go by the last written.

## Figures, exact in the tests
2 h at 40.00 and 1 h at 25.00: 105.00 on the job and 105.00 in the goods. One of two pieces finished: 52.50 in stock; Large corrected to 45.00, then to 30.00 USD: the job still shows 52.50 and the next finish makes 105.00. 2 h waiting at 40.00, the rate dated back to 70.00 and the grade changed: nothing to book; one hour more at 90.00: 170.00. 40.00 gone and 25.00 for everybody: 80.00 becomes 50.00; with none, missing.

## Design read
REVISE at 21ca965960 (`claude/review-COST-RATE-1-design`), all four musts and the shoulds taken, no second read. S1: said beside the figure. S2: see Left out. S3, S5: said in the refusal. S4: one written form. S6: below. S7: the review of a press says it where an older press kept no rate.

## Size (this sandbox)
One job with 5,000 hours among 105,000, 500 rates: 0.4 to 0.5 s (2.4 s before hours that say the same were asked once). A job with 50 hours: 0.05 s. Adding a rate: under 0.04 s.

## Controls (`test/evidence/COST-RATE-1.expected-red.json`)
Eight, each run red for its declared reason and restored: equal on any day, two people at once, the kept rate, the right to the linked record, the value not told, one company, a number never rounded, a person one link away. Twelve older ones (six of LABOUR-COST-2, six of MADE-COST-1) follow their text to 0408; all twelve run red again.

## Gates (this sandbox: Node 22.22.2, PostgreSQL 16 without Docker)
- **New, on PostgreSQL:** `cost-rate` 10, `cost-rate-books` 7 (both again after the last change of the migration).
- **The full rounds of 0220 and 0406:** `labour-cost` 10, `rate-asks` 7, `made-cost` 10, `-corrections` 14, `-beside` 10, `own-equipment` 11, `-beside` 10.
- **Beside it:** time-rules 7, clock-corrections 16, merge-clocked-time 5, merge-records 15, kept-at-change 13, stock-finish 3, task-journal-labour 1, record-parts-rights 5, step-buttons-clicks 8, universal-calculations 7, cost-home-books-rollback 5, batch-276-finish-rollback 4.
- **Every unit, compiler and integration file: 699.** Eight were red in the wide run. Two were mine, cured: the word pins of the drafter (one kind moved, compared kind by kind with the base) and the decision for two new keys of the language. The other six ran out of time or memory beside the others and are green alone; `performance-budget` was red once alone too, then green twice with the times of the base.
- Types of both projects, eslint, the check of document names, prettier, boundaries, app release check, `regen-shared --check`, `check-expected-red.sh`, schema snapshot: clean.
- **Architecture:** 52 of 55 files run; red only for this machine: `dependency-boundaries` 3 and `repository-hygiene` 1 (no Docker), `ci-checkout` 1 (a shallow clone). **Not run:** `test-lock-observability`, `preflight`, `record-claim-fidelity`; `check-records.sh` stops at the shallow clone.
- `rate-asks`, one test changed: two of its rates were equally close and are refused now.
- **Not verified:** hosted CI, a real browser pressing the wider "Add a pay rate" (the page was rendered and read), a real model.

## Left out
- Something of the person who clocked ("Trade: welder"): that record is not the hour's (S2). Such a rate would be a person's and never booked.
- "More than 5 t": a yes/no the company sets says it. Two links away. Ending a rate from a day. A tie between two records both merged into a third.
- A text that happens to hold a person's name cannot be recognised; the box says "never a person's name".
- "Up to three" stands, as on main.

## Decisions
- A linked value nobody offers any more is shown to nobody. A text is kept in small letters, and listed so.
- `labour_rate_about` is gone, `labour_rate_value` stands in its place.

## For the join
0406's texts of nine functions move to 0408; who restates one of them starts from there: `labour_rate_said`, `labour_rate_facts`, `labour_rate_apply`, `labour_cost_for_record`, `labour_rates_for_record`, `cost_hours_of`, `cost_now`, `cost_hours_keep` (and `labour_rate_about`, dropped). Twelve controls of LABOUR-COST-2 and MADE-COST-1 point there.

## Test it yourself
1. Customize, "Pay rates" of a type with clocked time that links to another: people, "Yes" for work, tick a field of the linked record. Approve.
2. On a record press "Add a pay rate": 40.00 for one value; again 25.00 for the same value and a kind of work. Clock 2 hours and 1 hour: labour is 105.00.
3. Add a rate for the kind of work alone, from any day: it is refused and names the other. Add nothing for the person: nobody's pay is told.
