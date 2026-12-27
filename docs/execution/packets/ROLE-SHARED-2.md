# ROLE-SHARED-2 — The ordinary form of a shared record, as the company designed it, is pressed by a role's tick

Status: BUILDING (design; no code yet)
CI tier: pending full
Branch `packet/ROLE-SHARED-2` from `packet/ROLE-SHARED-1` a55b89103 (its wall, accepted at 815bfd2cf). Critical: permissions, company separation. Trades: a hire desk that takes a new client, a workshop that keeps a shared list of insurers.
**RULE ZERO, which blocks make this, and can a company build it itself?** Yes: the form, its fields, order, words and rules are the record type's own form of Customize; the right is a tick on a role. No page, address or button of ours.

## Questions for the owner (nothing waits for them; until then the narrower answer is built)
1. Your yes names customers and suppliers; items and places stay yours. May a company also tick this for a shared list it made itself ("Insurers")? Until yes: the engine can do it and a test proves it, Customize offers contacts only.
2. A field the company added ("Region") is closed to such a role today, also to see. May the owner open such fields one by one beside the tick, to see and fill? Until yes: closed; where one is required the form cannot be used by the role and says so.

## Blocks that exist near this one
| Block | |
|---|---|
| Record form (`surface.*_form`), its layout and field rules | widened: may be pressed for a named company |
| Tick on a role (`role.choices`, `staff_choice_grants`) | widened: `addParties` is offered again, last, when the form works |
| "Looks like a duplicate" of Merge (`readAlikeGroups`) | widened: asked by any form of a shared type before the yes, by the fields this person may read |
| `namingColumns` of Merge, `party_of_one_company` | one general question "is this record one company's alone?", for any shared type |
| Link targets of a sign-in (`accountLinkTarget`) | read: says which choice would make a record one a sign-in can be linked to |

## How it works
1. **The form.** Where the person's rights do not press, but `previewTickEligibility` says yes for a company, the ordinary New and Edit stand on the list and the record, and the form carries one general part "For which company?": written out where there is one, chosen where there are several, nothing preselected. It sends `issueTickPress`. For everybody else no byte changes.
2. **What it shows.** The form's own fields, in its order and words, less those the tick may not write; these are not greyed out, they are absent. On an existing record a field that may only be filled once is shown as text. If a required field or a rule needs one of the absent ones, the form says which, before anybody types, and has no button; Customize says the same beside the tick.
3. **What a tick may never write** is read from the design by meaning, not by name: credit limit and hold (credit limit binding), tax (tax binding), currency and terms, a number that is given out, costs and fields hidden from roles, a link to a sign-in or the choice that makes one possible, the address emails go to on an existing record, every field and link the company added (question 2). Bank details have no meaning of their own in a design, so they fall under the last. The gateway refuses, and the database refuses again.
4. **Children** (an address, a kind) are the type's own child records on its ordinary page, each a press of its own, always a correction of the parent.
5. **"This name is there already"** is a part of the general review of a form of a shared type: the ones this person may see, before the yes; a second yes adds one more. A number that is taken is said as the form says it today.
6. **A rule's refusal** is the form's ordinary sentence at its field, never ours.

## Doors and functions that change
- `role-choices.ts`: a tick names shared types and what may be done (add, correct); `pressTickOf` and `pressTickAllows` ask the operation's own effect and type in the release, not its name put together. `NOT_OFFERED_CHOICE` goes last.
- Gateway: `tick === 'addParties'` goes; every record write by a tick carries `rolePress`. Writer: `askRolePress` hands over type, effect, record, values and links whole and knows no field.
- **SQL (one migration):** `role_party_press` becomes `role_shared_press(company, type, effect, record, values, links)`, `party_of_one_company` becomes `shared_of_one_company(type, record, company)`: same locks, same order, unknown counts as used. The platform tables that name a contact are one list, with a test that reads the schema and fails when a table that names a record is missing from it.
- `surface-runtime.ts`, `component-registry.ts`: the company part, the absent fields, the sentence; no word of contacts in either.

## Proof owed, then the order of work
- A made-up shared type the code never names ("Insurer" with a child "Branch"), made in Customize: added, corrected, refused once the other company uses it. Contacts renamed "Clients" with "Account no.": the role sees those words. A required "Region": said before typing. Ruben Oak as in ROLE-SHARED-1, in the real sign-in, by clicking; taken off on an open form; two companies; two connections; import, assistant and linked steps still refused.
- 1 wall made general, its 22 controls following. 2 form and company part. 3 duplicates. 4 the tick offered, sign-in name `rolePartiesAdd`. Nothing is offered before 4.
