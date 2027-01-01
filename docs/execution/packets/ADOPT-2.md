# ADOPT-2: the button that brings older papers into the books

**For the owner.** Your books began on 1 November. The list "Papers issued before the books began" shows an invoice of 100.00 with 40.00 paid on it, and a button.
You press it and read: 3 papers come in, customers then owe you 60.00 in the books; 4 stay out, each with its number and why ("Sales tax is inside", "Its customer was removed").
You say yes once. The page goes on by itself, a part at a time, and says how many are in. A paper that goes wrong meanwhile stays out alone; the others go.
Papers you may not see are told as a number, "3 more that you may not see; ask whoever may", and never come in by your yes.
A yes ends after a day. While a right is taken away it sleeps, and it wakes when the right is back.
**From the landing on** you notice the longer list, with its reasons. The button works in the demo sign-in alone; in the real sign-in it is **closed**, and a paper with sales tax in it still stays out until an accountant has answered.

Status: CODE FINAL (slice 2 of 5; one full run and one read follow)
CI tier: pull request
Slice 2 of `ADOPT-1-design.md`, on slice 1 at bdef2f2612. Critical: money, rights, a migration. No stop taken, no right is new.
**RULE ZERO. Which blocks make this, and can a company build the same?** A list, a button on it, and one entry of the step catalogue, `bringOlderPapersIn`. A company puts all three together in Customize; no page is made and no kind of paper is named. The tests run on made-up types.

## Claims
1. **Each paper is asked for, not only its kind**: at the list, in the plan and at every press (`isOwnRecord`, for many at once). An unseen paper is a number and no more, also where it holds back a seen one. The customer or supplier beside a paper is named by the read that asks whether this person may open that very record.
2. **Every paper that cannot enter is named with its reason before the yes**, and the others go. Papers of 0.00 and groups with everything paid are not in the list; it says how many. Income spread over months enters whole: said. A tax typed as an ordinary line is not seen by the program: the review says so and asks. "Yes" stops the act, and how such a tax is treated is for an accountant.
3. Typed balances may hold the same debt: they are shown and asked about. If papers and account differ before or after, both figures are said; before, nothing enters.
4. The yes holds the exact list. A list that changed since it was read is refused; one pressed twice does its work once.
5. A credit for lines of an entered paper is refused by naming the credit that stands by itself.
6. **An entry written inside a savepoint is the transaction's own** for all three plans (0272, 0273, 0498): a counter row that this transaction sees, whose writer is still in progress. Pressed as the login of the program.
7. The tax report, Close, an online payment and the bills of another program know an entered paper as posted.

## The new functions, and who may call each (`0521_bring_older_papers.sql`, its number is given at the join)
| Function | Called by | What it does |
|---|---|---|
| `platform.open_item_adopt_plan`, `_ties` | login `north_star_runtime`, with the right to set up the books | Reads all older papers with their reasons; papers against account |
| `platform.open_item_adopt_yes`, `_count` | the same login, for the yes of the person signed in alone | Which groups are in; has PostgreSQL count the two ledger tables |
| `platform.open_item_adopt_groups` | the same login | Several groups in one press, at most 250 papers, each whole. `open_item_adopt_group` calls it with one, unchanged for slice 4 |
| `open_item_adopt_whys`, `open_item_older`, `open_item_ties`, `ledger_wrote_here` | no login | All reasons; the papers in no books; the sums; whose a counter row is |

`_count` is an ANALYZE run as the owner of the tables, so **no login gets a right over a table**. It reads no figure out, waits for nobody, and asks for a yes that still stands.
Changed at one place each: the three plans, `ledger_adopts_complete` and `open_item_carried_with_its_money` (the design is asked once for a plan, not for each note), `ledger_start_stands`, `ledger_posting_coverage`, `pay_stand`, `opening_bills_read`.

## Time (RUN here, once, beside other work)
| Papers | Entering | One press at worst |
|---|---|---|
| 1,000 | 4.6 s in 21 presses | 0.29 s |
| 1,000, tables not counted | 71 s | 9.7 s |
| 5,000 | 55.6 s | 0.94 s |

Whoever else books in that company waits for one press at most (`adopt-many`). One press takes 50 papers; a larger group is never cut. At 5,000 the plan took 9.5 s; its two slow parts were then cured from 7.6 s to 0.75 s, measured one by one and not as a whole again. The database had 121 MB.

## Controls (`test/evidence/ADOPT-2.expected-red.json`)
Each RUN red for its declared reason, then green: `adopt-changed-since-the-yes`, `adopt-needs-a-person`, `adopt-without-the-right`, `adopt-unseen-paper`, `adopt-unseen-at-a-later-press`, `adopt-difference-not-told`, `adopt-savepoint`, `adopt-rule-once-for-a-group`. Of slice 1, `adopt-commit-check-not-asked`, `adopt-half-a-group`, `adopt-yes-of-another` and `adopt-yes-that-ended` RUN again: still red. `entryMissing`, `accountDiffers`, a use outside and a paper nobody named are a second lock; each has its test, by the owner of the tables.

## Gates
PostgreSQL 16 in the sandbox (`fake-docker.sh`), Node 22.22.2. **RUN and green:** both type checks; eslint and prettier on every file touched; `regen-shared --check`; `check-expected-red.sh`; the schema snapshot was written anew.
- New: `adopt-act`, `adopt-seen`, `adopt-many`, `adopt-beside`, `adopt-savepoint`, in shards 650, 660, 686, 688 and 714. Slice 1: `adopt-papers`, `adopt-yes`, `adopt-at-once`.
- Older, 53 files that name what is touched: the books (start, posting, close, reports, plans, mirrors, locks), open items and credits, opening bills, paying online, currencies, payment runs, lists and ready sets, roles, every table and login, migrations, the walk of the assistant. Most ran before the last change (how a name is read, and `jit = off` in two functions); the new files and `books-start-clicks` ran after it.
- `test/architecture` whole: four files of it named something to add; cured and RUN again. Eleven tests are red and stand as red of the base in the record of slice 1 (older history, a real Docker, lock observability, shard 976).
- Unit: 163 of 813 files, among them all that name the catalogue, the lists or a file touched. `step-buttons` had three red cases, cured and RUN again by name. One is red: `link-set-later` misses `workflow-answers.ts` on its list, a file this branch does not touch. Three more, about bookings, were cut short.

**NOT RUN:** the other unit files; a browser; the real sign-in, where it is closed; a full run on GitHub; `check-records.sh`. The time of 5,000 papers was not measured again after the last change. `books-hands-walk` counted 112 and 64 where the base has 115 and 68; it now says 116 and 68.

## Said openly
- **Not a step of a set yet**: a set runs a step in one transaction, and this act goes in parts. Slice 3 brings that, as the design has it.
- Customize refuses a role that sees "only its own" on a type with an open amount, so no company has one on such papers today. That case is tested by giving the condition to the act and the list; a role that may not read one kind is tested through the real button.
- The design names functions of a hosted card; they are no longer in the database, so nothing was changed there.
