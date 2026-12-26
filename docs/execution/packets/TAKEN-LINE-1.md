# TAKEN-LINE-1: parts on a job: a line with parts out, a part added later, two on the shelf of five, what is still to come at the end

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51888075373
Branch `packet/TAKEN-LINE-1` from `packet/BATCH-270` at `50bda0f31`. PROOF-2: REPAIR S26, S30, S35, MAKE 23. No migration, permission, grant, role, account or tax rule. No question for the owner.

## What it does now
- **(a) A line with parts out keeps asking for them.** The line is read before the write and again after it, in its transaction (`line-stock-out.ts`). Refused when the write leaves it below what is out and not put back. The words name the line, the number out and the button on the slip. Every door runs through the same place: form, import, assistant, a linked step, a line's own step, a copied list, a line calculated from its record.
- **(b) A part added to an open job is held by its save** (`holdSavedLine`), as far as it is free, and the hold follows its line. The save is never refused for it.
- **(c) Two of five:** where lines can be ordered for, the opening holds what is there and an arrival holds the rest. Elsewhere it still refuses, word for word.
- **(d) What is still to come is said before the yes** to a move that ends the need, and the person chooses: keep it as free stock (chosen beforehand) or take it off the order, by the order line's own Update or Remove, with the person's own rights and in the order's own stages.

| Case | Before | Now |
|---|---|---|
| 5 needed, 5 out, lowered to 1 or removed | saved | refused, names 5; 4 put back: 1 is allowed, 0 is not |
| job open, a line of 2 added, 20 free | held 0 | held 2, free 18; removed: held 0, free 20 |
| 2 on the shelf, 5 needed, Open | refused, held 0 | held 2; 3 arrive for it: held 5; another job: 0 free |
| ordered 5, received 3, Close, "take it off" | order 5, 2 to come | order 3, 0 to come; "keep": order 5, 2 to come as free stock |
| 2 straps and 3 bolts held, approval declined, one line touched, approved, Start | 2 and 3 held | the same (round 1 held 2 and 0) |
| job of 5 held, then Paused, line lowered to 3; or removed | 3 held, 2 free; 0 held | the same (round 1 refused both) |

