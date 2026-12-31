Verdict: REVISE
3867912a75894806d47226978c40992bc37760aa

HAND-SCREENS-3, what is to be taken from stock; the difference since 5db557cdd1. Read by git only, nothing was run. Two musts, both small and both in `pick-source-action.ts`.

## Musts
1. **A question nobody answered counts as "No", and the review then takes the kind off the list.** The first form shows only "Kind of record", with "Show what goes with it" and the main button "Review" under it. Choose a kind that is on the list and press "Review": `on` was never drawn, so it arrives empty (`taken` fills in ''), nothing refuses it (`required: false`), and `answers.on === 'yes'` is false. The review says "on the list → not on the list", and the yes takes off its stages, date and places. For a kind that is not on the list the owner reads "… are not on the list", with no form to go on. The sibling `datesForLots` asks again in this case (`unsaid`); this act does not. The tests always send yes or no, or press "Show what goes with it" first, so none sees it.
   Cure: where `on` is neither yes nor no, ask again with the kind chosen, so that the rest is drawn with what counts now, and say that it has to be answered. A test: only the kind sent, for a kind on the list and for one that is not; neither gives a review or "nothing". A control for it.
2. **A yes goes through although what counts now changed since the review.** `agreed` holds the company and the new choice, not what was read as "now". If another owner changes the same kind between the review and the yes, the yes passes the comparison and replaces their whole choice, and the review had shown an older "now". The gateway's order is a digest over everything the engine read, and the catalogue says of this act "What counts now and what will count are compared before the run". That is not so today. The database only adds a row, so nothing there catches it.
   Cure: put what was chosen before into `agreed` (`was: now ?? null`). The yes then answers "changed" and the owner looks again. A test: the stored choice changes between the two reads, and `agreed` differs.

## Shoulds
1. **A unit with one link to a place cannot be put on "no place known", but the review and the part say so.** `unitsOut` uses the only link whatever is stored, unless it is "off". The owner can untick it now (the old page had no such choice), reads "no place known", and the list shows the place all the same. The part says the same untrue thing where the link came into the design after the choice. Cure: in `pickSourceWords`, with one link and not "off", name that link.
2. **"In just this way already" is judged by the words.** Two dates or two links of one name, or a stage that is gone and a new one called the same, look alike, so the change is refused with an untrue sentence; the way round is to take the kind off and put it on again. Cure: compare the values (stages as a set), and show the words.
3. **What no longer fits is said in the button and in the report, not on the part.** The old page said that a chosen kind is not in the design any more, or not to be read. The part shows it as an ordinary row; the same for a stage that is gone. Cure: the words the button's list has already ("not there any more, or not shown to you"), on the part too.
4. **Another kind chosen after the first:** after "Update the choices below" the answers of the first kind stay. "Yes" or "no" is the first one's, and the stages and the date of the second stand empty although it has some. The review shows now and after, so nothing happens unseen. It is should 4 of the last read, with five questions now instead of two.
5. **A kind that is gone, with "Yes":** a review is shown that the write then refuses. Say it before the review.
6. `pick-sheet.test.ts`, the cancelled stage: it asked for 422, now only for "not given", which any failure satisfies. Ask for the sentence ("have other stages now, or a cancelled one was named").

## The questions of the handoff
- **More or less than on the old page?** An owner alone, as before; a colleague gets neither part nor button, and a form sent by hand is refused. An owner's role holds for every company of the business, so no company is hidden from them and told as empty. The company is that of the page, and the database asks whether it is live.
- **The right** is asked at the offer (`may`), at the review (`may` and `read`), at the yes (again before the run), and by the database at the write.
- **Is what is written what the review showed?** The stages, date and places written are those agreed to, and a design that changed in between is refused by the release in the digest. Not so: must 2 for what stood there before, should 1 for the place.
- **A choice that no longer fits:** see shoulds 2, 3 and 5. A stage, day or link that is gone is refused in words at the write.
- **The part:** unread is told as unread and empty as empty, both with a test. A colleague gets no part.
- **The changed tests** ask as much as before, but for should 6. The controls take away the right line and name the right reason, by reading.
- **The shoulds of READ-HAND-SCREENS-2-2:** 1, 2 and 3 are cured, each with its test changed or added. 4 is left, and the record says so.
- **RULE ZERO:** holds. The kinds, stages, dates and links come from the company's design; no page or trade is named. The old page, its parameter and its two links are gone, and the baseline only lost lines.
- **The record** is complete: no migration, right, login, table or package, and none is in the difference. Its line "the button shows what counts now and what will count" needs must 1 and 2 to be true.

## For the owner
Nothing new is opened. Whoever opens the pick list in the real sign-in has to open the placing of this button with it, as the record says; that stays the owner's yes.
