# MANY-MAKERS-1 — A second button from one kind of record to another, and one press for all linked records

Status: IN PROGRESS (code accepted; gates and controls are running)
CI tier: pending full
Branch `packet/MANY-MAKERS-1` from `packet/BATCH-263` (088454c48). Critical by content: money when the target is a bill, and the once-store of raised records. Released from the hold by the owner on 2026-12-23 for exactly these two gaps.
Two trades: a repair shop (a job bills its hours and its other costs), a project business (a project makes a job for every phase). Also a dealer (one order for goods, one for outside work). No industry word is in the code.

## Claims
1. **Two buttons, two tables, one bill.** 3 hours at 90.00 by the first, costs of 40.00 and 15.50 by the second, in either order, are 325.50 on one draft; after the first bill is issued the second table gets its own 55.50. Each line once; a void frees only its own table's lines. A press adds and takes off only its own rows.
2. **The second button has its own name, right and Task**, named after its line table. The first keeps its IDs to the byte. The IDs are given once, when the change is saved. Refused in words: the same lines, no lines (in either order), the first one's name, or another KIND of button to that type (a copy beside a bill).
3. **A line billed whole stands on one bill, of whatever type** (wrong money that was possible before this packet). The database refuses every new one, whoever made the buttons (0275); the press names the other bill by number or as a draft; Customize refuses the second button when it is saved, never for a recorded change. Old bills stay. Of two DRAFTS of one line from before, the first is issued and the second refused, naming the first, also when both are issued at once. `platform.open_item_billed_twice(company)` lists the lines that stand on two.
4. **A created record says what it answers for** (0274, `source_table`): the copied table, all of it (a button that copied no lines), or the whole linked record for every button. So a button without lines, taken back and declared again with lines, raises nothing more. Two buttons that copy two tables make one each. The rule is one database function, asked under the source's key by the writer, the restore and the press. A row from before counts for its own button, and for every button when that one is gone.
5. **One press, one record for each linked record** in the chosen stages that has none, by its link back or by the store. The Task shows them by name first and works it out again at Confirm. All or none; at most 50 to be MADE, else refused with the number; over 500 read is refused, none left out unsaid; pressing again makes the missing ones. The button on a phase and the one on its project never make two jobs for it, either way round.
6. **What a person may not see** is counted, never named, and gets nothing: they see 4 of 5, 4 are made and it says "1 more you may not see"; they see none, nothing is made and it says how many. A record of another company is in the same count, without a reason.
7. **Two buttons pressed together** share one draft: one key for the record and the invoice type, also for clocked time.

## Reviews (claude/review-MANY-MAKERS-1)
- **Design read, 11 points, built.** 1, 2: claim 4, one rule in the database. 3: the link back is required for linked records, so one made by hand or by a repeatable button counts. 4: claim 3. 5, 9: claims 5, 6. 6: a press sent again names what it made, also after a phase left its stage. 7: all keys, the pressed record's too, in one ID order, as a list takes them. 8: claim 7. 10: a due-again rule already refuses a button that makes its follow-up only once, so also this one (read, not run). 11: for (a) no reader is asked: a bill is safe by its key, and a row an older program writes has no table, which refuses rather than repeats.
- **Code review round 1: ACCEPT at b6f8fcf4b, with five things, built since:** two controls that could not go red now do, and seven more were added; the button without lines; the two old drafts; the 500; and the cost: a press asks only for its own lines, by their index. Two presses took 173 ms in an empty company and 333 ms beside 50,000 billed lines (2,550 ms before; most of that was the older search for the open draft, cured too).

## Decisions
- `perLinked` asks reader 199, a person's yes for every press, and cannot be a step of a list (a person reads the names first).
- A link inside one company is already held by the database; the company check here is a second one, tested with that key let go.
- A draft of the other type that a person removed holds its lines no longer: the next press frees them.
- Migrations are 0274 and 0275 (the next free ones, by the ruling). No right is added or widened: the new readers answer for the trusted company of the request, as the ones beside them. No row is changed.
- A second "collect" button and a second credit button stay refused: one collect takes 8 record types.

## Open, listed
- A job typed by hand after the press read its phases a second time, in the same instant, can stand beside the pressed one: a create by hand takes no key.
- A draft of a kind of bill the application no longer has (after a rollback) holds its lines; the sentence names the way out: bring that kind back.
- An older RELEASE is run (rolled back and forward, by clicking); an older PROGRAM is only imitated, by rows without a table.
- One line table billed onto two types was "the owner's choice" in X5-DOCGEN (W3a); the note says it changed.
- A billing plan and a line button may still charge the same work: they do not know one another, as before.
- EVERY-LINKED-1 joins after this: its shares give one line several claims, which its own migration already leaves out. **After installing, run `open_item_billed_twice` once for each company.**

## Controls (`test/evidence/MANY-MAKERS-1.expected-red.json`), @@CONTROLS@@
`mm-line-on-two-types`, `mm-other-button-lines-withdrawn`, `mm-two-drafts`, `mm-linked-made-twice`, `mm-older-row-forgotten`, `mm-lost-button-doubt`, `mm-stage-left-meanwhile`, `mm-other-company-made`, `mm-unseen-made`, `mm-over-the-cap`, `mm-older-runtime-ignores`, `mm-by-hand-meanwhile`, `mm-restored-beside`, `mm-press-again`, `mm-some-of-them`, `mm-lines-declared-later`, `mm-two-old-drafts`, `mm-some-unsaid`.
Re-pointed, because their function or line moved: `docgen3-store-key-by-operation`, `docgen3-line-reread-skipped`, `docgen3-plan-filter-dropped`, `docgen3-under-key-recheck-dropped`, `taken-returned-then-shipped-again`, `taken-billed-other-way`, `invoice-words-stage-before-change`.

## Gates
@@GATES@@

## Test it yourself
1. Customize, "Bill lines on an invoice": a button for the lines of a job. Open the form again: the job's second table is offered, the first is not. Name it "Bill costs", put it live.
2. A job with 3 hours at 90.00 and costs of 40.00 and 15.50: press both, in any order. One draft, 325.50. Press again: nothing new.
3. Customize, "A button on Project creates a Job for each Phase": tick Approved, put it live. On a project with two approved phases press it: both names stand there first. Confirm, then press again: nothing to make. Add a phase: only that one.
4. Or run `test/postgres/many-makers.test.ts` and `many-makers-linked.test.ts` (one minute); `many-makers-clicks*.test.ts` does it in a browser.
