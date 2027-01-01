Verdict: REVISE
147a2b56a51d70e4b5f486d60abf30ac4d23790d

# BOOKING-SET-FORM-1, first read

Read by git only: `c31be8810a..147a2b56a5`, the code around it, and 0512 and 0478 for what the database says. Nothing was run.

## Must

**1. The form can now tell a person the name of a record type they may not read, and can end a set of such a type.**

The design that `liveDesign` hands on is whole, and the one who reads the answer is not asked. `say` is a select, but nobody checks that what comes back was among its choices: `changeKindFormInput` hands on any text, and `bookingSetAct` reads it as any act of a set. Before this packet the declared form had no design, so `draftBookingSet` stopped at "drafted against the published app". Now it runs on everything. An error thrown there is printed by the last `catch` of `renderCustomizeScreen` as it is. It never passes `refusedWithoutNames`, which only sees what `service.draft` answers.

Three ways, each for somebody who may change the application and may not read a type:

- **By hand, a name.** `say={"action":"declare","ownerEntityId":"<a type>","setKey":"x","setLabel":"x","slotIds":[<two offered roles>]}`, sent from the form of a type they may read. `roleProblem` answers `otherOwner`: "Every role in a set belongs to {name of that type}". The type need not book anything. An ID that is not there comes back as the bare ID, so the answer also tells which types exist. The IDs of a company's own types follow from their names. `addRoles` on a set of such a type, or a role of it in `slotIds`, tells the same.
- **By hand, a set ended.** `say={"action":"retire","setId":"<a set of a type they may not read>"}`. The form works out the revision, which that person could not know before. The change holds only the ID of the set, its revisions and `choices: null`; `hiddenIds` knows no sets and no roles, so `namesUnavailable` lets it by. The set's name is shown in the preview, and it can be sent for review. The record says that a set is ended by the assistant alone.
- **By the form as it stands.** A role of a readable type that books an unreadable one is offered, for the offer carries no ID of what it books. Where a calendar that stands already shows the chosen roles, the set goes alone. It names roles and no type, so it passes, and the preview says "a person needs … See {name}, See {name} availability". `covered` looks at the whole design, so a calendar this person may not open counts. Where no calendar shows them, the calendar names the type and the press is refused as it should be, except for `windowChanged` and `typeMixed` of the calendar: they are thrown with the name in them.

*Cure, all three parts:*
1. `say` is `NEW_SET` or one of the choices that were offered (`says(offer)`), refused in words before the design is asked for. At the least, an act that is neither `changeTimes` nor `followLink` never reaches `draftBookingSet` from `say`.
2. `hiddenIds` also holds the role (`slotId`) of every booking whose owner or booked type is hidden, and every set (`setId`) whose owner is hidden or that has such a role. Then `withoutHidden` does not offer them and `namesUnavailable` refuses them, for every kind of change.
3. What is thrown while a change is worked out of the live design is asked like any other refusal (`refusedWithoutNames`), so the next kind that says `fromDesign` cannot tell a name either.

*Proof:* a made-up type that the person may not read, with the two requests by hand and the plain press where a calendar stands. None of the answers may hold its name, and a type that is hidden and one that does not exist answer alike. A control for part 1 and one for part 2.

Then put the record right: "Nothing of the design is shown", "Only what was offered" and "a set is ended, by the assistant alone" are not true at this commit.

## Should (holds nothing up)

- Without the word `addCalendarResourceRowsRevision` the person fills in the whole form and reads only "This kind of change is not open here yet". The note above the form could say that the calendar has to be open too.
- `liveDesign` and `targets` of the service without sign-in read the live release twice. A release between the two gives a change worked out of the newer design with offers of the older one. The draft asks again, so nothing wrong is saved.

## Looked at and right

- **Rule zero.** No type, trade or page is known by name. `fromDesign` and `asMany` are open to any kind, and the proof is on made-up types.
- **What may go in one change.** Program and database agree: each member open by itself (`staff_member_opened`), and `times` or `links` inside a set waits (`staff_part_waits`). `everyKindOpened` now says so too. Both words are needed, as the unit test shows.
- **The new roles.** With `say=new` the record type, the roles and their number are held to the offer; the same role twice and a handed-over role are refused. The set is the assistant's, member for member. No calendar or set that stands is changed: the calendar gets an ID of its own, and a set whose key is taken is refused.
- **Other forms.** `placesOf` counts as before for every kind without `asMany`. The show-when marks are new on `ordered` and plain text only; no other kind has a `when` on those, and a box that holds something is never hidden.
- **Names.** A name without Latin letters gets a key from its hash. Two names with the same key meet "choose a new name".
- **The older control** (`part-open-set-of-parts-alone`) quotes the list as it stands. The change to `optionsOf` takes out an escape that is not allowed with the `u` flag.
- `staff-signin.md` says what the code does.

## For the owner

No migration, table, right, login or function of the database. Nothing opens by this packet.
