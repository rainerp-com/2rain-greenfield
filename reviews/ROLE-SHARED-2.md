Verdict: ACCEPT
bf2bcb8eb8a7f66bd42632930e75ed0fcffb371f

This is a read of the DESIGN; there is no code yet and nothing was run. **The way is right:** the record type's own form, one tick, no second form, no address, no gateway. It passes RULE ZERO: the company makes, names and orders that form in Customize. **Points 1 to 3 bind and change the text of the design before the first code:** as written, 1 would open the wall that was accepted, and without 2 a customer the role adds cannot be put on an order.

## Must change first
**1. What a tick may write stays a list of what is ALLOWED.** Section 3 turns it round: "what a tick may never write" is read by meaning, and the rest is open. The accepted wall is the opposite: a closed list, everything else refused.
- *Scene.* Two things the wall refuses today carry none of the listed meanings. "Default salesperson" and "Default ship-to address" are plain text fields that hold an id. The kind "Salesperson" is no sign-in either: `accountLinkTarget` of the contact names only Worker. So Priya could make herself a salesperson and stand as the default salesperson of Ruben Oak on every company's new orders.
- *And it cannot serve the made-up type.* "Every field the company added" is closed; of "Insurer" the company added every field, so nothing would be left to write.
- *Cure.* One list, read by gateway and database: type, add or correct, fields, and for a choice the values allowed (Customer, Supplier; Active). Not on it: refused. For contacts it is today's list, unchanged. For a type a company made it is what the owner ticks (question 1); until then only the test supplies one. The refusal by meaning stays as a SECOND lock over the list: credit, tax, sign-in, costs and the email address are refused even if somebody lists them.
- The controls `closed-list-of-fields`, `database-fields`, `database-kind` and `never-a-worker` stay, with Salesperson and "Default salesperson" added.

**2. The contact's page has TASKS, and the design does not name them.** The owner gives a contact its kind and its address with the Tasks "Add role" and "Add ship-to address" (`party_detail`, drawn and pressed by `surface-composition.ts`, which is missing from the files that change). Without the kind Customer, Ruben Oak cannot be chosen on an order.
- *The trap.* On the same page stand "Set credit limit", "Put on credit hold", "Release credit hold", "Set default salesperson" and "Set default tax code", and each presses the SAME operation as a new name (`party_update`). `previewTickEligibility` asks only the operation, so it would say yes to all of them: Priya sees "Release credit hold", and the lookup of tax codes opens, although the press is refused.
- *Cure.* A Task is offered by a tick only when everything its steps write is on the list of point 1, read from the Task's own definition. A choice shows only allowed values: Customer and Supplier, not Salesperson or Worker. Its lookups are read only after that. Widen `mayPress` and `tickCompanyOf` for any shared type; no word of contacts there.
- *Test:* Ruben Oak is added, made a customer, given an address and chosen on an order, all by clicking; none of the five Tasks above is on her page.

**3. Lookups and absent fields: decided before anything is read.** The design is silent on lookups. Today `loadRelationPickers` reads every link of a new record's form, and ONE list that is refused or longer than a page refuses the whole form.
- *Scene.* The company puts a link "Price list" on its contacts. Priya may not read price lists; she gets no form at all, or, read another way, the names.
- *Cure.* An absent field or link is taken out where the form's fields are named (`formFieldIds`, which drawing and reading a submission share, and the links), before one lookup is read. What stays is read as this person, and a link that is sent is checked the same way at the press. "Fill from file" offers only the fields that stay.
- An absent field is never sent empty: a correction leaves "Region" and the credit limit as they were. A starting value the design gives an absent field is still set by the writer, which is right; say so in one line. One test for each.

## Binds the code
4. **Nobody else pays.** The order is: does any role of this release have such a tick for this type; does this person hold the mark; only then the rest. The companies come from the rights already read for the page, not from a question for each company. "Is it this company's alone" searches every table, so ask it when Edit is opened and at the press, never on the list or the record page. A test counts the queries of the owner's list, form and record: the same as before.
5. **"This name is there already" would change every company's Save.** Section 5 asks it for "any form of a shared type", but an ordinary Save has no review today, and section 1 promises that no byte changes. Cure: always for a press by a tick; for everybody else it is a part the company adds to its form in Customize. Opening a form asks nothing.
6. **Widen the one that exists.** A third check is missing from the table: the small "+ new" form inside an order already warns of matching records (`possibleDuplicates`, `document-editor.ts` 2709). Make one check for that form, for Merge and for this one, not a third. A new record has no id yet; `readAlikeGroups` needs one.
7. **"+ new" inside an order** stays closed to the tick in this packet. Say so. It is the most natural next slice: the order names the company.
8. **The database reads type and effect itself** from the release, by the operation. If the writer tells it, the two can differ.
9. **A rule that needs an absent field only in some cases** cannot be foreseen. Then the ordinary refusal stands at the top of the form and names the field; "at its field" does not exist there.
10. The refusal for a contact another company uses keeps its one sentence for every reason.

## Asked by the coordinator
- **One general form?** Yes: own order, words and rules; own fields absent until question 2 is answered.
- **A required field the tick may not write:** named before anybody types, no button, and said beside the tick in Customize. Right.
- **Reaches nothing new?** Only with points 1 and 2. Bank details, which have no meaning a design could show, are safe only through the closed list.
- **Import, assistant, API, workflow:** still refused; `previewTaskEligibility` never honours a tick and `issueTickPress` stays the page's own.
- **Proof on a made-up type:** right, "Insurer" with "Branch"; with point 1 the test brings its list. Add the scene that contacts are called "Clients" in the real sign-in, not only as text.
- **The two questions** are rightly the owner's: both widen a right. Nothing waits.

## Fit with the other lanes, and the batch: 284, not 283
- *No fight over the form.* I compared the branches: none of BUTTON-ACTS-1, RECORD-PARTS-1, TICK-ACT-1 and SMART-LIST-1 changes the functions that draw a form's fields. They meet in `submitSurfaceRuntimeIntentInContext` and in `surface-composition.ts`, where three of the lanes delete much.
- *BUTTON-ACTS-1.* New, Edit and a page's own Tasks are not in its catalogue. Write down that no act of `STEP_CATALOG` goes by a tick. Its general form already draws "which company" (`step-button.ts`, ask `company`): use that control, make no second one.
- *RECORD-PARTS-1.* A tick opens no source; parts on the contact's page are read as the person.
- *Why 284.* It needs nothing from 283, but it stands on ROLE-SHARED-1, which is not in 281 yet, and on role lists that 281 widened (`makePapers`, `ownResult`). Six lanes should not wait for a rights piece. Order: rebase on `packet/BATCH-281` once ROLE-SHARED-1 is joined; build the wall (slice 1) at once; take 283's joined tip before slice 2; join 284 as its first piece.
- `rolePartiesAdd` becomes openable and `addParties` offered only in slice 4, as planned. CLOSED-WORDS-1 then asks `adds_parties`; the joined test with ROLE-SEND-1 is owed there.

## Filed
- A contact stands for a moment without a kind, between two presses; the page after saving should offer "Add role" first.
- If the check for the same name runs out of time, say that it was not made.
