Verdict: REVISE
37f34647b3577b2443b9d784a5d8f0be54a91364

Round 2 (round 1: 98531b003, kept as BILL-LINES-STAGE-1.r1.md on the laptop). Read: the packet's own changes since then, without what came from packet/BATCH-258. Run: `stoppedSources` and `moveBillStopWarning` with node on designs of my own (catalog parser stubbed). No database.

**In short:** the three defects of round 1 are cured as they were described, by the right means: the stages stored with the draft, the key of its lines, and what stands on a draft now. Nothing is billed twice or posted wrong by the press. Two sentences at Issue are still untrue in ordinary cases, and one of them sends people to type by hand what the button can still bill. Both are small and in one function. A short read of the fix is enough; no full third round.

## Blocking

**1. A draft with lines and hours is called dead when only its hours are.**
`apps/web/src/bill-stage-words.ts`, `stoppedSources` (`blocked.length`, then the stages every line shares, then `never`).
- The packet's own test design "Tasks": lines are billed in Open, Time approved and Closed, hours in Time approved. The same with "Bill lines" that names no stages, a design that can be live today. 45.00 of lines and 60.00 of hours are on one draft; the task is closed.
- Issue says: "Task B is Closed. This draft can no longer be issued. To bill what is still owed, type an invoice for its customer by hand." Run and seen, for both designs.
- It is not so. "Bill time" pressed in Closed takes the hours off (`docgen-time.ts`: `held` is false, the line is withdrawn), and the draft of 45.00 can then be issued, without any warning. Who followed the page and typed 105.00 by hand has a live draft of 45.00 beside it: once somebody presses "Bill time", the 45.00 can be issued a second time.
- The warning before Close has the same gap ("CAD 105.00 ... after this it can never be issued"). Its advice, "Issue it first", is right.
- The test "Both on one draft" only goes to a stage with a way back, so it never meets this.
- Fix: when some of the record's lines can be issued in this stage and others not, name the part that is lost and the way out: "Its time can no longer be billed. Press “Bill time” to take it off; the rest can then be issued." By hand only for that part. Likewise when each part has a stage and no stage suits both.
- Test: both on one draft, Close approved: Issue's words, then the press, then Issue of 45.00. One control.

**2. After a refusal for another reason, the page says "not done" and "Issue it only if the customer still owes it".**
`surface-runtime.ts`, the new branch on `openItem.lineSourceChanged` after Confirm, and the older one in `showIssue`.
- A job that names no stages, lines of 45 and 10, drafted. The 10 is not owed, so a person takes it off the draft. The job is cancelled. Issue: the review says "Job is Cancelled. This draft was made before that. Issue it only if the customer still owes it." Confirm is refused, because the removed line still holds its claim (`#suppliedFence`), not because of the stage.
- The page then reads "Issue: not done" and the same sentence. No reason, no way out, and an invitation to do what was just refused. The way out exists: "Bill lines" takes the claim off, then Issue works. The same after a source line changed.
- These words come from reading: the function returns that sentence (seen), and the branch shows whatever it returns.
- Fix: after a refusal use only the words that explain one (`held`, `never`). Otherwise say that a line was changed or taken off, and to press the button first.
- Test: the steps above, with a control.

## The points asked
1. **Cured in general?** With and without a way back, in both directions: yes. Two buttons on one invoice type, only lines or only hours: yes; both: defect 1. A line taken off, a removed draft, a voided invoice, a changed source line: counted as not billed, and the press agrees. A restored draft counts again. A restored line does not, and Issue refuses it too, so both say the same. One gap: an invoice whose customer or currency was changed by hand still counts as billed, although Issue refuses it.
2. **Which stages does Issue compare?** The ones stored with the draft (`hold`). Cancel, the review and the refusal read the same ones; the advice for a new draft reads the design. They cannot differ today, because a live button's stages cannot be changed.
3. **A fright for nothing:** on a record with "Bill time" approved in one stage, every ordinary Close says "After this “Bill time” bills nothing more ...", also with no hour clocked or all of them issued. It is in the record's "Left". Worth curing later: people stop reading it. **Told by nobody:** no such move found. Collected records now warn too when they leave their billable stages, which is right.
4. **Without the right to invoices:** the draft's existence, no number and no amount, on the confirmation of a move and on the board (one function). At Issue an unnamed record is said without its stage. One small leak: a person who may open the record but not see its stage field reads the stage at Issue, because it is now read by the system.
5. **Join notes:** right, but not complete; below.

## Not blocking
- The names at Issue come from a list that stops at 50 records. From the 51st on, a record reads "which is not shown to you", also to a person who may see it.
- A collected draft asks the database for each record in turn before Issue; not measured with hundreds.
- `bls-amount-without-right` covers the lines, not the figure of a draft.

## Controls
The seven new ones and the re-pointed one are genuine by reading; each `original` occurs once. Not run.

## Join notes (batch 260, after RETURN-CREDIT-1 in 259)
Tried with `git merge-tree` against b30e1ad74, d391197d1 and the other tips as fetched. The record's notes are right as far as they go. Add:
- **RETURN-CREDIT-1 with BILL-TAKEN-1.** By hand: `docgen-bill.ts` (2 places), `document-generation-draft.ts` (7), `linked-document-draft.ts` (3), `customize-screen.ts` (3), `component-registry.ts` (3), `app-server.ts` (2), `ai-draft-kinds.ts` (2), `surface-composition.ts`, `composed-application-runtime.ts`.
  **Merges silently wrong, not in the record:** `sources()` in `unbilled-lines-read.ts` treats every button that is not `relation` as clocked time. A taken button gets the key of the hours: its own lines have no button, so a cancelled record is not named at Issue, and hours can be laid to the taken button. It must ask `billKeyPrefix` for `taken` too.
  **Also silent:** `billedNow` does not compare the quantity taken with what is still out, so goods that came back count as billed although Issue refuses them.
  In the record already, and still needed: `covered.add(unitId)`, the ticked stages in `withLineInvoice`, `$taken` in `billedNow`.
- **INVOICE-WORDS-1.** `suppliedLineStates` needs a sixth argument there (`suppliedClaims`): the compiler stops it. Pass the real claims, or a draft whose words were corrected counts as not billed. **Silent:** the record says "this packet's refusal comes first". With defect 2 that hides INVOICE-WORDS-1's good sentence ("A billed line was taken off this invoice by hand ...") behind the untrue one. The stage goes first only when the stage is the reason.
- **GREEN-TAG-1, BOOKING-EDGES-1.** `heldWarning` has four parts after the join, not three (their conditions too), and takes the operation; pass it on to `moveBillStopWarning`.
- **ONE-DOOR-1 (d391197d1).** Only `reachability-producers.ts`. Run "Cancel and Bill lines at the same moment" again.
- **BATCH-259 as it stands:** `surface-composition.ts` (one place) and the shard files.

## Not verified
Nothing was run on PostgreSQL or in a browser: the 13 tests, the journey, the 16 controls and the gates are the lane's word. That "Bill time" frees the draft in defect 1, and the refusal in defect 2, are from reading. The speed of the new read before every move was not measured.
