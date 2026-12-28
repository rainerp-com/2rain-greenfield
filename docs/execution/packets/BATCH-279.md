# BATCH-279 — seven accepted pieces joined on top of batch 278

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/BATCH-279` from `packet/BATCH-278`; main at `213eb83f9`, which holds 277 and 278, is merged. Integrator lane: no new feature. Critical: money, stock, bookings, permissions. No new role, permission, ledger role, account or tax rule; no question for the owner.

## Pieces
| Piece | Joined | Migration, reader | For the owner |
|---|---|---|---|
| RENT-STOPS-1 | `91f158e2e`, BUILT | 0356, operation 262 | A hire knows four moments: out, stopped, collected, back. The charge ends when the customer called it off or it was fetched, not when it reached the yard. |
| FACTS-OF-DATES-1 | `fcf5f4564`, record finished here | 0357 and 0358, operations 263 and 264, query 256 | A formula counts months, weeks and days between two dates, or the time a machine was charged. A rule can say "When this is chosen, then that must be filled in". |
| CLOCKS-1 | `4ac3af2ce`, BUILT | 0359, operation 265 | A sum of hours shows the clock that still runs, and asks about one that was forgotten. The first clock on a job can start the day, and a person can name the work they begin. |
| SHOP-PLAN-2 | `c9d03bdd1`, BUILT | none, page 248 | The work plan books a machine and the people it needs together, and chooses among those who can do it. One yes writes the planned dates onto the work. |
| LINES-MOVE-1 | `28cbbc639`, BUILT (slice 1) | 0360, page 258 | Chosen lines of an order or a job go to another one, or to a new one, with their parts, hours and holds. Nothing billed, taken or booked is moved, and the page says why a line stays. |
| LINES-FOLLOW-1 | `14c8890fc`, BUILT | 0361, operation 266 | Lower a line and the goods held for it are free in the same save; take more back than was used and the page asks where to put it. A part can be written in words first and its item chosen later. |
| STAGE-BILLS-1 | `9a35fcac3`, BUILT | 0362, operation 267, page 259 | Finishing a job prepares its bill in the same yes. One agreed total can stand for all the work, with extras on top and lines that wait until the machine is back. |

**Join review at `221f1dad7`:** rights, database and merge ACCEPT (`origin/claude/review-BATCH-279-rights`). Money, bookings and time (`-money`): REVISE with one point, cured by its cure (a); **ACCEPT at `5d2d6a781`**. After it: point 11 below, one shorter sentence in the assistant's catalogue, tests, and 278's last heads.

## Found and changed by the join (each with a test)
1. A list that recorded a collection is not undone while the collection stands: day 9 by mistake, home day 14, 420.00 and not 270.00. After many corrections only the last stop of the hand-over that stands comes back.
2. Included hours count until the charge ended (`booking_charge_ended` in 0357): out 3 June, stopped 13 July, home 20 July is 224, not 264.
3. Named work with nobody pricing it is refused also where the item fills itself in and brings the price, or where the price has a further place.
4. A clock that runs since Monday has begun its work on Monday; a forgotten one too.
5. A record whose last held line was moved away goes on holding for lines added later, by a row that holds nothing.
6. An agreed total and what it stands for: no line leaves or comes (150.00, and 0.00), none is lowered, put back, removed or given an item, before the bill and after it. Its undo passes over the bill steps whose draft lines it takes off, and locks those drafts first.
7. A total written in words alone is billed (before, it covered the work and stood on no bill). A line that a total stands for, or that is never billed, asks for no item: not on its page, not at the button, not in "Ready to bill", not before a closing action.
8. A job under a total can be finished while a clock runs on it; the page says that the total stands for that time as well. Before, the finish was refused.
9. A link that a waiting line names may be changed later; the line waits for the one linked last.
10. A line that waits is named beside one that has no item yet, and an item not chosen makes no difference line.
11. An action sent again answers as the first time: why a step billed nothing is read before the yes and not told after it, for such a step leaves no receipt (LOST-SAYS-1).
12. The assistant's catalogue was 29 bytes over its 16 kB with batch 278 and CLOCKS-1 together. One sentence ends before its examples; the ceiling stays.

## The binding notes, answered
- **Migrations:** 0356 to 0362, no number twice; both closing functions of the staff sign-in start from the last text each time, and the last (0362) holds every row. **Readers:** above; the work plan's page reader stays 248, as ruled.
- **RENT-STOPS-1:** "counts again" only where no stop stands; by kind, one on its way back is not free; a freight of 60.00 waits for the return (180.00 of rent), also beside a total of 200.00.
- **LINES-MOVE-1:** `still` asks the agreed total; the receiving record passes `requireOneTotal`; both pass the credit limit, and an extra of 214.00 counts once at its new job. A moved line fetches no new price. A role held to its own lines moves its own and none of a colleague's.
- **LINES-FOLLOW-1:** choosing an item prices as an edit does: typed stays, untyped is asked again.
- **278:** a changed customer answers to "When …, then …", and a job of 314.00 with 150.00 agreed counts 150.00 against the new customer's limit.
- **Locks** (ADR-0094 point 9): all keys in one order (`billKeyOrder`, the total's first), charges, diaries, company, numbers, drafts, rows. Finish against a line move and against its own undo, both orders: billed once, nobody stopped by the database.

## The general rule: does a compile check become stricter for something that could be live?
Read in the code for each piece. RENT-STOPS-1, SHOP-PLAN-2, LINES-MOVE-1, LINES-FOLLOW-1: no; each new refusal needs its own new part. FACTS-OF-DATES-1: no; a stored value takes more than before (dates). CLOCKS-1: no; `clockStartProblem` asks only designs with "How a clock starts". STAGE-BILLS-1: no; a button for taken parts or time as a step was refused before and is allowed now.

## Shards
743 to 787 are new, in a fourth job `postgres-d` (`ci.yml`, 197 each at most); no repack, no shard above 1,000 s. The schema picture of 362 migrations is from a `C.utf8` cluster, `released uuid` first.

## Controls to run on GitHub
- **New, 97:** eight of the join (`BATCH-279.expected-red.json`) and all entries of the seven pieces' files: RENT-STOPS-1 10, FACTS-OF-DATES-1 8, CLOCKS-1 5, SHOP-PLAN-2 9, LINES-MOVE-1 18, LINES-FOLLOW-1 17, STAGE-BILLS-1 22.
- **Older, 114:** `BATCH-279-older-controls.md` (90 name another file, 23 another text, 1 another test).
- Longer than ten minutes (red and restored, by the times of this sandbox), 11 to 22: all of RENT-STOPS-1 but `rs1-correction-without-the-right`; `move-hold-follows`, `move-same-place`, `move-waiting-there`; `lf-lowered-frees`, `lf-only-spare`, `lf-back-exact`, `lf-back-billed`; 17 of STAGE-BILLS-1 (all on `stage-bills-*`). None above the 1,000 s of one shard run.
- Red here for their reason and restored: the eight of the join. The pieces ran their own in their lanes; the older ones were only compared with their text (`expected-red validate`: 8,202 entries).

## Gates on the joined tree
Node 22.22.2, 0 failed unless said; the last run of each. The sandbox ran them side by side, so a few hit a time or memory limit and ran again alone.
- On the last tree: types, the real production build, eslint and prettier on all 450 files that differ from main, `regen-shared --check`, `expected-red validate`, `git diff --check origin/main...HEAD`. Migrations and schema picture on a `C.utf8` cluster: 362 applied, no drift.
- Integration 483 (2 skipped, `semantic-gateways` among them), compiler 241 (1 skipped), `test:contracts` 93, agent 110, walkthroughs 513, compile-perf 5, page budget ("SPEED-1 page budget") green, no ceiling raised.
- Unit, seven parts: 855, 893, 1,063, 1,154, 1,043, 1,137, 1,011. Three of these tests were red and showed real gaps, each cured and run again: the catalogue's 16 kB, the pairs of two new parts, the list of kinds without fields. Two were cut by the sandbox and are green alone.
- PostgreSQL and browser: 122 files, 790 tests: every file of the seven pieces, the eleven `batch-279-*`, `standing-authority`, those the notes and the review name, and neighbours in bills, hires, stock, clocks, links and staff.
- Architecture 460 of 466. **The six this sandbox cannot run:** `dependency-boundaries` 17, 18, 19 and `repository-hygiene` 9 (real Docker), `test-lock-observability` 8 and 20 (a user that is not root).
- **Not verified:** the PostgreSQL and browser files that are not among those 122; the controls of the pieces and the 114 older ones on this tree; language coverage, which reads the evidence of a full run.

## What batch 281 must take from here
- The migrations end at 0362; operation readers at 267, page readers at 259, query readers at 256; shards at 787. Both closing functions of the staff sign-in start from 0362.
- A new kind of change goes on `kinds-without-fields.json` unless it adds a field; a new "is this a person" question into `standing-authority`; the assistant's catalogue has 22 bytes left of 16,384.
- `needsNoItem` and `standingOf` (`bill-rules-read.ts`) are the one answer to what a line is; a step that did nothing is told in the review only.

## Filed
- A first item for a line that a total stands for stays refused, so such a part is taken on another line.
- With "The price of an hour" read through the customer, the customer cannot be changed later: nobody has ruled on that use. The page says so.
- A deposit read from a linked record keeps that link closed, with a sentence about buttons that does not fit.

## DEBT TO REPLACE (rule zero, `lane-briefs/RULE-ZERO.md`)
Four hand-made screens come with this batch, to be made from general blocks later: "Use these dates" (work plan, SHOP-PLAN-2); "Where it is" (panel and list column, RENT-STOPS-1); "... lines have no item yet" (record page, LINES-FOLLOW-1); "Clock in on work you name" (box on a record, CLOCKS-1).

## Test it yourself
1. Customize, Jobs: "When this stage is reached, prepare the bill" for Complete, and a choice that says "Agreed total". A job with 214.00 of work and 150.00 agreed: press Complete, and read 150.00 before you confirm.
2. On that job press "Move chosen lines": it says that the agreed price stands for all of it. Take the total off, and move one line to another job.
3. Hire a pump for a week, press "Collected" on the third day, and return it on the fifth: the charge ends on the third day, and the return freight is billed after the fifth.
4. Start a clock on a job, open the job: the hours show the running time beside what is written.
