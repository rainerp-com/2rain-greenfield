# RECORD-PARTS-1 — a part of a record page that an engine fills and the company places

Status: BUILDING
CI tier: pull request

RULE ZERO, the test: the block is the page layout a company already arranges, with one more kind of member, "What the system
knows"; yes, a company adds, names, narrows, moves, conditions and takes off such a part in Customize without us, on a type it made.
Base `8ff7509bbb`. Merged for it: SMART-LIST-1 `3cca63dcec` and `2ddd588d78`, BUTTON-ACTS-1 `6c459ef95d`. Design read `7b850d259`: REVISE, cured below.

## Questions for the owner
None stops the work.

## Where this stands (leaves the record at BUILT)
Done and pushed: all of the contract above, slices 1 to 3, the points of the notes up to 46, the design read's cures. Nothing is half done.
At `69d5d38629` (code; only this record changed since): typecheck and lint clean; the seam test names only `step-button.ts`; green on PostgreSQL:
linked-step (3 files), record-parts (4), step-posting-words, change-history-clicks, charge-so-far, waiting-stock-clicks, due-again-pages, has-now,
record-invoiced, cost-many, batch-276-undo-order, batch-270-joined, time-clock, sales-tax-proofs-clicks. Running now: the whole unit suite, contract.
Next step: the commit `CODE FINAL RECORD-PARTS-1`, then the review's notes. Red and why: under "Proof and gates".
## Blocks that exist near this one
| Block | Answer | Why |
|---|---|---|
| `addLayoutRevision` (`customization/src/layout-revision.ts`) | WIDENED | it places, names and moves sections; a part is one more member of `order`; no new change kind |
| `LayoutBody.blocks` (`canonical-model/src/layout.ts`) | left | the progress bar and the tables of lines belong to the page's own base; a part may go |
| Engine catalogue and its reading half (`engine-sources.ts`, `engine-source-reads.ts`) | WIDENED | a source may answer for ONE record (`record`), name its links (`ways`), and be a warning that stays (`stays`) |
| Conditions (`condition.ts`), buttons (`addPopupActionRevision`) | used | when a part shows; a button stands in a part (`part`) |
| Reports, cards, saved views | left | rows of many records on their own page; all read the same catalogue |

## The contract
- A page is "arranged" once its layout holds `parts`; from then on it shows those and nothing comes to it by itself. The first change
  of a part writes exactly what the page showed (`shownPage`). Until then `record-part-defaults.ts` (data) speaks and no byte changes.
- A part: title, up to 24 entries, a condition in the one language (`when`). An entry: a source, shown as table, figures or sentence,
  its columns and links in order, with the company's own words. Sources: an engine's answer for one record; any engine's list that can be
  narrowed to one record (`rowsOfRecord`, e.g. "Due by a day"); `page:facts`, `page:figures`, `page:lines/…` and `page:linked/…`
  (`page-entries.ts`): the record's own facts, engines' figures of it, its lines, the records that link to it, by the list's own read.
- Never told as nothing: "Not shown to you.", "could not be read", "Not everything is shown to you.", the same words
  whether something is there or not; also where the condition goes by a value the person may not see. Notes are said with any columns.
- Every record page can be arranged, a line's too; where fields are not the company's (`closed`) only the parts and their place.
- `page/notices` and `page/files`: what is still made by hand (table below), members the parts keep their place around; the change that arranges a
  page names them itself, so no later word or list of ours is read when a stored change is applied (point 32; replay test in `record-parts`).
