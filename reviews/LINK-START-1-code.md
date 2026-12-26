Verdict: REVISE
92382789088ac6c96acdbdc8d6b583d8ad2ab64e

Code review of the packet's own commits against 3042aa2e4. By reading alone; nothing was run. Two blocking points, both one-line cures in one file. The design is built as ruled: B1 to B6 and the suggestions are all there. Paths: `I` is `packages/postgres-provider/src/module-runtime-interpreter.ts`.

## Blocking

**1. The button "fill lines" stops working once a line's date with a time starts from its record.** `I:2473-2477`.
- Every other writer passes the prepared line through `expandDateTimeInputs` before `insertRecord` (`I:4227` for raised lines). The line fill passes `prepared.input` as it is. That did no harm while a date with a time could not start: the fill refuses to map one.
- Now `resolveStartingValues` (`I:2437`) puts the whole value, an object, into the line. `insertRecord` calls `databaseValue`, which refuses every object (`MODULE_VALUE_UNSUPPORTED`, "ordinary module fields accept scalar values only", `I:25564`).
- Scenario: a hire contract has a line table Units with "Starts at" (Customize allows a date with a time on lines, `test/postgres/line-rows.test.ts:81`), and a button that fills the units from a kit. The owner lets "Starts at" start as the "Opens" of the contract. From then on every press of the button is refused, with words no user understands. It worked the day before. Typing a line by hand still works, so nobody suspects the rule.
- Cure: expand there as the other writers do, dates and addresses alike. Red test: a line fill on a table whose date with a time starts from its record.

**2. When a link is changed and the new record has another address, nothing follows at all, amounts included, and nobody is told.** `I:8168-8172`.
- `refillAfterLinkSet` expands dates but not addresses. A changed address reaches `columnAssignments` as an object and is refused. `fill.made` is already true, so `fillingWhatMayChange` (`I:7130`) takes everything back and changes the link without any filling.
- Scenario: a contract starts its day price (85.00), its access note and its gate address from its site. The site is changed to one at 90.00 with another gate. The save succeeds. The contract keeps 85.00, the old note and the old gate, and each still says "of Site". Without the address rule the 85.00 became 90.00 before this packet, so this is wrong money too.
- Where the new site has no address, only the text is set to null: the city, pin and revision of the old one stay in their columns.
- `link-start.test.ts` ("every kind of field is filled from the site, exactly") does not see it: the second site has the same address, so nothing is written.
- Reach today: Customize writes the change of a link only for the lines of a cost plan, and lines have no addresses. So no company can meet it yet; the test shop writes those actions by hand. It is blocking because claim 6 of the record is untrue for addresses, and because it fails in silence.
- Cure: `expandDateTimeInputs(entity, expandAddressInputs(entity, prepared.input))`. Red test: the second site has another gate, and a third one has none.

## Checked and right
- **B1, B2.** Views, filters, reports and papers stay open. A use nobody ruled on closes the link. A later use of a link is refused with both ways out, in Customize and in the compiler.
- **B3, rights.** The right is asked before each record is read: type, company, field, own records. A place not shown stops the search. Whether a link stands on a readable record can be told apart, but the page shows that anyway ("not shown"), and links cannot be hidden from a role. A suggestion is read by the same right, only for who may make the record. Evidence from the caller is dropped.
- **B4.** New kinds are filled at creation and when a link is changed, never at another edit. "Leave empty" is checked by name in the server.
- **B6.** Feeding order, currency before the amounts, a circle refused by name. Price lists are read after the starting values, so a filled choice counts for the price.
- **Approvals.** Nothing is filled into a decided change. A link cannot be changed while a change needs approval.
- **Two at once.** The linked person is held as the insert holds it. The lock order of lines and their record is as before.
- **Older designs.** Old rules keep their path and their words; only the new shapes ask for reader 246. The kind stays closed in the real sign-in.

## Build in
1. **A text a person empties through an approved change is filled again later.** `I:7541` skips "emptied" for a decided change, and `I:7584` then clears the evidence. When the link is changed later, the empty text counts as never touched. Say "Left empty by a person" there too: it adds nothing to what was approved.
2. **A required link that starts can block the change of its source.** Another customer without a salesperson: refused with "Choose it yourself" (`I:7533`, `I:7589`), but a required link can never be changed on a saved record. Keep the one that stands and say so. (Same reach as blocking point 2.)
3. **A later use of a field names no way out.** `line-totals.ts:3778` says only that the field "does not start by itself, because ...". The ruling asks for the ways out; `moreThanAName` has the sentence for links.
4. **The approver reads something untrue.** `starting-value-offers.ts:615`: "filled in when a record is saved with it empty, also a record saved before this change". That holds for amounts only; the new kinds are filled when a record is made.
5. **A plain form can suggest someone it does not show.** When the person is not among the listed choices, the box is blank and says "Suggested from ... Save to keep it"; the second Save stores nobody. Add that person to the choices, or do not suggest there.
6. **A malformed ID in a posted link** now reaches `suggestLinks` before the write checks it, and fails as a database error instead of a refusal. Pass only well-formed IDs on.
7. **Missing tests**, besides the two red ones: a link changed by a person while the rule is off; the emptied text of point 1; a place kept from a role by own records and by a hidden field (the rights test only takes whole types away); a customer's salesperson changed while a contract moves to that customer; an import with blank cells.

## Filed
- `link-start.ts:35` (`.eligibility.relationId`) is asked before the list of what decides, so what a sign-in may be linked to counts as open, against the record's table. No link of a company can stand there today. Ask the closed list first.
- The assistant's proposal does not say beforehand what will be filled in or left empty.
- A line does not follow when its record's link changes (a stated limit; the owner should hear it once).
