# ROLE-SHARED-2 — The ordinary form of a shared record, as the company designed it, is pressed by a role's tick

Status: BUILDING (slices 1 and 2 of 4 built)
CI tier: pull request
Branch `packet/ROLE-SHARED-2` from `packet/ROLE-SHARED-1` a55b89103 (its wall, accepted at 815bfd2cf); `packet/BATCH-281` 35da529c5 merged. Batch 284. Design read `claude/review-ROLE-SHARED-2` c410ffb76: ACCEPT, its points are in the text below. Critical: permissions, company separation. Trades: a hire desk that takes a new client, a workshop that keeps a shared list of insurers.
**RULE ZERO, which blocks make this, and can a company build it itself?** Yes: the form, its fields, order, words and rules are the record type's own form of Customize; the right is a tick on a role. No page, address or button of ours.

## Questions for the owner (nothing waits for them; until then the narrower answer is built)
1. Your yes names customers and suppliers; items and places stay yours. May a company also tick this for a shared list it made itself ("Insurers")? Until yes: the engine can do it and a test proves it, Customize offers contacts only.
2. A field the company added ("Region") is closed to such a role today, also to see. May the owner open such fields one by one beside the tick, to see and fill? Until yes: closed; where one is required the form cannot be used by the role and says so.

## Blocks that exist near this one
| Block | |
|---|---|
| Record form (`surface.*_form`), its layout and field rules | widened: may be pressed for a named company |
| Tick on a role (`role.choices`, `staff_choice_grants`) | widened: `addParties` is offered again, last, when the form works |
| Duplicates: `possibleDuplicates` of the "+ new" form and `readAlikeGroups` of Merge | one check for both and for this form |
| `namingColumns` of Merge, `party_of_one_company` | one general question "is this record one company's alone?", for any shared type |
| Link targets of a sign-in (`accountLinkTarget`) | read: says which choice would make a record one a sign-in can be linked to |

## How it works
1. **What a tick may write is a list of what is ALLOWED**, read by gateway and database: type, add or correct, fields, and for a choice the values. Not on it: refused. For contacts it is the accepted list, unchanged (Customer, Supplier, Active; never Salesperson, Default salesperson, Default ship-to). For a type a company made, it is what the owner ticks (question 1); until then only a test supplies one. Over it a second lock by meaning: credit, tax, sign-in, costs and the email address of an existing record are refused even if somebody lists them.
2. **The form.** Where the person's rights do not press and a tick does, the ordinary New and Edit stand, with one general part "For which company?" (the control of `step-button.ts`): written out where there is one, chosen where there are several, nothing preselected. It sends `issueTickPress`.
3. **Absent fields and links** are taken out where the form's fields are named (`formFieldIds` and the links), before one lookup is read. Lookups that stay are read as this person. An absent field is never sent, so a correction leaves it as it was; a starting value of the design is still set by the writer. "Fill from file" offers only what stays. If a required field is absent, the form names it before anybody types and has no button; Customize says so beside the tick. A rule that needs one only in some cases is refused at the top of the form, by the field's name.
4. **Tasks of the record's page** ("Add role", "Add ship-to address") are offered by a tick only when everything their steps write is on the list, read from the Task's own definition; a choice shows only allowed values; lookups are read only after that. So none of "Set credit limit", "Put on credit hold", "Release credit hold", "Set default salesperson", "Set default tax code" is there, though they press the same operation as a new name.
5. **"This name is there already"** is always asked for a press by a tick, with the records this person may see. For everybody else it is a part a company adds to its form. Opening a form asks nothing; a check that ran out of time says it was not made.
6. **Nobody else pays.** Asked in this order: has any role of the release such a tick for this type; does this person hold the mark; the companies from the rights already read. "Is it this company's alone" is asked when Edit is opened and at the press, never on a list or a record page.
7. **Not in this packet:** "+ new" inside an order stays closed to the tick; no act of `STEP_CATALOG` goes by one; import, assistant, API and workflow stay refused.

