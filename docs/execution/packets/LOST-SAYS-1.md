# LOST-SAYS-1 — a list of steps says what happened, in the company's own day

Status: BUILDING (code complete, gates running)
CI tier: pending full
Branch `packet/LOST-SAYS-1` from `packet/BATCH-276` 45ab775a9 (all 17 pieces joined), later heads merged. Critical: money, stock, bookings (part 7). No new role, permission, ledger role, account or tax rule. No question is open.

## What it does, by part
1. **The company's day.** One helper, `packages/runtime/src/company-time.ts`: a day in words ("3 December 2026"), or day and time, in the company's zone. A closed period that ends with a day is said by that day. Every page sentence that showed a UTC time or a stored date-time takes it: closed stock and accounts, transfers, counts, journals, lots, charges so far, tax settings, signatures.
2. **True reason.** A review has 5 s for a statement and 15 s in all; a slow step ended it there, and every such end was called "Something changed". Now it is said whether time ran out or somebody else works on the same records. A review tries once more by itself, with the limits of the yes (10 s, 30 s); it writes nothing. A yes is not repeated. A change by somebody else keeps today's words and never passes.
3. **Repeated press.** The same request is told from its own receipts: the same steps, each by its own name, each note only to who may read what it is about. After an undo it says first that it was taken back since, with what and when. It does nothing again, and bills nothing that it did not bill then.
4. **Tax code in the review:** each line shows the code that the company's rule gives it, as the issued invoice then has it.
5. **Who comes second** reads who did what, and what became of the record by its name ("Loader U1 is “Lost” since then"), read under their own right; without it, today's sentence. The same where somebody changed a linked record between the review and the yes.
6. **"A draft invoice exists"** where the lines go onto a draft, with the total of all that stands on it. Where all of them stand on a draft already, the page says that nothing is billed here and that this draft is not issued; before, it promised to issue it.
7. **Locks:** the table below.
8. **Generic:** 2, 3 and 5 stand in the shared list, and are proven with a repair shop's "Finish job" beside a hire's "Report lost".

**From the orchestrator's note.** (a) A list with followers took the diary of a linked booking before the coverage of the charges, other lists the reverse; both have the order below now. (b) The place of a lost unit is refused with the true reason: "This was reported lost on 3 December 2026, so it lies nowhere and its place cannot change. Nothing was changed. Take that report back where it was made; its place can then be changed again." Migration 0348 adds one reader for that day, `north_star_internal.unit_lost_on`, for the module runtime alone.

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

Whoever needs something of an earlier row only later asks for it without waiting: "try again", never a circle. A list with followers takes the company before 6, as the planned visits of a hire do (RECORD-FOLLOWS-1).
**What was wrong.** (1) An undo took the unit's diary after its row: beside a later booking that is cancelled PostgreSQL ended one of the two. (2) A report held the order and then wanted the open draft its rent goes onto, which Issue held: a real deadlock, not known before. (3) The two lists of the note. (4) An undo locked the added line after its order. This one could not be made red: a report also takes the stock key of every loss line, so the two queue there; the order is right now and has a test.
**Race tests** with two sessions, both seen to wait by the database before the held lock is let go: the two crossings, the two lists of the note, and all 15 pairs of report, undo, Generate, Issue, Return and exchange.

## Test it yourself
1. Close the stock of a day (stock settings), then report a machine lost on an earlier day: the page names the closed day as your calendar has it, with no "UTC".
2. Open "Report lost" on one hire in two windows as two people and confirm both: the second reads who did it, a moment ago, and that the machine is lost.
3. Press "Bill lines" on a repair job, then "Finish job": the page says that a draft invoice exists already and that this action does not issue it.
4. Open the page of a lost machine and change "Kept at": it says since when it is lost, and what to do. Take the loss back and ask again.
5. In a company with sales tax, "Report lost": each line of the invoice shows its tax code before you confirm.

## Controls (`test/evidence/LOST-SAYS-1.expected-red.json`, 4)
`ls1-`: the-diary-before-the-unit, charged-drafts-first, charges-before-diaries, stored-notes-for-their-readers. Repaired, same claim, new text: `lu1b-repeated-press-called-changed` (now: a request sent again bills nothing that it did not bill the first time; proven with figures in `lost-says`) and `taken-notes-in-refusal` (spacing only).

## Gates
RUNNING

## Decisions
- The page repeats a review, never a yes: a yes may have been carried out although the answer was lost; the person presses again with the same request.
- A record's name comes from the reader's own read of it; the press itself hands over IDs and stages.
- Where a company has no calendar, a time is shown with "UTC" behind it: nothing else is known.

## Filed
- Times that stay UTC because no company is known there: the times of changes in Customize, and date-time fields in lists.
- "for this jobs" in the sentence about the draft takes the record type's own plural label.
