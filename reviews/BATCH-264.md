Verdict: ACCEPT
5b6e929a597044c4a01412c99d57d1f0fd86a979

Join review, round 1, by reading only. Base origin/packet/BATCH-263 (fe176fb12). All five pieces joined at f8524433b; the later
commits pack shards, re-point two controls, correct comments and one guarantee (read: true), and bring FEE-28-1's final record. No code changed after the join. The pieces themselves were not reviewed again. **The joined code is right by reading. The batch is not
finished**: see "Before it lands".

## Blocking defects in the join
None found.

## What a join can break, and what I found
- **A side lost.** Every line the pieces added under packages, apps, migrations, test helpers and unit tests is in the head, except lines whose
  migration number changed, and the list of numbers in `line-host.test.ts`, which was joined by hand and holds 193, 196 and 199. The one product
  conflict, `docgen-open-drafts.ts`, is solved by meaning: LEDGER-ENTRIES-1's shared read `draftedRows` now uses MANY-MAKERS-1's faster reader.
  So the list's plan and the bill press look for open drafts with the same question.
- **Functions restated from an older text.** None. `ledger_write_entry` (0272) starts from 0210, its last definition. `ledger_entry_planned` is
  made in 0272 and replaced in 0273. `open_item_supply_lines` (0275) is 0262's body plus the one new rule, compared line by line. The three
  `docgen_*` functions had one older definition, 0160. 0274 and 0275 touch nothing of 0272 and 0273. The four files equal the pieces' files byte for byte.
- **Old names.** No file names `0272_docgen...` or `0273_billed...` any more; comments, guarantees, controls and records follow. The schema
  snapshot holds the new table, column, index, trigger and 14 functions; it was merged, not yet made again.
- **Reader numbers.** 196 (FEE-28-1) and 199 (MANY-MAKERS-1) are apart, above 193, and both are in the register.
- **Stricter compile checks.** Nothing that could be live before is refused: MANY-MAKERS-1 refuses a second button only when a change is saved.

## Locks
- MANY-MAKERS-1's new key of the shared draft is taken by a list with its other keys, sorted, before any row: same order as by hand (bill, then
  draft). Bill clocked time takes its own key first and the draft key second; a list would do it the other way round, but it cannot be a step.
- BILLED-CHARGE-1 adds no lock. MANY-MAKERS-1's key of a source (0274) hashes the same text as the list's key, so a list holds it already.
- After its plan a list still waits for the key of each billed source line (0262), and Issue now also takes it for a line on two old drafts. The lane
  has corrected the three texts that denied it (c0feec934). Worst case: the database ends one of two people, who reads "try again".

## "What is already billed on this line?" Four answers, and whether they fit
| Who asks | Counts | 
|---|---|
| MANY-MAKERS-1 (0275) | live rows that take one record whole, on a draft or issued, any type of bill |
| BILLED-CHARGE-1 | live ISSUED rows that name the record, only for types a Collect button takes |
| FEE-28-1 | its own coverage per rule, period and percentage; its rows are not "whole", so 0275 never refuses rent beside its fee |
| Entry plan (0272) | what THIS transaction supplied; refuses an invoice line that bills goods taken by quantity |
A void sets `released_at`, and all of them then read the record as free. They do not contradict each other. Known and unchanged: a price rule and
a line button on the same work do not know one another.

## One example through all five (before tax; day 100, week 400, 28 days 1,000; 12 %)
1. Day 18, Generate: 1,200 is capped at 1,000.00, fee 120.00: invoice A 1,120.00. Button Hours 3 x 90 = 270.00, button Costs 40.00 + 15.50 =
   55.50: one draft B, 325.50. A charge collected: C 150.00. Rent and buttons do not share a draft (each looks only for its own).
2. Pressed again: nothing due, nothing added. Issued: receivable 1,595.50, one entry each. A list that issues one of them AND takes a slip at cost
   plans both entries.
3. Edited: the charge to 180.00 is refused and names the invoice; so is Archive. The hours line to 4 is refused where the button declares the lock
   (the fixture does; Customize offers none, see small point 2). Return corrected to 9 days: owed 600.00 + 72.00 = 672.00, 448.00 too much, nothing more billed.