## Doors that changed
`layout.ts` (parts, `pageLayout`, reader rung 265), `layout-admission.ts`, `projections.ts` (pins the placed `engineFigures` and
`engineSources`), `customize-screen.ts`, `ai-draft*.ts`, `render.ts` (the approver reads parts, and on which arranged pages a new engine
is not), `popup-actions.ts` (`STANDING_PLACES`), `staff_member_closed_part` (0380; 0378 and 0379 are the other lanes'),
`apps/web/src/engine-answers/*` (one file an engine), `page-part-answers.ts`, `component-registry.ts` (one renderer).
## Hand-made panels of section B: 48 at the start, 41 after slice 1, 37 after slice 2, 19 after slice 3
Slice 1: 44, 52, 53, 54, 60, and 88, 89 (a record's own). Slice 2: 41 with all its tables, 64, 68, 69. Slice 3: 45 to 50, 55 to 58, 84, 92, and
43, 77 to 81. In lists and on Today 43, 48, 84 and 88 still stand: a note or a column there is SMART-LIST-1's.
| Still by hand | Waits for |
|---|---|
| 42 reversal; 51 credit for what came back; 76 void | actions: post the reversal; draft the credit; void, bill it again |
| 70 open balances; 71 held money; 72 prices; 65 pay rates | apply a payment; use, let go; publish a price; add a rate |
| 73 sent; 74 email; 75 kept at; 86 links; 90 clock in on work you name | mark as sent; write, send; change the place; change a link; clock in |
| 61 signatures; 62, 93 files; 63 customer access; 66 approvals | sign; upload, take off, put back, and a cell that shows a picture; share, stop; decide |
| 59 compare saved prices; 67 your clock | leaves with the built-in bills (BUILT-IN-OUT-1); no record page: a place in the top bar |
"Order for this" and "Let go" open a page and do nothing there, so they are links a company names, orders and takes off; pressed in the part
itself they are two entries for BUTTON-ACTS-1's catalogue (`orderFor`, `letGo`).

What reads otherwise than before on a page nobody arranged: corrected time stands open under the hours, not folded; a hand-over that was taken
back is said under "Linked steps"; how to undo a press is numbered text.
## Protective notices, and the press that says it
| Notice | Said at |
|---|---|
| 42, 43 reversal to post | closing the books is refused (`ledger.closeReversalDue`) |
| 47 credit expected; 58 tax not charged | the review of the return; the review at Issue (`proofWords`) |
| 49 taken and owed; 50 slip still out | Take and Put back name each line's quantity (`take-quantities.ts`); a rule "its parts are back" stops a move |
| 56 held for others; 89 lines without an item | Take refuses what is held for another; the bill says "choose its item first" |
| 61 signatures; 66 approvals | Hand over asks "not signed" (`exchange-asks.ts`), a signed move and an unapproved press are refused |
| 78 held above the price; 79 not to be billed | refused, or both figures before the yes (`held-worth.ts`); the billing sentences |
| 81 how to undo | advice; Void and Put back each have a review of their own |
| 45 due before this booking ends; 84 more asked for than there is | NO press says it yet: the part STAYS (named and moved, not taken off or hidden) and Customize says why |
## Proof and gates
Figures by hand: 120.00 + 80.00 − 150.00 = result -50.00; the technician reads 2.00 h and "not shown to you"; two units out, two rows "Still with
the customer"; 10 days and 1 day late, each on its own page. Clicked (`record-parts-made-up`): a harbour and a pottery, an engine of the test,
added, named, narrowed, conditioned, moved, taken off, a button in a part, a person without the right. `record-parts-budget`: every part placed
costs no more statements or transactions than before. The page budget has one line over on the base itself (sales order detail 57 for 56).
Gates: typecheck, lint, format, `regen-shared --check` clean. Unit 7,811 green (counted before the last cure; every file it touches ran again); compiler 246,
integration 482, contract 202; PostgreSQL about 45 files, those the last cure touches ran again after it. Expected red: 6 controls of ours and 4 moved, each red and
restored. NOT green, not ours: 5 kinds of `language-coverage`, the refusal words `SOURCE_LIST_*`, G16-S2 and one wording of `semantic-gateways` (SMART-LIST-1);
the markup of `step-button.ts` in the seam test (cured at BUTTON-ACTS-1's head); on the base as well: stage-1 size, `owner-clicks-role-technician`, the
Docker tests, architecture 164, 191, 199, 200, 203. Not run: the whole PostgreSQL suite, and the join with the two lanes' newer heads.
## Where other lanes meet
SCREENS-UPGRADE-1 changes how a list or form LOOKS in the same files; this packet WHAT stands on a record page. SMART-LIST-1's own "Due" list
(`northstar.due`) stands beside this one's `northstar.reminders` (one record, words of the page); a part can show either.
## Test it yourself
Customize, "Arrange a form or record page", a type of your own, "detail": open "Add what the system knows", choose, "Add to this page", Approve,
Activate; open a record. Then "What it shows" on a part: own names, order, "Show it only when", links; "Take off this page".
