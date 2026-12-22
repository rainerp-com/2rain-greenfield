Verdict: REVISE
dfc735e1a9122529ed0dd0f715234d3711c18c75

First round, by reading. Read: the eight own commits after e1395cabb, and what the merge e1395cabb changed by hand (test lists and shard numbers only; nothing dropped). Pure functions were run in a folder of my own.
One silent defect blocks. The arithmetic, the once-only rule within one invoice type, the company borders and the pay-rate wall hold.

## Blocking
**B1. Hours drafted on an invoice type the button no longer uses are lost without a word once that draft is deleted.**
`docgen-time.ts:383-398`. The press looks up its draft lines only in the line table of the invoice type the button bills NOW (`suppliedLineStates(client, storage, issue, ...)`). A line it does not find there is counted as "covered", like an issued one. The comment says "its hours stay billed there", but nobody checks that the other draft still exists.
- Example: the owner publishes "Bill time" onto "Customer bill". A press on Job 1 drafts 2 h at 90.00 = 180.00. The owner sees it is the wrong invoice type, rolls the change back in Customize, and publishes "Bill time" onto "Service invoice". They remove the line from the unwanted draft, or archive that draft (both are allowed on a draft, and neither releases the supplied row).
- "Bill time" on Job 1 now says "No new time to bill on Job 1.", today and always. 180.00 is never billed and nothing says why. Only putting the old design back frees it, and nobody is told so.
- While the old draft still exists the sentence is the same: it does not say that the hours sit on another draft.
- Collect already solves exactly this (`docgen-collect.ts:726-746` and `780-820`, tested in `billable-sources`): it looks in every invoice type, releases the row when the draft or its line was archived ("would strand the record as billed forever"), names the draft while it is live, and only keeps a line covered when no type holds it. The new press lost that rule.
- Fix: the same rule here. Look up unissued rows in every invoice type of the release. Archived document or line: withdraw the row (its line lives in the other type's table, not this one's) and bill the hours now, with a note. Live draft of another type: keep it covered and say on which draft the hours are. Found nowhere: keep it covered, but say so.
- Tests: two invoice types, press on A, change the button to B; (a) draft A live: refused, draft A is named, nothing is drafted twice; (b) draft A archived, and the same with only its line removed: the hours are drafted once on B, 180.00; (c) the button put back on A: still once. One control that counts every unknown line as covered again.

## Must be done in the same round (not silent, or only until the join)
- **Hours left out are not said on the page.** Four hours clocked, one of them after the approval: the press bills three and the page says "Bill time: done" (`surface-composition.ts:5630`; nothing in `apps/web` reads the notes on this branch). The approver's text and claim 3 promise "left out and named". The record admits it. So: this packet may only join WITH PRICED-SUPPLY-1's page part, and a test must read the sentence on the page, not `pressed.notes`. Correct claim 3 until then.
- **Long refusals show nothing useful.** `plain-refusals.ts` drops any refusal over 600 characters; the press joins up to 4 refusals and 4 notes. Four people without a rate on a job with a 50-character name is over 600, so the page shows its general message and nobody learns whose rate is missing. Use `oneSentenceEach` and `briefName`, as already ruled for BILL-TAKEN-1.
- **Approval withdrawn after drafting has no test and no control.** The code is right: `apply/document-generation.ts` makes the approved states the hold states, and the issue refuses while the job is in none of them. Dropping `approved?.states` from that one line would let unapproved time be issued with all tests green. Test: approve, press, reopen, issue is refused; press again removes the line and says so; approve again, press, issue works. One control.
- **Which rate holds is not said where the owner chooses it.** The approver's text says it ("read at each press ... a draft follows it at the next press, and an issued invoice never changes"); the form only says "at a selling rate per hour". A rate raised between clocking and billing also bills the older hours at the new rate: say that on the form.

