Verdict: REVISE
f4e3aa9ac535f087e08374edf48627cbd950fc01

Independent review, round 2, by reading only. Range: the packet's own commits after 69b26211c (ad5e2ff04, 50b67e022, f4e3aa9ac) and what its two merges (BATCH-253 3fe4ec9f6, older-controls-254 a970f63e3) changed by hand.

Both first-round defects are closed at the cause for the cases they named. A refused line now stays on its draft and the page says so; "never missed" is gone. But the fix for defect 2 went too wide: the list now builds a button that gives a customer our supplier's discount, and the binder refuses the right button. The new notes also name records to a person who may not read them.

## Blocking defects

**1. A discount that belongs to another amount of the order line is copied onto the customer's invoice, and the correct button is refused. New in this round.**
`packages/customization/src/priced-bill-copies.ts:41-52` now takes "the line's own" pricing rules when the named amount has none behind it. `discountsNotCopied` (`packages/canonical-model/src/priced-supply.ts:152-176`) demands a copy of every pricing rule on the source line type. Neither asks whether that rule prices the same thing as the amount being billed.
Scenario: an order line with a buying side and a selling side.
- Cost = Quantity x Buying price, priced with "Buying discount %" (the only pricing rule on the line).
- Amount = Quantity x Unit price: no discount.
- The invoice prices its lines and has "Percent off".
- One line: 2 x 50.00, Amount 100.00, Buying discount 10.
What happens:
- The list (and the AI drafter, same catalog) offers Amount only as "copying Quantity, Unit price, Buying discount %". At 69b26211c the same design left Percent off blank, which was right.
- The press checks 100.00 against 2 x 50.00, agrees, then takes 10% off. The invoice stores and posts 90.00 with "Percent off 10". The customer is charged 10.00 too little on every such line and sees our supplier's discount. The page says "done".
- The right button (without that copy) is refused: "Buying discount % ... is a discount this button does not copy; copy it into Percent off, or bill the amount after discount." Both suggestions are wrong here; the second bills our cost.
- It is worse when the order line also has its own plain "Percent off" column for the customer. The rule match wins over the equal name (`byRule.get(...) ?? named`), so the customer's discount is dropped and the supplier's is used, and the binder refuses the correct pair.
The approved text does say "copying ... “Buying discount %” into “Percent off”", but the list composed that pair itself and offers no other, and the file says "Nothing is guessed".
Fix, smallest: a source rule counts only when the value it prices is worked out from the same entered fields that this button copies into the document's quantity and price (`enteredBehind` of the priced value against the sources of the document's gross). Use that one test in both the catalog and `discountsNotCopied`. The fixture's Mixed order (Net from the same quantity and price) is still matched and still refused when left out.
Test: a line type with that Cost and Amount. The listed choice leaves Percent off blank and says so, a button without the copy is accepted, and the press bills 100.00. Add a line with both discounts: the customer's is the one copied. Add a control that drops the "same fields" test.

**2. The notes name records to a person who may not read them.**
The only check is that the pressed record can be read back (`surface-composition.ts:5562`, `surface-runtime.ts`, `operations-agent/src/session.ts:2732`). The sentences are about other records.
- Collect lines (pressed on an invoice): `docgen-collect.ts:542` names each source record by its first text field. A clerk may press Collect and read invoices but not time entries (for example a type marked "given by name only", which promises "People with full roles will not see it"). The Task page needs only the invoice's own sections, so it opens. It now shows "Sam Lee - private job (time entries) comes to 0.00 and was not billed", or, as a refusal, "... has no price; fill it". Before this packet the Task page showed neither, and nothing of that record is on the invoice.
- Bill: a role can hold the button and read the order without reading its lines (separate permissions, and the approved text asks only for "may read the record"). The Task page is safe, because it refuses while a section is unread (`taskRunsWithoutSections`). The assistant and the plain record page have no such check; they now repeat line names with amounts ("B on Order 1 is 90 after its discount, but ... gives 100").
The money is right in both cases; this is smaller than defect 1. It must be closed here because BILL-TAKEN-1 builds on this display. `plain-refusals.ts:16-18` ("things the person was already shown") is not true for Collect.
Fix: in the executor, before the first sentence, ask whether the person may read the line type (Bill) or each source type (Collect). If not, use words without name and amount ("A line was taken off and not billed; ask someone who may read ..."). BILL-TAKEN-1's `requireSlipRead` is the existing way to ask. Do it before the receipt is stored, so a repeat says the same.
Test: press Collect as a person without the source type's read permission, with one zero entry and one without a price; neither name is in the HTML, the receipt or the assistant's result. One control.

