Verdict: REVISE
a1e291cbade17c91dd65a3d7e58efd81e7ead6ec

**For the owner.**
1. This is the check that says what in a set-up will not fit, before anybody works with it.
2. I made 23 new wrong set-ups of small companies. Customize refused 3 by itself; 20 were left.
3. **Of those 20, the check said "nothing found" to 9. The program refuses something in 5 of the 9.** Three of the 9 work after all (my mistake), and one cannot go live.
4. An example: a restaurant. "Confirm" holds the table, and "Arrive" seats guests only at a free table. Nobody who confirmed can ever arrive. The check says "nothing found".
5. Why: it asks of each action whether it can be done some day, not whether it can still be done after what this same reservation did before.
6. It is better than before: 8 of the 20 were told as wrong, 3 as "not known".
7. It also shouts at ordinary things that work: "Close asks for an answer" is told as "does not fit".
8. Nobody sees this check yet, so nobody is harmed. No product file is changed here.

Beside this: `SETUP-CHECK-1-3.designs.ts` and `.run.ts` (`build`, `check`, `press`). T01 to T23, P and R were pushed before the check ran on them; T13 did not compile then. T13, T18 and T23 were reshaped later, the thought of each stayed.

## Part 1, the number (RAN)
| | |
|---|---|
| told as a fault, 8 | T06, T08, T10, T12, T13, T14, T20, T21 |
| not known, 3 | T09, T11, T16 (the right twins too) |
| "nothing found", **refused, 5** | T04, T05, T15, T18, T22 |
| "nothing found", and it works, 3 | T02, T03, T07: a step that was done before is passed over, a note is written after the lock |
| "nothing found", cannot go live, 1 | T23, see "Filed" |

T05 is mild: "Return" is refused, but goes after somebody takes the bicycle in by hand. The 11 that were told I did not press in their wrong shape, but T12 (cannot go live either).

## MUST
**1. A class: what the record's own earlier action did to the linked record (RAN: T04, T05, T22; made for it: P02, P03).** `#step` takes "some such record can stand there" as reason `act`. `waitsForEver` walks both records together, but asks only waits, never where a step begins; and it gives `notAsked` for every action that leads back (`#leadsBack`), also when that is the only way out: P02, "Pause" hands the permit back, "Go on" wants it Given.
**Smallest cure, tried and taken out again (RAN):** the stage where the first step over a link begins counts as a wait there; and when "passes" is true for no pair that is reached, that is a fault, archive or not. About 35 lines: T04, P02, P03 are told, every right twin reads as before. Over the 128 designs two new faults of this kind (a pump Written off, a work order Cancelled; NOT CHECKED whether true). T05 and T22 stay silent; T22 waits by a "when, then": "not known" there.
**2. A step writes into a box that Edit does not take (RAN: T18, one case).** "Renew" writes a level that is fixed when a member joins; refused every time. `#writtenWrong` says `notAsked` when no check reads the box, and nobody looked whether it can be written. **Cure:** not shown in that Edit: a fault.
**3. A class: `waitsForEver` ends with `notAsked` for every want but a stage and an answer (RAN: T15, one design).** Hours are asked for at "Close", and can be written only before "Bill". A round billed without hours never closes. The hint says "until then it is refused"; that "then" never comes, only Archive is left (it works). **Cure:** walk "at least one line" as well, and say "not known" for the rest.
**4. A class: ordinary designs that work are told as a fault (RAN, each pressed and works).**
- R03: "Close" asks for the answer, whose box stands on the record. Customize offers this only for a box that may stay empty (READ, `givenTextsOf`), so an owner can never make it good.
- T10 right: the hall may be chosen later, and "Confirm" waits for it.
- T20 right: changes need a yes only while the product is Ended, and "Receive" wants it Agreed. `yesOf(other)` does not look at the stage.
- How often: of the 128 designs 60 have a fault, 47 of them only "the box may stay empty"; 18 designs ask for a text like a reason to cancel.

**Cure:** what whoever is refused can fill in on the spot is a hint, as is done already for "when, then" (`stillOpen`). Tried: 60 designs with a fault become 49, R03 is quiet. T10 needs the same in `impliedMusts`. With both trials two pairs (19, W10) and one test (an engine's act behind an action) turn red; I did not look why.

## The reasons (READ, but where a design is named)
I count 28 places with `notAsked`. **Wrong in three:** `#writtenWrong` (T18), `waitsForEver` at `#leadsBack` (P02) and at its end (T15). **In doubt:** `#madeWrong` asks of a made record only its checks on values, not its other needs; NOT CHECKED by a design. The others are right as I read them.
P01 (a paper that the buyer can no longer get) is told, but in the same words as its right twin.

## SHOULD
- **The types ask for a word, not for a look (READ).** `toldOr([], reason)` and `worstOf([], reason)` make an empty list into a yes with a reason that was fixed beforehand, and `met('notAsked')` can be written anywhere. MUST 2 and 3 came in that way. Let `notAsked` be given in one place, which is handed the needs it looked at.
- The record says 124 designs; I get 128 on this commit, 60 with a fault, 0 without anything (RAN).

## Part 3, six ordinary designs
R01, R02, R04, R05, R06 read "nothing found" and work (RAN; in R02 the yes and the button were not pressed). R03 is told: MUST 4. T08 right is told too, and rightly: two patients with one chip do get stuck (READ).

## Filed, not this piece
A choice that is fixed once (T12, first shape of T18), or a box fixed once that a check at the save reads (T23), passes Customize and the compiler and cannot go live: `MODULE_FIELD_UNSUPPORTED` while the release is verified (RAN).
**NOT CHECKED:** the full suite, both type checks, the record's other figures, the 24 / 31 / 5 database tests of the lane. `config-reader` 94 and `setup-check` 47 unit tests are green (RAN).
