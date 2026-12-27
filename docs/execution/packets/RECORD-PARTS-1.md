# RECORD-PARTS-1 — a part of a record page that an engine fills and the company places

Status: CODE FINAL (the cure of the code review; gates green in lane but for the reds named below; waits for one short read)
CI tier: pull request

RULE ZERO, the test: the block is the page layout a company already arranges, with one more kind of member, "What the system
knows"; yes, a company adds, names, narrows, moves, conditions and takes off such a part in Customize without us, on a type it made.
Base `8ff7509bbb`. Merged for it: SMART-LIST-1 `3cca63dcec` and `2ddd588d78`, BUTTON-ACTS-1 `6c459ef95d`. Design read `7b850d259`: REVISE, cured. Code read of `d621bd969d`: REVISE, one point, cured below.
## Where this stands
CODE FINAL again; next is the one short read, difference `0b1794943f..HEAD`. Nothing is half done; no question for the owner.
Point 1 cured: on a part a company placed, costs, charge and time say "Not shown to you." where the right is missing. "Returned, credit expected"
had the same fault (one NULL for "nothing waits" and "no right"): the question of billed returns tells them apart, no migration. Books that do not
tie are now said by the posted margin, accounts and postings too, not by the months alone. A page nobody arranged reads as before.
Filed ones cured: a button in a part shows whenever the part shows; the approver reads which button goes with a part taken off. Still open: Customize's own list of buttons does not say why such a button is idle; a part withheld by its condition draws no button.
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
Figures by hand: 120.00 + 80.00 − 150.00 = -50.00; two units out, two rows "Still with the customer"; 10 days and 1 day late, each on its own page.
Clicked (`record-parts-made-up`): a harbour, a pottery and an engine of the test; a part added, named, narrowed, conditioned, moved, taken off, with a button. `record-parts-budget`: every part placed costs no more statements than before. The page budget has one line over on the base itself (57 for 56).
The cure: `record-parts-rights`, new: 150.00 − 120.00 − 80.00 = -50.00; without the ledger, then without the time, a repair with postings and one with nothing say the same words. More in `charge-so-far`, `supplier-credit-edges` (PostgreSQL) and `record-parts` (unit).
Gates of the cure: typecheck, lint, format, `regen-shared --check` clean; 17 PostgreSQL files, contract 93; unit 7,727, compiler 248, integration 486,
architecture whole, red only as named here. Controls red and restored: `rp-ledger-`, `rp-time-`, `rp-charge-`, `rp-credit-right-told-as-nothing`, BATCH-258's
of the credit; before it 6 of ours and 4 moved. NOT green, all red on `0b1794943f` too or named before: `language-coverage` (its ledger and preflight), the refusal words
`SOURCE_LIST_*`, G16-S2, one wording of `semantic-gateways` (SMART-LIST-1); the markup of `step-button.ts` in the seam test (cured at BUTTON-ACTS-1's
head); stage-1 size, the Docker and lock tests. Red under load or on Node 22.24 only, green alone or on 22.22.2: `compile-perf-combined`, the compile budgets,
`determinism`, `zone-data-guard`. Not run: the whole PostgreSQL suite, and the join with the two lanes' newer heads.
## Where other lanes meet
SCREENS-UPGRADE-1 changes how a list or form LOOKS in the same files; this packet WHAT stands on a record page. SMART-LIST-1's own "Due" list
(`northstar.due`) stands beside this one's `northstar.reminders` (one record, words of the page); a part can show either.
## Test it yourself
Customize, "Arrange a form or record page", a type of your own, "detail": open "Add what the system knows", choose, "Add to this page", Approve,
Activate; open a record. Then "What it shows" on a part: own names, order, "Show it only when", links; "Take off this page".
