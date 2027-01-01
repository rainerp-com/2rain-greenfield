Verdict: REVISE
61cdb811b1843d1cf6e4e4d4680bbcda20adefde

**For the owner.** 1. A yes from before is never used for something else. I tried it before, after and in the very second of a go-live, and after a step back.
2. Two small things first. An action that waits for a customer's signature can be told to ask for a link; filling it in undoes the signature, and the page says to have the customer sign again, each time.
3. And the record says "nobody gets a new right", but whoever may press the action can now also change that box, without the right to edit. Whoever approves must read that.
4. Money is right: what an action asks for is what is booked, and a posted amount cannot be changed this way.

My tests: `reviews/CHANGE-ACT/`; `EXPECTED.md` was pushed before the first press. RULE ZERO: no breach found (READ); all my types are made up.

## Musts
1. **A signature and a link go round in a circle** (RAN, `signed-press`). "Accept" waits for a signature and has to have a link: signed, pressed without: "Fill it in with this action". Pressed with it: "waits for the customer's signature on this version ... void that signature, make a new PDF and ask again". Signed again: the same. Only who fills the link in by hand before the signing gets out. A field is refused there by the compiler. *Cure:* in `signedMoveRefusal` (`compiler/src/documents.ts:857`) also refuse a move with a `textGiven` that `asks`. Test `signed.test.ts`: two red today, green with that line (RAN).
2. **Who may write the box is told to nobody** (RAN, `rights`). Somebody without the right to edit is refused the edit, then writes "by Ben" over "by Ana" with the action. That may be wanted, and a new action did so before; but here people hold the action already. The approver reads only "From today “Fly” asks for “Note”", the record "Nobody gets a new right". *Cure:* one sentence in `actionAskingSentence`, for fields: whoever may do the action writes it, also over what is there, without the right to edit the record; and the same in the record. Test `told.test.ts`: red today.

## The questions
1. **A yes from before.** RAN (`yes`): waiting and given are taken back; after a step back to the very design it was given for it does not count; three requests and three yeses against a go-live: none stays open or works; another value than the agreed one is refused. READ: the database binds a yes to release and fence, so every go-live ends it. Lane's tests, READ: workflow, app, ticked rows, file.
2. **Who is told.** RAN: one in the archive, unknown, of another company or of a type they may not read: the same words. READ: only whoever asked, on the page of a record they may open; another customer is shut out by the trusted tenant in each function. A field an action asks for cannot be hidden from a role, and is refused in words (RAN).
3. **The new value.** RAN: nothing, blanks, unseen characters and null are refused for text, day, yes/no, number, choice; No and 0 count. A link asks the right to change it, by hand or here; two at once: one wins whole. The assistant cannot name a link. Files are not asked for by this (READ). An address, the board, a form of somebody outside: NOT CHECKED.
4. **Without this.** RAN: four designs compile to the same bytes by the old and the new code, and after asking and taking it off. The comparison takes 6 ms for a release, the go-live 0.4 s. A form open in the browser: READ in the lane's test.
5. **Walls and readers.** RAN: both walls shut it alone and in a set. `textGiven`: outside form, needs, files, workflow and assistant know the new kinds (READ); the signature check and the followers do not (must 1, should 1).
**Money.** RAN (`books`): asked 35 on 30: booked 35, turned back 35; on a posted record refused, 30 stays. An approval by amount refuses such a value (READ).
**Functions.** RAN: who may call them is as in 0480, the three new ones nobody. READ: no later migration changed what 0490 states again.
**Controls, run again:** `change-act-old-yes-goes`, `change-act-link-only-empty`, `change-act-asking-closed`: each red as declared and green again (RAN).

## Shoulds
1. A follower's "Call off" may have to have a link (a field is refused): then the first record cannot go back ("could not be called off", RAN). *Cure:* `plain` in `record-follower.ts` also looks at `asks` (RAN: refused then).
2. A yes can be asked for and given without the must by a plain call (RAN; the page stops it). It can never be used. Refuse it in `request`.
3. Customize says "1 request waits" where two given yeses go as well (RAN); count them too.
4. After an unrelated go-live a given yes is dead and nobody is told (RAN; older). The record's sentence reads as if it stood.
5. The page before the yes does not show what was typed (RAN, 35 on "Forfeit"; older).
6. An action that asked for a field and checked it compiles otherwise now (RAN): at the next go-live a yes to it goes, with words about a change nobody made.
7. The count is of all own companies, also of those the reader may not see (READ; older).
8. "Restore" that asks for a posted amount says "Take its reverse step", which it is (RAN).
9. Three controls of FORM-GAPS-1 were deleted; their tests stand (READ).

NOT CHECKED: of the lane's own tests only `action-asks-waiting` was run again by itself (green); a browser, a production build, GitHub.
