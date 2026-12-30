Verdict: REVISE
bccdf71e3a986d42650100d8bd6b4b59ac64d01f

Second read of DOOR-2: the difference from 2870fe2b82, and slice 4 ("Ask") whole. Read with git only; nothing was run.

RULE ZERO: holds. No type, trade or page is known by name in the new code; the list, its buttons and "What apps did" are engine sources, ordinary lists and acts of the step catalog.

## Musts

### S4-1. The yes does not show what the new record is linked to
- **Place.** `packages/postgres-provider/src/workflow-answers.ts`, `pressed()` (about 885 and 915-944): `makes: [{ ...at, values }]`. `values` are the fields of the record; its links are not in them. `workflow-acts.ts`, `sayYes`, about 343: the table "It makes: ..." is drawn from those values alone. A field that holds the ID of a record (the customer of a shipped order) is printed as the bare ID.
- **Harm.** An app may ask for order lines. It asks for "Bolt M8, 200 pieces" linked to order SO-99 and writes with it "for SO-12, as agreed on the phone". Tom sees item, quantity and the app's sentence; SO-99 stands nowhere. He says yes and the line is on SO-99. Likewise a new order whose customer is Birch Ltd with the words "for Alder": he sees a long ID. The link cannot change after the ask (it is in the digest), but the person never learns what it is. That is the case the design rules out: "each value that would be written" (point 16), and the review is ours so that the app's words cannot mislead.
- **Cure.** In "It makes", one row for each link and each field that names a record: its label and the name of the record as this person reads it, before the app's words, and bound into what he agrees to. If he may not read that record: no yes, as with a field he may not see, or say plainly that it is linked to a record he may not see. General, from the links of the design. A change that sets a link needs the same.
- **Test.** A line linked to order B with the words "for A": the review shows B, above the words. A customer field shows the name and no ID. A linked record he may not read: no silent yes. One control that takes the row away. The present test uses an order line but does not ask whether the order is shown.

### S1-1b. S1-1 is cured for a rule that reads through a link, not for one that reads a total over linked records
- **Place.** `packages/canonical-model/src/app-alone.ts`, `takeLinked` (288-305). It takes a field only where it meets `relationIds`. A total (`rollups`) names its link as `relationId` and what it adds up as `aggregandFieldId`; those strings are followed only if they are worked out themselves, so nothing is taken. Such a total is allowed in a rule on saving: `filtered-aggregates.ts`, `aggregateShape` (`source: 'link'`), and `fieldType` in `formula-validation-bindings.ts` ("a total of this record, computed in the write").
- **Harm.** A company sets: "An order is saved only when its total of deposits is at least 500." Deposits are records that link to the order. The app may make deposits alone. It makes a draft deposit of 500 on order SO-12; no person looked at it, and the next save of SO-12 by a colleague passes. This is the harm of S1-1 by another road. (At a move it is closed: there the whole rule is taken.)
- **Cure.** In `takeLinked`, for a total whose link is not one of lines to their header, take the whole row: what it adds up, the fields of its filter and period, and the link. A count has no field, so there the link itself must be taken.
- **Test.** On a made-up type through Customize: a rule on saving type 2 that reads a total, and one that reads a count, of type 1 linked to it: amount and link are gone from the new record of type 1. A total over a record's own lines keeps nothing back. One control.
- Read from the code, not run. If someone shows by a test that Customize refuses such a rule on saving, this falls away.

## The earlier points
- **S1-1:** cured for every reading through a link, also through values worked out from it. The unit test proves it on made-up types and the control is right. Left open: S1-1b.
- **S3-1:** cured. The list asks for its period (7 days, 90 at most), the database gives the newest 50,000 and the page says that older ones are not shown. Tried with 60,000: list, sentence, and Undo of a row in and out of the list. The control still has to be run once more, as you know.
- **Should 1:** cured. A new record can have had no old value; test and control are there.
- **1,000 a day:** stands in the form and in the database where no number is named; empty means no limit and is said. No new hole.

## What you asked above all
| Question | Answer |
|---|---|
| A yes without a person | No. The app's login has no right to answer; the database takes an answer only from the pages' login, from a person, with no assistant acting. "Done" comes only from the act's own receipt by that person. |
| Does the page show what will happen | The act, record, fields and what a move sets off: yes, worked out by a real rehearsal, with the app's words marked as its own. Links and named records: **no, S4-1**. |
| Can it change after the reading | No. The ask, the release, the record as seen and the result are bound and looked at again when it is saved. Tried with a changed price and with two asks on one record. |
| Whose rights | The person's own, at that moment. A field he may not see: no yes. |
| Companies apart | Yes. The company comes from the call; record and links must be of it, or shared and readable by the app. |
| The same ask twice, two at once | One ask for one key, also at once; same key with other content is refused. Two people answering: the second is told it was answered. |
| What a refusal tells | One and the same answer for "not there", "another company's" and "not allowed". Only that nobody holds the right is told, as ruled (point 15). |
| A stolen key | It can only ask, within the limits. What it asked stays after the key is replaced: should 1. |
| App turned off or ended | Its open asks lapse at once, in the same step, and do not come back. |