## First-round defects
- **1, line dropped in silence: closed for Bill.** I followed every way a live row can go:
  - refused and changed: kept, named with the reason, and "stays on its open invoice";
  - source line removed, or the order left its hold states: goes, named;
  - now 0.00 or blank: goes, named, with "its earlier line was taken off";
  - drafted under other button rules while something is refused: goes, named (issue would have accepted it).
  Every press that commits with nothing drafted has at least one note and is headed "nothing new was drafted". The test fails without the fix: controls `-refused-line-kept`, `-page-shows-notes`, `-nothing-drafted-not-done`.
- **Receipt and repeat:** notes and refusals are in the stored result, so the same request key gives the same sentences. A press that changes nothing is refused, writes no receipt, and says the reason again on each press.
- **Stale price on a kept line: cannot issue.** "Kept" needs what issue itself compares: source line revision, a fenced header value, or the drafted line's own revision (`open-item-capability-executor.ts:2264-2332`). Where none differs the line is not kept. If a header value is set back, the old line is valid again at the price it was made with.
- **Billed twice: no.** A press with any refusal drafts nothing; a press without one withdraws every stale row before it drafts; the kept row still holds its once-only key.
- **2, discount not copied: closed for its scenario** (a plain column with another name is said to stay blank, in the list and in the approved text). The binder refuses the known case, naming both fields. An amount after discount stays allowed. It now refuses too much: defect 1 above.
- **3, taxed control:** present, and its mutation removes only the document's half.

## Also checked, no defect
- Older receipts and releases: no stored shape changed; an old result without notes reads "done". The new binder rule runs only for a document with pricing rules, which no released design could bill onto. No migration, grant, permission or role.
- No tax or discount rule was chosen: a discounted line on a taxed document is refused from both sides, and it stands under "Owner may change".
- The merges: `render.ts` keeps both functions whole; the lists are unions; the 254 merge had no hand edits in code. `docgen-bill.test.ts` D15b and the tax-code case changed meaning by the ruling, and D15c keeps the older rule. Collect names what it takes off.

## Non-blocking notes
1. When nothing is drafted or taken off and nothing is refused, `docgen-bill.ts:778-786` throws "Nothing new to bill" and drops the notes ("... is already on an issued invoice. Void that invoice ...", "... is 0.00"). Older than this packet, but the sentence is lost exactly when it matters; add the notes to the refusal, as Collect does with `held`.
2. `oneSentenceEach`: one refusal with a very long record name gives "1 more like this. B stays ..." without the reason, or passes 600 characters and falls back to "could not be verified" with a Retry. Shorten names in sentences. Collect still joins refusals without the limit (`docgen-collect.ts:917`).
3. A line archived by hand on the draft and refused again is kept without a word (`shown` false), and that draft then cannot issue. Before, the press released it. It fails loudly at issue, but the page should say so.
4. Collect says "...; it is collected here" for a released record also when another refusal stops all drafting; that sentence is then false, and now visible.
5. Two pricing steps on one line (Net, then Net after amount off): naming the first is accepted without the second discount, while the list says "a line with that discount is refused".
6. `lineDerivations(...) ?? []` for the source line still means "no rules" when they cannot be read. The document side now fails closed; do the same here.
7. A Bill step that is not the first step of a Task still shows the general "could not be verified" text when refused (`current.next === 0`).

## Controls
All 14 of this packet and the 3 re-pointed ones remove the protection they name. I counted all 195 entries, old and new, that mutate an application file this round changed: each `original` still occurs exactly once. `docgen2-withdraw-rolled-back` keeps its mutation and moved to D15c. Nothing guards defects 1 and 2. The two unit tests of defect 1's code use one design (same quantity and price), so they pass with the wrong copy.

## What BILL-TAKEN-1 must know
- Put sentences in `outcome.notes` and the count in `drafted`; the page, the board and the assistant then follow. Notes are lost when the press throws (note 1): a warning such as "goods came back" or "does not come from stock" must also be in the refusal text when nothing is drafted.
- A refusal over 600 characters is not shown; use `oneSentenceEach`.
- `moved` looks at `sources[0]` only. A taken row has several sources (order line and slip lines): compare every one, as issue does. Otherwise a row that issue would refuse is taken off, or one it would accept is kept.
- A kept row keeps its claim on the slip quantity. Do not draft beside it, and count its quantity as claimed, or the same goods are offered twice.
- Keep `requireSlipRead` before the first sentence, and add the line type's read to it (defect 2).
- `billProblem` must refuse a priced document for `taken`; pass only relation lines to `pricedBillProblem` and `discountsNotCopied`. Rung after 121.
- The Task-page refusal words (8d0eec183) are here unchanged, so that part merges clean; `docgen-bill.ts` around the review loop, `unbilled` and the withdrawals needs a hand merge.

## Not verified
Nothing was run: no test, control or page. Defect 1 is read from the catalog, the binder and the evaluator; defect 2 from the executors, the Task handler and the role composer. I did not check which plain pages besides the Task page offer a Bill button to click; the assistant does run it. The gate counts are the lane's own. BATCH-253 and the 254 branch were not reviewed here.
