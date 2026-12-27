# LOST-SAYS-1 — a list of steps says what happened, in the company's own day

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/52060747394
Branch `packet/LOST-SAYS-1` from `packet/BATCH-276` 45ab775a9 (all 17 pieces joined), later heads merged. Migration 0354 on this tree. Critical: money, stock, bookings (part 7). No new role, permission, ledger role, account or tax rule. No question is open.

## What it does, by part
1. **The company's day.** One helper, `packages/runtime/src/company-time.ts`: a day in words ("3 December 2026"), or day and time, in the company's zone. A closed period that ends with a day is said by that day. Every page sentence that showed a UTC time or a stored date-time takes it: closed stock and accounts, transfers, counts, journals, lots, charges so far, tax settings, signatures.
2. **True reason.** A review has 5 s for a statement and 15 s in all; a slow step ended it there, and every such end was called "Something changed". Now it is said whether time ran out or somebody else works on the same records. A review tries once more by itself, with the limits of the yes (10 s, 30 s); it writes nothing. A yes that ran out of time is repeated once by the page with the same request key (`invokeReviewed`, from LOST-UNIT-2): if the first one was carried out after all, the second only reads its answer, so nothing is done twice. A change by somebody else keeps today's words and never passes.
3. **Repeated press.** The same request is told from its own receipts: the same steps, each by its own name, each note only to who may read what it is about. After an undo it says first that it was taken back since, with what and when; an undo belongs to the last press of the action, so an older press that still stands is not called taken back. It does nothing again, and bills nothing that it did not bill then.
4. **Tax code in the review:** each line shows the code that the company's rule gives it, as the issued invoice then has it.
5. **Who comes second** reads who did what, and what became of the record by its name ("Loader U1 is “Lost” since then"), read under their own right; without it, today's sentence. A stage is told only while the record has it. If the first press was taken back meanwhile, that is said, and that the action can be done again; if the record moved on, that last move is told. The same where somebody changed a linked record between the review and the yes.
6. **"A draft invoice exists"** where the lines go onto a draft, with the total of all that stands on it. Where all of them stand on a draft already, the page says that nothing is billed here and that this draft is not issued; before, it promised to issue it.
7. **Locks:** the table below.
8. **Generic:** 2, 3 and 5 stand in the shared list, and are proven with a repair shop's "Finish job" beside a hire's "Report lost". The undo of a list that ends no booking never worked (an internal error, "a part of it was refused"). It does now for what is posted: the invoice is void, the parts are back. One that also **moved another record** ("Back in service") is refused before the yes, by the step's name and with what to do by hand; so is one with a step that has no way back (a slip left waiting, a clock, a new record). Only a loss is taken back all the same, for nobody can do that by hand: which linked record stays as it is, and what to press on it, is read before the yes. A step that moved another record counts also where it was taken off the list since: it stops the undo of a job, and is named in that of a loss.

**From the orchestrator's note.** (a) A list with followers took the diary of a linked booking before the coverage of the charges, other lists the reverse; both have the order below now. (b) The place of a lost unit is refused with the true reason: "This was reported lost on 3 December 2026, so it lies nowhere and its place cannot change. Nothing was changed. Take that report back where it was made; its place can then be changed again." Migration 0354 adds one reader for that day, `north_star_internal.unit_lost_on`, for the module runtime alone; the day is the one of the booking it was lost on, in that booking's own zone.

## The one order of locks (ADR-0094 point 9, for all that is done to one hire)
| # | What is taken | Report | Undo | Generate | Issue | Return, exchange |
|---|---|---|---|---|---|---|
| 1 | stock identities (item, place, number), sorted | x | x | | | x |
| 2 | the press's own request | x | x | x | x | x |
| 3 | the serving release | x | x | x | x | x |
| 4 | turns: engines, shared drafts, customers, sorted | x | x | x | x | |
| 5 | coverage of charges: the record, then its lines by ID and plan | x | x | x | | |
| 6 | diaries: owners of linked bookings, then booked units by ID | x | x | | | x |
| 7 | the company, its number series | x | x | x | x | x |
| 8a | open drafts the lines or charges go onto or stand on, before all other rows | x | x | x | x | |
| 8b | rows, deepest type first: lines, units and places, then their record | x | x | x | x | x |
| 9 | the invoice's number, the journal | x | x | | x | |

