Verdict: ACCEPT
c20747de6e061bcbfe56d987af7eb4f09cf0e748

Independent review, round 4. The verdict is for part 1 (c20747de6). Part 2, the join, is judged apart below: it is nearly whole at the tip 24c500730, but it is not closed. The tip had not moved when I finished. Rounds 1 to 3 are kept as `.r1.md`, `.r2.md` and `.r3.md`.

## 1. Part 1: ACCEPT, no blocking defect
Round 3's defect is cured at its cause, not at its symptom.
- Every supplier must now state whether its words name the billed thing (`ReplacedLine.names`, never optional): Bill lines and Collect yes, Bill time yes (as ruled), Generate no, Bill what was taken no. Where they do not, the billed record itself is compared (texts, numbers, dates, choices, links).
- A unit exchanged during a hire leaves the record as it was. Generate now asks the bookings' own history since the draft (`serviceUseSameThings`). An exchange, another booking, or more history than one page counts as another thing. A return, a pause or a changed time leaves the words.
- I rebuilt my own random model for the new rule and ran it on the tip's code: 6,077 presses over five kinds of button. Never did words about one thing stay on another, never were typed words lost without being quoted, and no line was missing or doubled. The 11 cases it did list are my model writing "2.0" for "2": the words went and were quoted, the safe side.
- A stored cursor of another kind cannot reach the history question: Customize cannot change what a live price rule reads.

Small, for the record, none blocking:
- A booking for a class that gets its unit after the draft reads as another unit: words quoted, not lost.
- A record of two bookings of which the first is cancelled after the draft, at the same quantity, reads as the same thing: words about the cancelled unit stay. Rare.
- More than 1 MB of booking changes since the draft makes the press fail (`booking.usageLimit`) instead of answering "another". Practically out of reach.
- Two items with the same name and no code are not told apart by Bill lines and Collect. Known and listed.

## 2. A changed link
Done. `invoice-words-other-link.test.ts` changes the link through a real operation with its change document. The control `invoice-words-another-link` takes the links out of the comparison, and the test then finds the old words.

## 3. Part 2, point by point (24c500730)
| Point of the ruling | State |
|---|---|
| Merge of RETURN-CREDIT-1 | Done up to e1a45e308. Its round 4 (tip b24f89289) is NOT in |
| Own copy of 0255 deleted | Done. `0261_supplied_quantity_claims.sql` is the only one |
| Reader above every family | Done for its own tree (179), but the number must change, see 4 |
| `asDrafted` with the real claims, and a test | Done and right. Test in `bill-stages`, control `invoice-words-corrected-still-drafted`. The stock position and the open drafts pass real claims too |
| All lines looked at before one reason is said | Done and right |
| A stage before "changed", also for Collect | Done and right, one test each, control `invoice-words-stage-before-change` |
| BILL-LINES-STAGE-1's words after it | Done. The stage is said once, and named only to a person who may read such records |
| One test for each order | Mostly: stage before changed, removed before stage. No test for an edited line or a changed customer together with a stage |
| Merge of duplicates against a press, two connections | Done, both orders, no circle. In both orders the merge ends as "look again", so a merge that goes through is not raced |
| Last commit `review round 3 done`, record closed, gates of the joined tree | MISSING |

One choice to confirm. The ruling puts the stage before a changed OR REMOVED source. The lane puts what a person did to the invoice (line edited, line taken off, customer changed) before the stage. That follows BATCH-260-NOTES. On the page nothing is lost, both sentences stand there. The assistant says only the first: for a cancelled order with a line taken off by hand it says "use Bill order again", and only that press then says "Reopen first". I find it acceptable.

## 4. What part 2 still needs, exactly
1. Merge RETURN-CREDIT-1 as it stands now (b24f89289, or later). A trial merge has no conflict. It brings two fixes: round 4 part 1 (2b9839756) and a merge that no longer tells of a return to a person without the invoice right (3c2b51bf3).
2. Merge BATCH-260 as it stands now (bbdf07244). Conflicts only in `ci.yml`, `package.json` and `run-matrix.sh`. It changes `billing-generate.ts` ("a credit already given is not owed again"). That merges silently and does not touch the words, but run `invoice-words-rates` and `invoice-words-charges` after it.
3. Reader 179 to 183 if it joins batch 261 as planned: SERVICE-DUE-1 keeps 179, RETURN-CREDIT-1 takes 180 to 182. Git shows no conflict for this, since the constants stand in different files. FREIGHT-COST-1 holds 176 today and moves above it.
4. Shards again by the script, and the matrix lists.
5. Gates on the joined tree. The record names none: only part 1 was run. At the least: typecheck, lint, `bill-stages`, `invoice-words` with its four sister files, `merge-owed`, `bill-taken`, `bill-taken-credits`, `time-billing`, `ready-to-bill`, unit and architecture suites.
6. Controls run red on the joined tree: the two new ones, `-line-named-to-readers-only`, and the older ones whose text was moved (`bls-refusal-reason-hidden`, `taken-line-total-listed`, `s3b-issue-fence`). The record also lists 11 of this packet's controls as not run again since round 2.
7. The closing commit, and Status in the record.

Good to have: an edited line, and a changed customer, each together with a stage.

## 5. The merges: nothing lost
- BILL-TAKEN-1, BILL-LINES-STAGE-1, TOTALS-SHOWN-1, TOTALS-KEPT-1 and ONE-DOOR-1 are whole ancestors of the tip. I read every line that the tip removes against its merged parent e1a45e308: each is replaced by this packet's own form of it. No test title of theirs is gone, and no conflict mark is left.
- A cancelled order's line that is taken off still quotes its typed words.
- `bill-stages`' older test of a line taken off by hand now expects this packet's sentence, as the notes rule.
- The page's "Issue unavailable" uses the wider list of plain sentences. That list includes the ledger ones, so none is lost.

## 6. GENERAL RULE and controls
- No stricter compile check on anything that could be live before. Every new refusal looks only at `words` or at `draftNameFieldId`, both new in this packet. The rule on required fields of a collected line became looser. A button without words keeps its digest and its payload.
- Controls: all 5,904 with a text in the evidence folder were counted at the tip. Every original stands exactly once (two point to files outside my copy). No name is used twice. The six new ones of this packet break what they claim, by reading.

## 7. Join notes
- FREIGHT-COST-1: `open-item-capability-executor.ts` conflicts only in the import list; also `plain-refusals.ts` and `surface-composition.ts`. SERVICE-DUE-1 and READ-RIGHT-1: shared lists and test files only.
- A write that raises a billed line's revision without a change document makes Issue refuse corrected words. It is loud, never silent.

## Not verified
The typecheck of the ten source files joined by hand, with all they import, is clean at the tip; test files were not typechecked. Nothing ran on PostgreSQL or in a browser. The booking history and the race of a merge against a press were read only, and no control was run red by me. Merges with the neighbours were tried as text.
