# TOTALS-RULE-1 — a rule that reads a total, and a limit on what other records may take

Status: DESIGN (for one independent reader; the parts it does not touch are being built)
CI tier: pull request
Branch `packet/TOTALS-RULE-1` from `packet/BATCH-286`, with `packet/PROVE-1` merged. Critical: every write.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The total of linked records (exists), the validation block (widened) and the action rule (widened). Yes, on any record type; no type, page or field is named in code.

**GRANTS: none. MIGRATION: none** (0476 is not used). The limit reads the record's own tables with the rights the writer has today.

## What was wrong (from the code)
1. The local demo server never says that it narrows no query, and a rule's total then fails closed (`#authorizeAggregateRead`). This is fault 4, and also why no new line could be saved (fault 2).
2. A new record has no children, so its total is known without reading anybody's records; today the right to read them is asked all the same, and a person without it cannot save a new record.
3. A move hands the rule no reader of totals (`guards`), and neither do a line a button or template makes, a filled line, and a header that is worked out again (`ASK_RULE_READS`).
4. Nothing asks a rule of the record that is taken from when the records that take are written.

## A. Rules read totals wherever a rule is asked
- The demo server states that it narrows nothing, which is true. Any other server that says nothing still fails closed.
- A create: count and sum are 0, least and most are absent. No right is asked, because nothing is read.
- One total reader for every writer: create, change, move and its preview, a line of a button, a template or a fill, a link set later, a line that goes to another record. The right is asked as today: the person's own, in the record's company, at the locked policy version.
- An action rule may be about a total alone ("wrong pairs at most 0"); it is asked on the stored record at each press. A save rule still needs a field of its own, or it would never be asked on a change.
- Who may not read the total is refused as today, without a figure.

## B. One new rule form: a limit on what is taken
**"[Total] may not be more than [a field or another total of this record]."** It is stored as a validation rule of the record that is taken from, marked `taken`: total, at most, field or total, plus the names of both for the sentence. A new kind of change, `limitTaken`, sets it, changes it and takes it off. Why not `addValidation`: that kind only adds, is open to staff, and this must stay closed and must come off again. It stands with the other rules on the same page of Customize.

**When it is asked.** In the five writers of `module-runtime-interpreter.ts` that every stored value passes (`insertRecord`, `updateRecord`, `setArchiveState`, `setRecordLink`, `transitionRecordState`; `keepApprovedAmount` stands in the same places). So: create, change, move, archive, restore, a link set later, a line moved, a step, a template, a fill, an import, a workflow, the assistant.
- On a record that is counted: for the record it named before and the one it names after.
- On the record that is taken from: when its field or its other total changes.

**What is compared.** Room = limit minus total. A write is refused when the room after it is below zero AND smaller than before it. So a frame that is over already (the rule came later) can always be brought back towards its limit, never further over it. An empty limit field means no limit. A counted line whose amount is still empty takes nothing until it is filled in; then it is asked.

**When in the act.** Once, at the end of the press, on what the whole act leaves: an edit that raises one line and lowers another is judged by its result. A writer outside such a press asks at once, so no writer can go unasked.

**What a person reads.** The company's own sentence, then: "20 is left: “Quantity” is 500 and “Called off” is 480." On the frame itself: "“Called off” is 480 already." The figures are told only to a person who may read the frame, the total's records and every field in the sum, in that company; anybody else reads the company's sentence alone. The limit itself holds for everybody.

## Two people at once, and the one order of locks
- Before the write, the record that is taken from is locked `FOR NO KEY UPDATE`: the lock a totalled line already takes. The total is read in a later statement, so it sees what the first person saved. A transaction that is not READ COMMITTED would not see it: refused.
- Order: the counted record itself, the record it is a line of, then the records it takes from, sorted by type and record id. Several lines written in one press have theirs locked together, sorted, before the first line.
- A press that later needs one that sorts before one it holds does not wait: it takes it at once or refuses with "Somebody else is changing the same record at this moment. Nothing was changed; do it again." Among limits there is therefore no circle of waiting.
- Not covered: other row locks that a list of steps takes first. There PostgreSQL ends one of the two after a second and nothing is saved, as today.
- A chain of totals that leads back to its own type is refused in Customize.

## Refusals in Customize, in words
- The total and the limit differ in currency or unit, or are the same total.
- The total is of clocked time, bookings, what a button made, or a total of totals: a write there takes no lock on this record.
- The counted records, or the stage the total counts by, are written by an engine of the platform, not by the actions of the record: the limit would not be asked there.
- The rule is there already, or taking off one that is not there.

## Levels, and links on lines
One limit is one level: the records that name the one that is taken from, by a link or as its lines. A link on a LINE works the same: "a call-off's line against the line of the frame". For more levels a company adds one limit per level. A total of totals is refused.

## The rest
- **Once-only**: a press sent again is answered by its receipt, before anything is asked.
- **Undo**: taking a call-off back gives its room back. Restoring it is asked like a new one.
- **The design changes**: a limit added where a frame is over already changes no record; see "what is compared". A total or field a limit uses cannot be taken away under it (the compiler refuses, as for every rule).
- **Companies**: total, lock and figures stay in the record's own company, by the company column the link carries. For a record all companies share, the total counts all of them; the figures are told only to who may read them all.
- **Release check**: made-up records are not asked (as `linksJudged`); an older runtime cannot open such a release (operation reader 284, provisional).
- **Cost**: nothing for a type without a limit. Otherwise per record taken from: one lock and two totals over the index on the link. To be measured with 10,000 records.
- **Closed**: `limitTaken` waits for a review of its own (`STAFF_KINDS_AFTER_OWN_REVIEW`).

## Left out
A warning instead of a refusal; a margin ("5 % over is fine"), which a company makes as a field of its own; the room as a column on the papers (PROVE-1, another gap); limits over the platform's own bills and stock.

## Questions for the reader
1. "Never further over, always back": right for lowering a frame that is over already?
2. An empty amount takes nothing: or should an incomplete call-off stop the next one?
