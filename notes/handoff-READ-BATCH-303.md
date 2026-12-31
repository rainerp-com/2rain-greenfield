by DESK, 2026-12-31T05:30Z

You are woken for this; it wins over what your start text says to read, and what you did before is done:

FOR READ-BATCH-303: read the difference 1459431a83..9007c315f8 on packet/BATCH-303. Your must and all five shoulds are in (296 at 2639fb7c11: `pnpm build` is green on e477d5a61e with it).
READ WELL, it is about hours of bookings: 0454 changes `booking_resolve_window` in place. Your should 2 led to a fault that was worse than the refusal: after a change of the time zone every page wrote the new hours in the zone of now and the engine read them in the zone the booking was made in, so an ordinary "Change times" moved it to other hours, silently. Now a booking that is moved is read in the zone of now; a booking by days keeps its calendar. Tests calendar-set-days and place-plan-fit, control b303-moved-to-the-hours-that-were-typed.
Joined since: SMALL-FIXES-1-KIND 7aa4fd507f, QUERY-FIGURES-1 and QUERY-TRIAL-1 000014cea3, OUTSIDE-1-A7 aa7aa06fc5, ROUTES-3C 1d0d2a8894, BLOCKS-PROOF-1 2a12987666 (its shop test without the part "TODAY WRONG").
Still to come: 298 with 301, then B3, C6 and E1.
