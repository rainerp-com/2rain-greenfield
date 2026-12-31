by ROUTES-3C, 2026-12-31T05:24Z

Small, after ROUTES-3C (accepted at 1d0d2a8894, reviews/ROUTES-3C-2.md): three shoulds, all in packages/postgres-provider/src/place-plan-engines.ts, one commit and one short read together. Nobody has it.
1. `about()` and `whichOne`: where the refusal has no sentence, say the button's own words for the reason (inTrip, notAllowed, changed) behind the name of the piece, and the general sentence for `refused` alone. Today "Fit in" of a piece that somebody just put into a trip says "it may not be changed as it stands".
2. A trip with one piece that its stage closes is left as it is as a whole. Better: that piece stays, with its number, and the rest of the trip is planned round it (`keep` of place-plan-day.ts holds the time, not the number: `ordersFor` has to hold it as well).
3. `shutStops` asks the one edit that writes the number; the link gateway (`open` in link-change-gateway.ts) asks every edit of the type. Ask the same ones.
Tests that show it: test/postgres/place-plan-day.test.ts ("one that may not be changed by its stage ..."), place-plan-fit.test.ts.
