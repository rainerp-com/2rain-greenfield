Verdict: REVISE
b15ed441bc8f9e8d3792423339ac80b798a02590
# LOOKUP-KEEP-1: independent review (Critical), 24 December
Read against origin/main 28e63b0b0, by reading only; nothing was run. No later commit was on the branch.
The engine itself is sound: arithmetic, band edges, currency, company, one rounding, value and evidence from one read under the record's row lock, a saved price that never follows a later one. The defects are at its edges: a page, an approval, and what happens to the evidence when the rule changes.

## Blocking

**B1. A typed price is overwritten by somebody who cannot see it (D6 meets claim 2).**
`apps/web/src/document-editor.ts:4151` (`plan`, `editorFieldsToSave`); `module-runtime-interpreter.ts:6289` (`resolveStartingValues`).
The line editor sends every line field of a changed saved line, with `row.values[field] ?? null`. A price that starts from an item's cost is now withheld from a person without the cost right, so it is absent from the row and goes out as `null`. `withoutWithheldFields` does not help: it asks for the hidden fields of the page's own query (the job), so the line fields stay in `lineFields`. The server reads `null` as "emptied" and looks the value up again.
Example (the fixture's own Parts): item cost 20.00, starts at 32.00, the manager typed 41.00, quantity 1. Ben, without the cost right, opens the job, changes the quantity to 2 and saves. Stored: 32.00 and an amount of 64.00 instead of 41.00 and 82.00. "Typed over" is gone too, and nobody is told. The same press moves a price nobody typed over: with the cost now at 30.00, an old line goes from 32.00 to 48.00.
Before this packet no field a person types on a line was withheld, except a copy made by a button.
Fix: a saved row never sends a field its record names in `withheldFieldIds`. Do it in the editor for every guarded field, not for this rule only.
Test: through the editor's own page and form, as Ben, both amounts above; and a control that puts the field back.

**B2. Changing the rule, or taking it off, shows the cost it used to hide (D6).**
`packages/runtime/src/agreed-prices.ts` (`costFieldIds`, `startedValues`); `packages/customization/src/apply/declare-starting-value.ts:54` and `:156`.
The three fields are guarded only while the live release's rule reads a cost. The stored evidence outlives the rule: taking it off keeps the fields and their values on the record page, and a changed rule writes into the same two fields.
Example: an old line says "Cost of Item 20.00 plus 60 %", looked up 32.00. The owner changes "starts as" from the item's cost to the item's price, or takes the rule off. From that release on Ben reads 20.00 on every old line, in the page, the read and the assistant. The approver reads only "Saved records keep their values." An amount from a customer's agreed price goes the same way.
Fix: the guard must follow what the stored evidence was made of, not today's rule: keep former guarded sources with the field in the definition, so the fields stay withheld. If that is not possible now, refuse the change or removal in words while the old source is a guarded one.
Test: rule from cost, a line, then (a) rule off, (b) rule from the item's price; Ben reads neither 20.00, nor "plus 60", nor 32.00 of the old line. With a control.

**B3. An approved change of an agreed record also fills in a price the approver never saw (D1).**
`module-runtime-interpreter.ts` `fillingWhatMayChange` / `resolveStartingValues` and the `gateChangeApproval` step of `prepareMutationBody` (`:9726`).
Where edits need an approval in a stage (`requireApproval` with "while in"), the approver decides the proposed fields. The digest that is checked is made of `request.input` alone. When the approved change is applied the gate answers `applied`, so nothing refuses the filled-in value, and there is no second try without it.
Example: job in "Agreed", hourly price empty, 3 hours, customer at 85.00. The approver approves "Note: called back". The save stores the note and 85.00, and the labour goes from empty to 255.00. D1 says such a save does what it does today.
Fix: no fill in a write that applies a staged change (and none that the stage would have sent for approval). A line whose job is in such a stage is the same case.
Test: exactly this, for the job and for a line, no amount moves; with a control.

## Not blocking
1. D6, one line, fix it in the same round: `totalsOnRead` looks at what a total adds up, not at its `filter`. "Count of Parts where Item price is above 100.00" on the job still answers 1 to a person without the cost right.
2. D1 looks at the saved record only. A job's price that is filled in or follows a link re-derives its lines, also a line on a DRAFTED invoice without a declared lock. An issued one is refused and the save goes on without the fill. Issue refuses a draft whose record moved, so nothing wrong is posted, but the record's claim 5 is wider than the code.
3. `moved` is also true when only the link of "otherwise" changes. Customer 85.00 at the start, 90.00 today, somebody corrects the site: the job goes to 90.00 although its customer did not change. Only the link the value came from should count. Not reachable through Customize until LINK-SET-LATER S3; settle it before that.
4. Evidence goes stale while the rule is off or an older release is live: 85.00 changed to 70.00 then keeps "Hourly price of Customer", and stays so after the rule is back, because an unchanged value is skipped.
5. `standsOnInvoice` counts a draft line archived by hand as live, where `requireNotInvoiced` does not. The field then stays empty: safe, but not said.
6. "It is saved without the fill" is told to nobody; the page could say why the price is still empty.
7. Two hand edits are not formatted (`release-verification-service.ts`, `declare-starting-value.ts`).

## Controls and tests that do not prove their claim
- `start-keeps-the-old-link` replaces a read-back with `throw new Error('left out')` and has `"kills": []`. It proves nothing about claim 6. Remove the refill instead, and name the test and 60.
- SEVEN OLDER CONTROLS lost their text: their `original` was once in the file on main and is not there now. EXT-FIELDS-1 `ext-agreed-price-copy-shown`; G15-PRICE-DATES `g15-line-fill-resolved-price`; G15-PRICE-SELECTION `g15-resolve-create`; G16-LINKED-READS-S2 `header-write-rederives-lines`, `move-with-patch-rederives-lines`, `header-derived-before-lines`; SANDBOXED-LOGIC-2 `logic-block-target-resolved`. Re-point each with the same mutation and see it red.
- "Nobody writes the evidence": both presses end in `.catch(() => undefined)` and the forged job is never read back. No control.
- "Two people at once on one job" accepts 60 or 85 whatever the job's customer is at the end; compare the price with the link.
- D1 is tested for invoices and one validation rule, not for an agreed section, a stage or an approval. No control for D2, D4, or the evidence of an action that asks for the price.
- Claim 10 (three applications, same digests) names no test. The company B pins do hold release, prompt and approver's text.

## Gates still open
The record says "code final not declared" and "CI tier: none yet". It lists no gates, although it says "named below". Open as I read it: a full CI run (GitHub shows none for this branch); this packet's controls seen red; the seven older controls; the record's status and numbers (it says shards 356 to 359, the code has 356 to 360). Import is not run, undo is not built: the record says so itself.

## Join notes
Operation reader 211; shards 356 to 360 in package.json, ci.yml and run-matrix.sh; company-rule-pins (targets, schema, words); part-pairs.json. No migration, grant, permission, account or tax.

## Not verified
Nothing was run: B1 to B3 are traced in the code, not seen on a screen. The digests of claim 10, the pair list's outcome and the timings are the lane's word. The owner's question (selling price without the cost right) is open, and rightly not built.
