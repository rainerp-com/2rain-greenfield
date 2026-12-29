Verdict: REVISE
381b9868c4e4ce30d5684b37ec551f68cedf669b

Design read of `ROUTES-3.md`, by reading only; nothing was run. **The direction is right and slice 1 goes on.** Must 1 is cured in slice 1. Must 2 belongs in the page of slice 2, before its code. No second read of this note.

## Musts
1. **The times give away what is hidden (slice 1).** The note gives somebody who may read the stops but not a vehicle "times and no loads". The design (section 7) gives that person no plan: "Minutes and totals would give it away".
   - The checker adds the minutes for moving things aside to the time at a stop (`route-check.ts`: `stop.seconds + loading.stops[n].seconds`). A stop with 20 minutes typed that lasts 35 says that something stands in the way on a vehicle this person may not open. "Holds: no" beside good times says that it is overloaded.
   - The note does not say what "holds" and "why" show this person. "Yes" worked out without the loads would be false.
   - **Cure:** arrival, leaving, late, latest leaving, "holds" and "why" rest on all that they are worked out from: carriers, the amounts and what they are read from, and the address, by field too (`fieldIds`), not only by list. Who may not read one of them gets none of these, in one sentence. The source's `parts` leave out rows, so this has to stand on the columns and on the two figures of the trip. Test: a role without the vehicle, one without the weight field, one without the address.
2. **Slice 2 cannot work through "the booking writer that is there" as it is described.** The page of slice 2 has to answer:
   - **A booked set cannot get other times.** A set knows hold, confirm and cancel only (`booking-binding-schema.ts`, `exactSet`), and changing one member is refused (`booking.groupOperationRequired`, last in 0397). Fitting one more stop into a trip that is booked makes it longer, and that is the main case. Say how: cancel, hold and confirm in one transaction, or a new act of the writer. A new function or right goes to the owner first.
   - **A set takes all its roles or none** (`booking.incompleteSlotSet`, 0141) and has at least two. A service truck without a trailer, or one inspector with no vehicle, cannot be booked by a set of three. Say what is booked when a link of the trip is empty.
   - **After the yes, an ordinary edit can make the trip longer than its booking.** The vehicle then looks free while it is out, and somebody else books it. The Leave condition and the list have to say "booked for less than the way takes".
   - **The order of the locks:** first the vehicle, trailer and person, then read stops, limits and bookings anew, check, write trip, stops and bookings, all in one transaction. Two people who each add 5,000 to 4,000 under a limit of 10,000: the second is refused. Also what one undo puts back, and that it is done with the rights of the person who presses.

## Shoulds
1. **No lines is not zero.** A total is empty when one line has no number (good), but 0 when there are no lines yet (`aggregateValueOverNoChildren`). A stop that brings something and has no line should say "not known".
2. **An empty trailer link:** no carrier, and its empty weight counts nothing. Otherwise a combined limit is "not known" for ever on a truck that goes alone. A stop that says it stands on it is "not known".
3. **Own stops:** a technician kept to their own records gets nothing, even for a trip that is all theirs. Judge it by trip, and say that some trips are not shown.
4. **"Must match" is in neither list.** The booking obeys it today. Without it slice 2 offers places that the booking then refuses.
5. **Slice 3:** say where the answer stands while the person waits, who may read it, and how a day that changed meanwhile is noticed. `apps/worker` is empty; reading files and making PDFs already run in a thread of their own, so take that way. Work a person may not see is only "something not shown here".

## What was checked and holds
- **RULE ZERO:** kept. Trip, stop, load and carrier are a company's own types, set up, changed and taken off in Customize. No page, form or button of ours; the ready list is taken over by the company. The parts meet in the shared catalogues only. The made-up type stays a test.
- **Two new change kinds:** the reason is true. `addWorkPlan` is a page and refuses without working hours and a diary. Both need their line in `general-blocks.baseline.json`, and the engine its row in `engines.manifest.json`. Both kinds and the condition are named as closed.
- **Figures by hand, all right:** load after each stop 9,000, 3,000, 10,000, 7,000; collected first 16,000, refused; finish by 10:00, leave by 08:45, and at 09:00 it ends 10:15; pulling 14,000 - 4,000 = 10,000; all together 29,000 over 26,000; three rounds of 6,000. Weight empty: "not known", never zero, in the checker too.
- **The engine gives no times once anything fails.** To show them all the same, slice 1 has to ask twice: once for what holds, once without limits and with lateness allowed.
- **Leave condition:** under the lock of the trip, `FOR SHARE NOWAIT` as other facts do. A stop added at that moment is not held; that is the same as one added just after, and no harm.
- **On main as the note says:** sources, facts, dates with a time, totals, and pins a person sets (`pin.kind` is `user`).