## Not blocking, one line each
- "N entries are not approved: clocked after X was approved" is also said when the change history does not show when the record was approved, or for the same second. Then it is untrue; give that case its own sentence.
- The approver's text says who may press, but not that the press reads the rate table (or the linked record) without checking that person's own right to read it. The Collect text does say this.
- The older-records warning that "Bill lines" gives is skipped for time (`existingRecordSentences`). A job whose labour was typed and invoiced last month still offers its clocked hours. The text only says "use one of the two".
- `record-additions.ts` `billed()` counts the time button as a button that bills the type's lines, so "add an invoice to lines you already have" is no longer offered after it. Bill lines stays available in its own form.
- The binder accepts typed `holdStates` wider than the approved states (raw change only; neither form nor drafter can write it, and the approver's text shows it). Refuse it.
- A published button's rate, rounding and detail cannot be changed (as for Bill and Collect), yet the refusal above 200 lines tells the person to "bill one line per person instead". Say who can do that.
- Entries that come to 0.00 are repeated at each press; correct, but on a line-per-entry design three entries of 5 seconds at 1.00 are never billed, while one total line may be.
- For the owner, change nothing: a plain rate has no currency, so 90 is sold as 90 of the record's currency (CAD or USD). The approver reads this; the form does not say it.

## Worked out and right
- 90.00 an hour, exact: 7 min 10.50, 14 min 21.00, 15 min 22.50, 16 min 24.00, 61 min 91.50. By quarter hours: 22.50, 22.50, 22.50, 45.00, 112.50.
- Three entries of 4 minutes on one day: 18.00 exact, 67.50 by quarter hours (each entry is rounded, as the form says), the same with one line or three. Rounded once per entry, the cent once per line, half to even (30 min at 100.01 = 50.00).
- Two presses, two people: one lock per record is taken before the entries are read, and the draft lines are worked out again each time; no overlap found. Issue beside a press: the withdrawal of an issued line is refused and everything rolls back.
- Void frees the hours. The key names record type, clock block and record, no button and no invoice type; the block's ID is fixed per type, so a rollback or a new button does not bill issued hours again.
- An ended entry cannot be corrected, split, moved or deleted today (0133 knows only clock in and clock out). A test fails on the day that changes.
- Running clocks are left out. Time over midnight counts on the day it started; seconds are the difference of two UTC instants, so a clock change adds or removes nothing.
- Pay rate: no code path reads it. It is not in the form, drafter list, line, notes or errors, and nothing shown lets a person work it out. A person without the right to see the time can bill none and is told nothing.
- "Invoiced from this record" finds these lines by the record as their source and by the fourth place of the key.
- Relation bills keep their digest; Collect and rate plans are not touched; only a design with a time bill gets the new rung. No third pricing engine: rate lookup, cent rounding and once-only rows are the existing ones. No industry word in runtime code (the drafter text's "work order" is old). No migration, grant, tax or variance choice.

## Tests and controls
- All seven controls remove what they name; each `original` occurs once. The re-pointed `docgen2-line-revision-unfenced` is the same mutation. A script over the 232 older mutations in changed files found none whose text was lost. No older test was weakened.
- Missing: controls for B1 and for the withdrawn approval (above). `two presses at once` uses one person; the lock has no control.
- 300 seconds: `three-in-one-repair` took about 205 s here and 237 s before with other work beside it, above the 200 s this round asks for; it can pass 300 s on GitHub. Split it with THREE-IN-ONE-1's round. `time-billing` (2 min) is fine.

## Join notes
- **PRICED-SUPPLY-1:** join it first or together (page notes). Time notes are plain strings: turn them into `PressSentence`, store with `storedPressNotes`. `about` knows record types only, not the right to see time: the note with a day and a duration needs that right, or a plain form without them. Keep the refusal of priced line types for `lines.kind: 'time'` (a time line writes its amount itself); `pricedBillProblem` and the new `copy` test are for relation lines only. Both change `docgen-bill.ts`, `render.ts`, the drafter text and the control in `X5-DOCGEN-2`.
- **BILL-TAKEN-1:** the same type `DocumentGenerationRelationLines`, the same unions (`lines`: relation, taken, time; `earned`: field, pressDay, worked, taken), `billDeclarationDigest`, `billKeyPrefix` and the same guard lines: keep all three kinds. `openDraftsOf` must also be asked for `['$taken', type]` from the time press, and the taken press must ask for `['$time', type]`; otherwise one job gets two invoices. Its migration replaces `open_item_supply_lines`: time rows carry no quantity claim and a source without a revision, which must stay allowed.
- **RATE-CARD-1:** both take surface reader 145 (`BILLING_LINE_WORDS_SURFACE_READER`, `DOCGEN_TIME_SURFACE_READER`): renumber one. Both change `render.ts` and `ai-draft-kinds.ts` in different places.
- **BILLING-FOLLOWUPS-1:** no shared rule (rate plan charges only, migration 0241); `render.ts`, shard numbers and test lists clash.
- **THREE-IN-ONE-1:** its next round edits the same setup, the repair journey and row R3; 29 own types.

## Not verified
- Nothing was run on PostgreSQL or in a browser; the red and restored runs, gate counts and times are the lane's own.
- That a rollback followed by another invoice type goes through review in the browser (B1's path was read in code: rollback exists in Customize, removing a line of a draft is allowed, and releases nothing).
- Whether every engine that moves a record's state writes the state in its change history in the form the approval check reads; when it does not, the time stays unbilled and the untrue sentence above is said.