## Doors and functions that change
- `role-choices.ts`: the list by type, effect, field and value; `pressTickOf`/`pressTickAllows` read type and effect from the operation in the release. Gateway: `tick === 'addParties'` goes, every record write by a tick carries `rolePress`. Writer: `askRolePress` hands over operation, record, values and links whole and knows no field.
- **SQL (one migration):** `role_party_press` becomes `role_shared_press(company, operation, record, values, links)` and reads type and effect itself from the release; `party_of_one_company` becomes `shared_of_one_company(type, record, company)`: same locks, unknown counts as used, one sentence for every reason. The platform's tables that name a record are one list, with a test that fails when the schema has one more.
- Pages: `surface-runtime.ts`, `component-registry.ts`, `surface-composition.ts` (`mayPress`, `tickCompanyOf` for any shared type). No word of contacts in them.

## Proof owed, then the order of work
- A made-up shared type the code never names ("Insurer" with a child "Branch"), its list supplied by the test: added, corrected, refused once the other company uses it. Contacts called "Clients" in the real sign-in. Ruben Oak added, made a customer, given an address and chosen on an order, by clicking; none of the five Tasks above on her page. A required "Region"; a link "Price list" she may not read; both unchanged by a correction. The queries of the owner's list, form and record counted: as before. Taken off on an open form; two companies; two connections.
- 1 the wall made general, its controls following. 2 form, company part, Tasks (on the joined tip of 283). 3 duplicates. 4 the tick offered, sign-in name `rolePartiesAdd`, menu asks `adds_parties`, one test with ROLE-SEND-1. Nothing is offered before 4.

## What was built
1. **The wall is general** (0393, provisional): one list by type, effect, field and option, the same for gateway and database (`CONTACT_PRESS_LIST`, `role_press_list()`, compared by a test). `role_shared_press` reads type and effect itself and asks `shared_of_one_company` under 0378's locks. A second lock by meaning: credit, terms, tax, salesperson, costs, a number the system gives out, the email address of a record that stands, whom a sign-in could be linked to. `role-shared-tables` fails when a table that names a record is neither asked nor explained; 283 brought one, `intercompany_parties`, and it is asked.
2. **The form and the Tasks.** `previewTickPress` (gateway) answers a page from the rights it has read; `role_shared_offer` (0393, reads only, EXECUTE for the runtime) is asked for who holds a tick and nobody else. `tick-press.ts` knows no record type: fields, links, options and sections off the list are out before a lookup; "For which company?"; the stop said before anybody types; after saving, the page of the record. A Task is offered when everything its steps write is on the list.
3. **"This name is there already"** (`same-name.ts`, `sameName` of the merge gateway): one rule for a tick's form, the "+ new" of an order and Merge. It stops nothing: the second Save goes on. For everybody else it is a part of a form in Customize, "Ask for the same name" (`sameName` of a layout, surface reader 277), also for the drafter. Not made is said as not made.
4. **The tick is offered**, last, `rolePartiesAdd` where people sign in, operation reader 278. Beside it Customize names a field the company's own form needs and the role does not write.

## Decisions, one line each
- "Has any role of the release such a tick" is not asked: one decision out of the rights the page has read answers owner and role alike. The owner's list, form and record cost not one statement more, by a test.
- A Task takes the company of its page; where the page has none, it asks as the form does. A Task that would give a name is not offered by a tick: only the form asks about names.
- A form with lines (`documentEditor`) is none a tick presses: no "New" there. Contacts cannot have lines.
- The menu needs nothing: adding needs the tick to see contacts, and that one opens the list.
- "Ask for the same name" is no closed part where people sign in, as "Fill from file" is none: it is no right and stops nothing.
- The last texts of `staff_choice_grants` and `staff_part_waits` (0379) and of the closed parts (0392) are not stated again; `closed-parts-kept.test.ts` asks all three for every earlier row.
- `role-shared-adding-not-offered` ended with slice 4; `role-shared-adding-by-its-own-name` took its place.
- "Clients": Customize has no way to rename a list of the platform, so the real sign-in says "Customers and suppliers"; no word of contacts stands in the page files.

## Test it yourself (ten minutes)
1. Customize, Staff role: tick "Sees customers and suppliers" and "May add customers and suppliers" (opened first by `staff open-kinds rolePartiesAdd`), send, approve, give the role to a person in one company.
2. As that person: Customers and suppliers, New. The form has number, name and contact text, and says for which company. Save, then Add role (Customer or Supplier only) and Add ship-to address. No credit or tax button is there.
3. New again with the same name: the page shows the one that is there. Save again to add it all the same.
4. Use the contact in another company; as that person press Edit: the page says why it cannot be changed.

## Where this stands
@@GATES@@