## Section 4 of the slice 4 record
1. **No line in the general trail for an ask:** acceptable. The row itself says which app, what and when, and no login can touch the table. It does not keep when an ask was taken back, nor which key asked (should 1).
2. **Lapsed is worked out at each look:** acceptable. An act that is taken away and given back revives an ask of under 30 days; the owner signed both times.
3. **The join with ASK-PERSON-1:** do it at the join: one check with the three kinds, the second branch leaves out what is there, a test for each kind. Also at the join: `program_guard_tables()` must run after the tables of 0408 to 0412 exist and cover them.

## Handover, point 4 (left out in d679ffb9f0): none is a must
| Point | Verdict |
|---|---|
| A colleague's added line takes "Nobody has checked it" away from the draft and stops Undo | **Should.** Take it over: adding a line is not checking. |
| A sentence of its own where somebody changed the same field | Should; wording. |
| Say in the list that Undo takes 50 at a time | Should; wording. |
| Say in the owner's yes that a draft can decide who approves | **Should.** One sentence; the owner signs by it. |
| An index to find an act by its line in the trail | **Should.** Every record page asks for it, and it slows as acts grow. |
| Undo by the very act that the app used | Should. Written; not tried on a type with two such acts. |

## Shoulds of slice 4
1. **A stolen key's asks stay.** When the owner replaces a key at once, or ends one of two, up to 100 asks put in with it wait on, for up to 30 days, and look like the app's own. Keep the key on the ask, and lapse the open asks of a key that is ended at once.
2. **An ID in a field is not checked.** The record says "every record it names must be there, of a list it may read". That holds for the record and its links, not for a field that holds an ID. With S4-1 the person sees the name; check it at the ask too, or correct the sentence.
3. **An ask nobody can answer any more.** If the last person with the right loses it, nobody sees the ask and the app reads "waits" until it lapses. Tell the owner, as for workflows.
4. **Steps or an approval added to a move later.** An app cannot be given a move that has them, but this is looked at when the role is saved. I found no place that looks again when the move changes. The person's yes still goes through the ordinary gateway with its approvals. Not verified; one test settles it.
5. **A shared record** that company B's app asked about counts as used by B, also after a no. That only narrows what a role of company A may change. Leave closed asks out.
6. **Order of locks:** the comment says release before connection, `program_ask_open` does it the other way round. At worst one of two gets an error and tries again.

## For the owner: every new function, right, login and table since the last read
It all stands in migration 0404, closed until you open it.
- **Logins:** none new. **Tables:** none new. The table of what workflows propose also holds what apps ask: which app, its key for the ask, what it wants written, its words, what it had seen, until when. The table of calls notes that a call asked something, and a call can be refused for "too many asks".
- **The part that answers apps may now:** put an ask in a person's list (`program_ask_open`), see how the app's own asks stand (`program_asks`), and take one back that is still open (`program_ask_withdraw`). It can never answer one.
- **The pages may now:** read the asks that wait (`program_ask_rows`), and say on a record that an app asked for it (`program_asked_for`; the reading half of the pages may do that too).
- **What apps did** (`program_did_read`) now takes how many days back and how many rows; it answers the owner alone.
- **The number a day** (`program_app_role_put`) starts at 1,000 for a new app; empty means no limit.
- **Changed:** answering, taking, listing and "nobody can answer this" for workflows now know an app's ask as well (`workflow_answerable`, `workflow_take_proposal`, `workflow_proposal_rows`, `workflow_unanswerable`). Ending a key, all keys or an app lets its open asks lapse when no key is left.
- **Helpers that nobody may run directly:** `program_ask_contract`, `program_ask_digest`, `program_asks_stand`, `program_asks_off`, `program_asks_over`, `program_asking`, `program_ask_answerable`.
- **A new right in a role for an app:** each act that you tick, it may ask a person for. That includes lists all your companies share (contacts, items, places), which it can never change alone.
- **Limits:** 100 open asks for an app, 200 for a company, 100 new ones in 24 hours, 30 days each.

The table in the record agrees with the migration; it does not name the helpers one by one.

## Not read or not verified
- Nothing was run: no test, no control, no database. "Tried" above means that I read the test. Both musts come from reading.
- Of the schema snapshot only the names of what is new; rights I took from the migration. The changes to the CI file were not read.
- How the browser draws the review beyond the changed lines, and the whole of the big runtime file and of the step catalog: only the parts slice 4 calls.
- Not tried by the builders, by their own word: a real company's own design, and an ask for a button that makes one record from another.
