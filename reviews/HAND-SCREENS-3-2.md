Verdict: ACCEPT
3049e1a0687fa9f894a2b6408669bc6bd312308a

HAND-SCREENS-3, what is to be taken from stock; the difference since 3867912a75, the cure of the first read. Read by git only, nothing was run. No must. No migration, right, login or table is in the difference.

## The two musts are cured, through the gateway too
1. **No answer is not a "No".** The act asks again unless `on` is yes or no. Through the gateway: Review on the first form sends only the kind; `taken` fills the rest in as empty, so the act sees '' and asks. The gateway counts what was never sent as fresh, so the next form starts with what counts now ("yes", its stages, date and places), and not empty. An answer that asks has no digest, so no yes can follow it.
2. **Another owner's choice in between is seen.** What was chosen before is in `agreed`; the gateway puts `agreed` in the digest of the review, reads all again at the yes and refuses with "changed" before anything is written. If the other owner chose just the same, the yes says that it is so already. A change after that comparison is an ordinary later one, as the catalogue says.

## Is what is said what the list does
- One link to a place: the words, the comparison and `unitsOut` now follow the same rule, "off" included. A link that is gone, with several others there, is "no place known" in both.
- A stage or date that is gone: marked on the part and in the review; the list refuses to be made until the owner chooses again. A kind that is gone: marked, and "Yes" is refused before the review.

## The shoulds of the first read
1, 2, 3, 5 and 6 are done. 4 (another kind after the first keeps the answers) is left, and the record says so.

## The tests
Each of the two new controls takes away its own line, which stands once in the file, and the named test then fails for the reason given. That is by reading; the record says they were run.

## Shoulds, for whoever has room
1. **The form still says the old thing about places.** The question reads "none: they stand under 'No place known'", but a kind of unit with one link goes by it when nothing is ticked. An owner who unticks it is told "in just this way already". And where the stored link is gone and one other is there, that one counts but its tick is not set: `starts.places` takes the stored link, not `linkOf`. Cure: start from `linkOf`, and say in the question that the only link counts unless left off.
2. **Stages or a date of another kind reach a review whose yes is refused.** After should 4 above: choose a second kind, press Review at once, and the stages of the first are sent; the review marks them "not there any more" and the write refuses. Nothing wrong is written. Cure: where what was sent is not offered for this kind, ask again before the review.
3. **Three things have no test that would turn red:** two dates or links of one name told apart (compare by words again and all stays green); Review on the first form for a kind that IS on the list, through the gateway (PostgreSQL presses it before the kind is on the list; the unit test has the other case); and a yes refused through the gateway after another owner's change (the unit test shows only that `agreed` differs; that the gateway compares it is tested for other acts).

## For the owner
Nothing new is opened. As before: whoever opens the pick list in the real sign-in has to open the placing of this button with it; that is the owner's yes.