Whoever needs something of an earlier row only later asks for it without waiting: "try again", never a circle.
**What was wrong.** (0) A list without followers took the company and the series (7) before the diaries of the booked units (6), one with followers after them; both take 6 first now (`lockStepKeys`; its one caller is `#lockStepList`, so this holds for every list of steps, also outside this piece). (1) An undo took the unit's diary after its row: beside a later booking that is cancelled PostgreSQL ended one of the two. (2) A report held the order and then wanted the open draft its rent goes onto, which Issue held: a real deadlock, not known before. (3) The two lists of the note. (4) An undo locked the added line after its order. This one could not be made red: a report also takes the stock key of every loss line, so the two queue there; the order is right now and has a test.
**Race tests** with two sessions, both seen to wait by the database before the held lock is let go: the two crossings, the lists of the note and of the review (the second on the company's own row), and all 15 pairs of report, undo, Generate, Issue, Return and exchange.

## Test it yourself
1. Close the stock of a day (stock settings), then report a machine lost on an earlier day: the page names the closed day as your calendar has it, with no "UTC".
2. Open "Report lost" on one hire in two windows as two people and confirm both: the second reads who did it, a moment ago, and that the machine is lost.
3. Press "Bill lines" on a repair job, then "Finish job": the page says that a draft invoice exists already and that this action does not issue it.
4. Open the page of a lost machine and change "Kept at": it says since when it is lost, and what to do. Take the loss back and ask again.
5. In a company with sales tax, "Report lost": each line of the invoice shows its tax code before you confirm.

## Controls (`test/evidence/LOST-SAYS-1.expected-red.json`, 9)
`ls1-`: the-diary-before-the-unit, charged-drafts-first, charges-before-diaries, the-unit-before-the-company, stored-notes-for-their-readers, an-undo-leaves-no-machine-out, a-step-gone-since-counts, a-loss-can-always-be-taken-back, a-step-gone-stops-no-loss. Repaired, same claim, new text: `lu1b-repeated-press-called-changed` (now: a request sent again bills nothing that it did not bill the first time; proven with figures in `lost-says`), `lu2-who-was-first-under-own-read`, `lu1b-changed-steps-unseen` and `taken-notes-in-refusal` (spacing).

## Review
REVISE at bc0f5b7e2 (`origin/claude/review-LOST-SAYS-1`): B1 (a stage that is over) and B2 (an undo of another press), no money, stock, booking or right wrong. Both cured as asked, and its four filed points and the tests owed with them: `lost-says`, `lost-says-locks`, `lost-unit-bare`, `company-time`.
REVISE at 526b0d449: all of that cured; two new points in the undo of a list that ends no booking (which record a step moved was found by a guess; the job did not have its machine again). The ruling's cheap way was taken: such an undo is refused in words, so nothing is guessed and no machine is left without its job. `lock-order.test.ts` holds that every list takes its units' diaries inside `lockStepKeys`.
REVISE at dda891fb9, two small points in `press-steps.ts`, cured: a step taken off the list since the press is found in the press's own change document (`storedSteps`), and a loss is never refused for a linked record. The words of a refusal say "moved another record" only where one moved, and end with how the job itself goes back.
REVISE at 5ab1c7c55, one point, cured: the two together (a loss whose step on a linked record is gone from the list since) no longer refuse; what the press had and stored is told, not the list of today. No further read of this branch: it is read with the join of batch 278.

## Gates
Run in the lane; product code last changed at fb5778677.
- Types and Prettier over the whole tree, ESLint on every touched file: clean. `regen-shared --check` current. `expected-red validate`: OK, 7971 entries. Schema picture: 348 migrations, no drift.
- Unit, architecture, compiler and integration at fb5778677: 8532 tests, 8521 green, 8 red. Two are the compile budget, green alone on an idle machine (`compile-perf-combined` too: 5 of 5). **Six this sandbox cannot run:** three of `dependency-boundaries` (real Docker), one of `repository-hygiene` and two of `test-lock-observability` (a user that is not root).
- PostgreSQL at fb5778677, own files: `lost-says` 18, `lost-says-locks` 11, `lost-says-pairs` 8, `lost-unit` 11, `-pages` 11, `-bare` 13, `-dates` 8, `-ahead` 2, `-taxed` 2, `lost-of-several` 9, `-locks` 3, `batch-276-lost-beside` 5, `-lost-money` 6, `-lost-free` 1, `-undo-order` 3, `-undo-choice` 3, `kept-at-change` 13, `migrations` 10 (with the C order of names, as in the picture). Neighbours there: `step-actions` 11, `step-posting` 7, `linked-step` 14, `-return` 7, `approved-linked-step` 8, `bill-taken` 23, `record-follows` 9, `transfer-in-books` 7, `prepaid-costs` 16, `delivered-unit-invoice` 3. At earlier heads of this branch, 33 more files (steps, followers, several units, stock, counts, bills, tax, assets, merges). In all 61 files, green in the end. Red on the way: runs that ended for want of memory, three whose migration was edited under them, `step-actions` (a repeated press left out the record it had made; repaired), and tests of this piece that shared a world with too little stock or another case's bills.
- Browser: `lost-unit-clicks` 1, `record-follows-clicks` 5, on the installed Chromium instead of the pinned build.
- Controls: all 9 and the four repaired ones red for their reason and restored; five of the nine at 526b0d449 or before, the text they stand on unchanged since.
- **Not run:** the other PostgreSQL files and browser specs, and the older controls (their text is checked). They ride the batch.

## Decisions
- Giving a machine back to its job in an undo needs which move had taken it, which `record_hold_write` neither tells nor takes; so it is refused, not half done.
- The record itself comes first: who comes second reads what became of it before what became of a machine it is linked to.
- A record's name comes from the reader's own read of it; the press itself hands over IDs and stages.
- Where a company has no calendar, a time is shown with "UTC" behind it: nothing else is known.

## Filed
- An undo of a list without a loss that drafted charges and issued none leaves them on their draft invoice, without a word; nothing is billed twice.
- What a press moved (`movedWith`, for one sentence) is found by its transaction; after a restore from a dump it could name another machine. The entry the press stored would tell it.
- An undo of a list that ends a booking still leaves, without a word, a clock or a new record that a step of it started. No design of today has one there.
- Times that stay UTC because no company is known there: the times of changes in Customize, and date-time fields in lists.
- "for this jobs" in the sentence about the draft takes the record type's own plural label.