4. Voided: mirrors of the same amounts; all rows are free. Billed again: 672.00, 360.00 + 55.50 = 415.50, 180.00; together 1,267.50. No line stands twice.

## priced-supply
By reading: it was red from MANY-MAKERS-1's second migration on: its fixture billed one line table onto two types of invoice, which the ruling of 2026-12-23
(one line, one bill of any type) forbids. The cure is 369d6ddef, and it is in this head (it came with 1d8fd9d77). It is right: the short bill is
now made from another order, the refused second bill is asserted, and the order of buttons lets the older pairs stand as recorded ones. The code was
not bent. e1aacd46c on EVERY-LINKED-1 says the same; it is only a record. The new assertion `/already/` is loose; ask for the invoice's name.

## Changes after the pieces were accepted
- FEE-28-1, fdfae4e09..e2ea586cf: right. When a draft's time is of an older form, its percentages are drafted again too. Issued lines are not
  touched (`!line.issued` stands before it), and an issued line of the older form is still refused first. The rest is wording.
- MANY-MAKERS-1, 1d8fd9d77..70aa142bb: test helper and one control text; no product line.

## Before it lands (work the lane still has, not faults of the join)
1. MANY-MAKERS-1's record says IN PROGRESS and holds @@CONTROLS@@ and @@GATES@@. Fill them, line 3 BUILT.
2. The batch record, the PostgreSQL run of the example above, the undo after a real merge, and the note to run `open_item_billed_twice` once for each
   company after installing. None is in this head.
3. Make the schema snapshot again. Run `priced-supply`, `step-posting-locks`, `mirror-undo-*`, `docgen-bill`, `many-makers*`, `billed-charge`,
   `reached-percentages*`, `three-in-one-*` on this tree.

## Small points
1. `lockOpenDrafts` locks drafts of the button's own type only. A press can now also take lines off a REMOVED draft of another type. Same result: "try again".
2. A line billed by "Bill lines" from Customize has no lock: after Issue it can be changed, or archived and typed again and billed twice. Older than
   this batch, but MANY-MAKERS-1 makes such buttons more common. Decide it with EVERY-LINKED-1.

## A finished base for the lost-unit trial?
**The code: yes. The commit: not yet.** Give the builders the commit after the lane's BUILT with a green full run on GitHub, on a main that holds 263
(it does not yet). For both builders: a charge that Collect billed may not leave its billed stages or be archived while its invoice is issued.
So a "Report lost" must not close it after Issue, and Undo voids the invoice first and only then takes the charge away.

## Controls to run on GitHub
6,353 controls at this head; every mutated text stands exactly once, every named test file exists, none was dropped. 80 are new and 63 changed:
- New, all: LEDGER-ENTRIES-1 (22), LEDGER-ENTRIES-2 (29), MANY-MAKERS-1 (18), BILLED-CHARGE-1 (5), FEE-28-1 (6).
- Changed: the 51 that moved from 0210 to 0272 (ACCOUNTING-1 19, CLOSE-1, DEFERRED-REVENUE-1, G12, INV-BOOKS-RECEIVE, JOB-PROFITABILITY-1 2,
  ME-3a 5, OO-1 7, POSTING-RULES-1 3, REVERSE-1 5, X21 2, X22 4); BILL-TAKEN-1 `taken-returned-then-shipped-again`, `taken-billed-other-way`;
  X5-DOCGEN-3 (4); `step-number-series-first`; `invoice-words-stage-before-change`; `bc20-reached-form-billed-on`;
  `eo18-reached-line-without-its-start`; `ci9-shard-estimate-table-drift`; `evidence-download-unbounded`.
- Unchanged, but their fixture or guard changed: PRICED-SUPPLY-1 (those on `priced-supply.test.ts`), X5-DOCGEN-2 (the two on the invoice guard).
- First, because the join itself touches them: `open-draft-not-first` (its read changed), `mm-line-on-two-types`, `docgen3-store-key-by-operation`,
  the two of BILL-TAKEN-1, `fee28-old-percentage-holds-the-draft`.

## Not verified
Nothing was run: no test, control, build, type check, snapshot or timing. 22 kill names are built while the test runs and were not matched by text.
That rent and buttons never share a draft is read from the two searches, not tried.
