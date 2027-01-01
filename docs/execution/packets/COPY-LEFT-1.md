# COPY-LEFT-1: a button copies what is left; totals over records; a stage and a button in one change

Status: BUILT, 1 January 2027 (read once at 6ca6839d08: REVISE, one must; cured, that difference to be read)
CI tier: pull request
Branch `packet/COPY-LEFT-1`, on `packet/BATCH-307` 955b5576ec. No migration, table, right, login, function of the database, kind of change or package.

## For the owner
- A button that makes a record can copy only what is left: 20 ordered, 12 arrived, the next arrival opens with 8. Pressed again it says "nothing is left. Every line has all it needs." and makes nothing.
- What a line has may be a total that the page works out from linked records, or a figure made of such totals. It is read at the press. Two people who press at once never both take the rest: the second is told that something changed.
- Whoever may not see everything such a total counts is refused, without a number.
- A company that has records can add totals and figures that are worked out when they are looked at. They count what is there already.
- A value that is written when a record is saved still cannot be put on a type that has records. Customize now says so in words when the change is drafted, not when somebody approves it.
- One change can add a stage and, after it, a button that makes a record.
- What opens: the choice "Worked out at the press" in the form of the button, and totals on types with records. The worst it could do: copy too much or too little into a new draft, which a person still reads.

**RULE ZERO. Which blocks make this, and can a company build the same?** The button that makes a record, totals of linked records and stages, all from Customize. No type is named in the program; the proof is a made-up business of wishes and crates.

## What was wrong, and the cure
1. **What is left.** The "short" copy took two stored numbers. `haveFieldId` may now name a total of the line. One rule says which ones (`shortfall-total.ts`), for the form, the change and the compiler: sums and counts of records and figures made of them, of the same kind and unit and with no more decimals than the field it goes into. Refused in words: money, clocked or booked time, a window of dates, TODAY, smallest and largest.
   - `readFigureOf` works it out as the record's page does. The press compares every line's figure again under the key of the source (`linesAsTheyStand`).
   - The new line names the line it came from, or the figure would never count it and the next press would copy the rest again. The form writes that link by itself (`shortfallLink`). A button that may be pressed again is refused unless its figure adds up the field that the difference goes into (`shortfallCountsProblem`, asked by the change and the compiler). Found by the click test: until then a button made in the form took the rest twice.
   - A figure without a value is refused and names the line; it is never taken for nothing.
   - `seesWhatIsLeft` reads one line as the person before anything is said, also before the words that a figure has no value. Of one press for many linked records it asks the ones the person may open.
   - A total with a condition does not count a fresh line that does not meet it: the review says so and promises nothing. A figure over two links of the new line is refused in words.
   Withheld, or over the person's own records alone: refused.
2. **Stage and button.** Readers of the live design carry the field that a stage is kept in. `extendLifecycle` left it there with the old stages, and the button's check then met two versions of it. It is taken out when a stage is added and made anew, as `put-away.ts` does.
3. **Totals on records.** ADR-0094 refused every change of a total while records exist. No record holds a total that is worked out at the look, so nothing can be stale. Refused as before where a value written at saving reads it, through any number of figures (`heldByARecord`). Amendment in the ADR.
   - The handoff's suspicion about "The bill comes first" is not so: it adds no worked-out value, and goes live over arrivals. "List price" and "Billed and open" failed in a company with orders: for the totals, and because both fix the currency of an order when it is made. They say now that saved records keep theirs, so all three go live.

## Critical, for the read
Quantities into stock papers (1); which changes may go live over records (`derived-value-admission.ts`, asked by approval and by the swap) (3); what a refusal tells (1).

## Proof
- PostgreSQL, made-up types: `copy-left-press` (12 of 20, a figure with a fraction, the same press again, taken back, six presses at once, a figure without a value, somebody without the right, somebody who sees only their own records of what is counted), `copy-left-goes-live` (through Customize on a company with records). The shipped starter: `copy-left-starter` (three later ways over an arrival and an order).
- Unit: `copy-left` 4 (the compiler, the form, the review, every refusal), `stage-and-button` 1 (red first with CANON_STATE_FIELD_COLLISION).
- Neighbours, green: PostgreSQL `docgen-raise`, `document-from-source`, `derived-chains-customize`, `line-pricing-posting`, `totals-rule-size`; unit `docgen-customize`, `customize-forms`, `customization`, `design-writes`, `closed-parts-kept`, `made-totals`, `role-reads`, `line-prices`, `derived-chains`, all five `starter-*`, and others that name what changed.
- Controls, seen red and restored: `cl-rest-taken-twice`, `cl-figure-told`, `cl-no-value-is-nothing`, `cl-stored-reader-forgotten`, `cl-line-link-forgotten`, `cl-uncounted-let-through`, `cl-empty-figure-told`. All older ones still find their lines.
- Types (both projects), eslint and prettier on what changed, `regen-shared --check`: clean.
- Run again on the merged tree: build, both type checks, the naming check, the three PostgreSQL files, both unit files, `general-blocks`, `repository-hygiene`, `record-names`, `role-reads`, `design-writes`, `closed-parts-kept`, `docgen-customize`, `customize-forms`, and `cl-figure-told`. The other neighbours and controls ran before the merge.
- One press for two linked records, each with its own rest: in `copy-left-press`.
- All unit suites ran at 6ca6839d08: two reds of this piece (the packing and the times of test files), cured. Three files were ended for want of memory there and run alone after it; three of `zone-data-entries` need the pinned Node.
- Browser: `copy-left-clicks`, made in Customize and pressed twice.
- NOT run: the whole database and browser suites.

## Left
- What is needed has to be a stored number. Amounts of money, and a value of the record itself (not of its lines), cannot be copied as "what is left".
- The key holds presses on the same source apart. Somebody who adds or changes a linked record by hand in the same moment is not held; the new draft shows its numbers.
- What a press made counts as soon as the total counts it. A total of certain stages alone does not count a fresh draft, so a second press would take the rest again. The form says so.
- Values written at saving are not worked out again for saved records: issued papers among them would change.

## Test it yourself
1. Two types with lines, "Wishes" (Wanted) and "Crates" (Came), and a link "Of" from a crate's line to a wish's line. On the wish's lines the total "Came so far".
2. Customize, "A button on Wishes creates a Crate": copy the lines, needs Wanted, has "Came so far", difference in Came, every press creates another.
3. A wish of 20, a crate of 12 that points at it. Press: a crate of 8. Press again: nothing is left.