## Review round 1 (REVISE at `3b68a810f`): what changed
- **B1.** After a declined approval a save holds nothing until the approved move holds for every line (`holdsForSavedLines`, asked again under the record's lock).
- **B2, rule J.** Where lines can be ordered for and the design does not say that the stage holds, a line can be lowered and taken off as before. The refusal is left only where the older code refused too.
- **Smaller.** Where nothing can be ordered for a line, the record's page says what a line needs, what is held and what is not ("Held for this record", `held-in-part.ts`), whichever door added it. "What came" is now "what is here of it"; an order line with a confirmed receipt is never offered for removal. The sentence above the offer reads "Unless it is taken off the order, it stays there". The stock of copied lines is locked before the company and the records, as a line, a receipt and a slip lock it (found on the way: a copy had the company first, so sorting alone would not have cured the crosswise wait); lines a changed record calculates again are in that plan too. A save reads its one line, not the whole record. Two controls got whole sentences.

## Refusals that are new to live work
| Refusal | Case |
|---|---|
| `LINE_STOCK_PARTS_OUT` "cannot be lowered to N" | a line set below what is out; typed, by its own step, or calculated from its record |
| the same, "cannot be removed" | a line with any part out |
| the same, "cannot ask for another item" | its item changed while a part of the old one is out |
| the same, "cannot go to another record" | its link to the record changed while a part is out |
| a linked step refused by that rule | the step would do one of these to the other record's line |

The way out is always the same: put the parts back first, then change the line. Before, lowering first and putting back afterwards also worked. A line that was below already can still be edited and raised. The refusal tells the number out and the slip's name to whoever may edit the line, as `LINE_STOCK_SLIP_WAITING` does; it tells no cost and no free stock. No other write is refused that was saved before.

## Controls
All 16 of this packet were run red and restored in the lane, each for its declared reason: `parts-out-line-lowered`, `parts-out-line-removed`, `parts-out-calculated-line`, `added-part-not-held`, `copied-line-not-held`, `saved-line-holds-over-free`, `saved-line-holds-booked-unit`, `two-of-five-not-held`, `still-to-come-told-without-right`, `order-changed-unasked`, `order-changed-beyond-what-was-read`, `way-back-called-the-end`; new in round 2 `declined-approval-line-holds`, `unmarked-stage-locks-lines`, `copied-lines-lock-late`, `received-line-removed`. Also run: `approval-composes-decline-releases` and `approval-composes-approved-holds-again` (APPROVAL-COMPOSES-1), which now stop this packet's case too.
- The runs corrected the evidence after the review accepted the code (tests and manifest only, no product code): `added-part-not-held` and `two-of-five-not-held` declare the further cases they stop, one declared sentence was the wrong one of two, and the case behind `copied-lines-lock-late` proved nothing at first (its preview waited for the company, and the database counts a deadlock late). It now reads what the line waits for.
- Not run here, for GitHub: the other older controls on files this packet changed. All manifests still name live text (`validate`).

## Gates
- Typecheck, ESLint and Prettier on touched files, `regen-shared --check`: clean.
- PostgreSQL, 23 files, all green: `taken-line` 8 cases, `taken-line-clicks` (Chromium), `approval-composes` 11, `hold-writers` 8, `part-for-record-sent-back` 9, `-hold`, `-pages`, `-races`, `-clicks`, `-form`, `-booked`, `-approved`, `holds-equal-figures`, `holds-without-shipment`, `holds-ordered-for-removed`, `put-back-owed`, `line-stock-hold`, `line-stock-hold-window`, `line-fill`, `line-fill-append`, `line-fill-member`, `logic-block-line-fill`; and `held-session` 6. Eleven of them (`part-for-record-hold`, `-pages`, `-races`, `-clicks`, `-form`, `-booked`, `holds-equal-figures`, `holds-without-shipment`, `put-back-owed`, `line-stock-hold`, `line-stock-hold-window`) started before the last two small code changes: how a standing receipt is read, and when a copy locks its stock.
- Red first on the older code: the paused job's line was refused; after the declined approval 2 were held at the touch and 2 after Start, not 0 and then 2 and 3.
- Unit and architecture tests of the touched parts: 148 of 149. The one left ("matrix lock and legacy-process waits") needs a real `docker ps`, which this sandbox does not have.
- **Not verified:** hosted CI, the other browser journeys, any joined tree.

## For the joining lane
The review lists what each neighbour needs (last section of `reviews/TAKEN-LINE-1.md`). New since: WAITING-STOCK-1's rule for a pending decline and `holdsForSavedLines` are the same rule; keep one `declinePending`.

## Test it yourself
1. A job with a part of 5, all taken from stock. Set the line to 1, then try to remove it: both are refused, with the slip and its button. Put 4 back: 1 is accepted.
2. Open a job, then add a part that is on the shelf: it reads "held for this record".
3. Have 2 of 5 on the shelf and press Open: 2 are held. Order 3 for the job and receive them: 5 are held.
4. Order 5 for a job, receive 3, press Close: choose "Take it off the order". The order now asks for 3.
5. Pause an open job, where your design has such a stage, and lower a line: it is saved, and the rest is free.

## Limits
- Not held by a save: an item followed by lot or serial number, a line in another unit, one without a place. The page says nothing of these where nothing can be ordered for them; the opening move still refuses them in words. "Held for this record" is shown only to who may read the lists it is made of, reservations included.
- The place of a job changed while nothing is held: nothing is held at the new place until each line is saved again.
- A whole job with parts out can still be archived, as before; only its lines are kept.
- An order line that is billed already: the question at Close does not say so. The order's own rules decide whether it can be changed.
- Whoever may not read orders, receipts and returns reads at every Close that it is not shown, also where nothing was ordered.
- A line added, typed or copied, in an unmarked stage while other lines are held (Paused) locks its stock after the record. Beside a slip of the same part the database can end one of the two; it is tried once more. No wrong quantity.
- Older, not this packet's: goods that arrive for one line, or are put back, while a declined approval waits are held at once, and the approved move then holds nothing for the other lines (review, round 2).
- A header link that changes a line's quantity locks its stock when it writes the line. The import, assistant and workflow never take anything off an order.
- Free stock that comes for nobody is held for nobody (MAKE 24, REPAIR S32).
