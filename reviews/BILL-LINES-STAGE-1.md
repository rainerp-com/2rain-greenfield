Verdict: REVISE
98531b003644f5264361ec40fbf26f87b154ed91

First round. Read: the packet's own changes (41284b110..98531b003). Run: the page's own functions (`stoppedSources`, `moveBillStopWarning`, `billStopSentences`) with node on hand-made designs, with the catalog parser stubbed. No database.

**In short:** the press itself is right. No wrong amount is posted, nothing is billed twice, no right or boundary is widened. What is wrong is what people are told at Cancel and at Issue: in the packet's own main path an amount is lost without a word, and a good invoice is called impossible to issue. That is the point of the packet, so it goes back.

## Blocking

**1. With chosen stages, Cancel says nothing about a draft that it makes impossible to issue, and Issue then says the opposite of the truth.**
`apps/web/src/bill-stage-words.ts` (`if (open.status === 'none') continue;`), `unbilled-lines-read.ts` (`WHERE NOT released`), `stoppedSources` (`ended`).
- Design: the Builder's own order with Open and Closed ticked (the record's "Test it yourself" step 1). Cancelled has no way back there. The ticked stages are also stored as the limit of the draft (`apply/document-generation.ts`, `holdStateIds`), so Issue refuses the draft once the order is cancelled.
- Order of CAD 45. Press Bill lines: a draft of 45. Press Cancel: nothing is said, because "everything is drafted". The 45 can now never be issued. With 45 on the draft and 10 not drafted, Cancel says "Not billed yet: CAD 10.00"; 55 is lost.
- The warning itself leads there: "Press “Bill lines” first if something is still owed." Doing that and then cancelling gives exactly this dead draft.
- Issue then shows "Issue unavailable" with "Order 1 is Cancelled. This draft was made before that. Issue it only if the customer still owes it." It cannot be issued. The true way out (a typed invoice) is not said. Run and seen. Claim 6 ("now says which record and why") is untrue here.
- The same without a cancellation: only Open ticked, a draft made, then Close. Nothing is said at Close. (Issue's words are true in that case.)
- BOOKED-STAGES-1 had this lesson already: `move-unbilled-warning.ts` always speaks when a stage limit ends the billing, because "a draft nobody issued" is lost too.
- Fix: when the move leaves the stages a draft may be issued in, count unissued drafts as not billed, say so, and advise to bill AND issue first. In `stoppedSources` choose the words by whether Issue is allowed (the stored limit), not by `ended`.
- Tests: chosen stages without Reopen: drafted 45, Cancel names 45; 45 drafted and 10 open names both; Issue after it says that it cannot be issued and how to bill. Today's test of chosen stages has a Reopen, so it never meets this. One control for each.

**2. Issue tells people that a good draft cannot be issued, because it asks every button of the record and not the one that made the draft.**
`bill-stage-words.ts`, `stoppedSources`: it takes every billing button of the source that writes this invoice type, and the first that is stopped speaks.
- A job with "Bill lines" (no stages) and "Bill time" approved in one stage, both onto the same invoice type. Live designs can have this today; the repository's own fixture does. Job Open, Bill lines pressed, press Issue.
- The confirmation reads: "Job 1 is Open; bill its time once it is Closed. This draft cannot be issued before that." The draft holds only lines, and Confirm works. Run and seen.
- The same when Collect or Generate charges made the draft and the record also has a stopped billing button.
- Fix: ask only for what is on this draft: the supplied rows know their button (`supply_key`) and their own limit (`hold`). A draft whose review succeeded must never read "cannot be issued".
- Test: both buttons, a draft of lines only, job Open: Issue says nothing about time.

**3. Cancel counts a line as billed although a person took it off the draft, or removed the draft.**
`unbilled-lines-read.ts`: "billed" is every supplied row that is not released. Archiving the invoice line or the whole draft releases nothing; only the next press does (`docgen-bill.ts`: `shown`, `onDraft`; `docgen-bill.test.ts`, the A7 case, removes one by hand).
- Order of CAD 45, drafted, the draft line removed by hand, Cancel: nothing is said, 45 is billed nowhere. With a second open line of 10 it says 10.00 instead of 55.00.
- It breaks the file's own promise: "never a smaller amount and never 0". The packet's rule then refuses the press that would have drafted it again.
- Fix: count a row only when it is issued or stands on a live draft (what `suppliedLineStates` answers for the press), or answer without an amount. Test and control for both forms.

## The points asked
1. **The rule for "cancelled".** A finished record in a live design stops being billed when its last stage was given the meaning Blocked ("Failed", "Not repairable", "Stopped"): the diagnosis fee or the hours on it are refused from the first day, and nobody approves that. It is what the brief decided, and it is loud, with the reason and a way out. Tell the owner in the release notes. The other side is honest: a stage with a way on (also "Archive"), or an end without a mark, is still billed, and the author and the approver of a new button read it. A record page does not say it, and the record admits that. A record made in the stage: only cancelling moves in, or Blocked; same answer.
2. **Doors.** The button, Confirm, a direct request, the assistant and an automation share one executor each for lines and time. The stage is read inside the transaction, and the record is held FOR SHARE at the same revision before anything is written for good, so a cancellation in between is refused. Lines and time both do this; only lines have the two-connection test. Collect and Generate charges keep their own stage limits and are untouched. A second button has its own stages: the owner's choice.
3. **Issue.** Drafts without chosen stages are still issued; with chosen stages they are refused outside them (as before). Way out: press the button, the lines leave the draft, type an invoice. The words do not say so (defect 1).
4. **Amount and right.** Asked under the person's own rights to the record, its lines and the invoice; anything refused gives no amount. Voids free their lines and count again. Credits do not, which is right. Tax is left out and said. Wrong only as in 1 and 3.
5. **Later changes.** No byte of an old design changes (`gate` only when ticked). The approver reads a new cancelled end, a way back and an added stage.
6. **Claims wider than their tests.** Claim 5 "The amount leaves out what is on a draft": no test has a draft beside an open line. Claim 6: chosen stages are tested only with a Reopen. Claim 7 is honest (lines only).

## Not blocking
- Somebody who may issue but may not open the order is told nothing at all about a cancelled record; say it without a name ("A record this bills ...").
- A line taken off by hand is reported on a cancelled record as "it changed after it was drafted".
- "Bill time" warns at Cancel also when no time was clocked.
- `hasStageMeaning` for the approver does not leave out retired lists; the runtime reads only the release's own. No case found.
- No control for: no amount without the right to read invoices, and the changed line of a cancelled record. The brief asks one control per rule.

## Controls
The nine are genuine by reading; each `original` occurs once. Not run.

## Join notes for BATCH-259
Tried with `git merge-tree` against the branches as fetched. All: `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts` (regenerate; shards 265 and 266 are provisional), `ai-draft-kinds.ts`.
- **BILL-TAKEN-1 / RETURN-CREDIT-1.** By hand: `docgen-bill.ts` (two places: the imports, and `pending`/`ready`), `document-generation-draft.ts` (7 places), `linked-document-draft.ts`, `customize-screen.ts`, `component-registry.ts`, `app-server.ts`. `ready` no longer exists: `if (stop && (pending.length || stop.ended)) refusals.push(stopped())` must stand after the taken units are collected.
  **Merges silently wrong:** the block `if (stop?.ended)` joins without a conflict and says `covered.add(lineId)`, but there a claim is one slip line: it must be `covered.add(unitId)`. It must also treat a taken quantity that no longer equals what is out (`row.quantity`) as moved, and use the taken words. The packet's record says "the rule holds there without more code": not so.
  **Also silent:** `unbilledLinesRead` answers `withheld` for `taken`, so Cancel gives no amount. `lineBillingMember` has a different third argument in each branch: a wrong order drops the stages or the total. Ticked stages must reach the taken button in `withLineInvoice`, or every stage is billed.
- **RETURN-CREDIT-1.** By hand: `composed-application-runtime.ts` (keep both imports), `component-registry.ts` (`recordAdditionControls`: keep `previewAddReturnCredit` and the stage controls, two arguments). `record-additions.ts` joins by itself: check that `stages` is still an allowed key and that `savedRecordAdditions` reads them from the billing member, not the credit one.
- **INVOICE-WORDS-1.** By hand: `docgen-bill.ts` (one place; keep `let wordless`, drop `ready`), `document-generation-draft.ts` (8), `customize-screen.ts` (5; the "Choose the discount" page must carry both the stages and the words), `ai-draft.ts` (2).
  **Merges silently wrong:** its refusal at Issue says "Use “Bill lines” again to draft it as it is now, then issue the invoice". For a record in a stage that is not billed, the press takes the line off instead. That sentence must ask `billStop`.
- **GREEN-TAG-1, BOOKING-EDGES-1.** By hand in `surface-runtime.ts`: `heldWarning` takes the operation there. Keep all four parts (their conditions, held money, time, lines) and pass that operation to `moveBillStopWarning`; at Issue keep `stoppedOfDraft` beside `heldWarning(operation.operationId)`. Taking either side whole loses a warning without an error.
- **ONE-DOOR-1.** No conflict, no shared file. It changes the state writer: run "Cancel and Bill lines at the same moment" again after the join.

## Not verified
Nothing was run on PostgreSQL or in a browser: the two-connection test, the journey, the controls and the gates are the lane's word. Defects 1 and 2 were seen in the pure functions with stubbed views; that Issue refuses in defect 1, and all of defect 3, are from reading. The assistant's drafting, the shard timing, and whether a change waiting for approval during the upgrade must be read again were not checked.
