# STANDING-YES-1 slice 3, the cured difference: who may do what

Verdict: REVISE
781ba27d0337f3dcfc2236396095f8db0b6c145a

I read only the difference 1cff157c74..781ba27d03, without ci.yml. I used the snapshot for the installed functions and grants. Everything is by reading; nothing was run. There is one must, and the cure itself brought it in (point 11, "what the act said of it"). My two musts and my shoulds of the first read are cured.

## MUST

**1. History now tells figures to people who may not read them, through "The act said of it: …".**

Places:
- `packages/postgres-provider/src/standing-yes-told.ts:64` (`notesFor`)
- used at `record-changes-read.ts:1255`
- `packages/runtime/src/press-notes.ts:45` and `:94`
- `line-stock-draft.ts:1817`

The figure of the yes is guarded well by `readsCounted`. The sentences beside it are not. There are two ways:

- **A slip: no question is asked at all.**
  - `line-stock-draft.ts:1817` stores bare sentences, without what it takes to read them (`noteReads`). `readablePressNotes` gives such a result back as it stands (`press-notes.ts:94`).
  - Example: an owner signs "make the slip for a job", and the business shows changes on slips. A program makes slip Kiln/1, two of a set are missing, and the act keeps "Short here: BOLT (2 of 5). Nothing of it leaves until …" (`:559`).
  - Dora drives. She may open slips, but not stock, items or the lines of jobs. She opens the history of Kiln/1 and reads what is on the shelf.
  - The same goes for "Line 3: 4 of it were used already …" (`:778`).
  - Until now only the person who pressed read these sentences.
- **A draft of a bill: only the type is asked, not the field and not "own records only".**
  - `readableRecordTypes` asks `previewEligibility` alone.
  - Example: a role reads jobs and their lines, with the charge hidden. A line GASKET waits, so the act keeps "GASKET (CAD 45.00) waits: it is billed once …" (`docgen-bill.ts:1506`).
  - The history says "an amount that you may not read" and, two sentences on, CAD 45.00.
  - It is the same with what a supplier still has to bill (`:2010`). The press itself leaves that out for whoever sees only their own records (`boughtUnread`, `:779-786`); the later reading does not ask that.
  - The program acts with the owner's rights, so the full text is what is kept.

How certain: traced to the end in the code for both. The new tests read the notes only as a manager (`standing-yes-bills.test.ts`), so they stay green.

Smallest cure, in `notesFor` alone:
- A sentence without `noteReads` is not told.
- A sentence is told in full only if, for every type it is about, the reader reads the whole list and no field of it is withheld. That is the question `readsCounted` asks already. Otherwise the plain sentence stands there.
- Better still, `line-stock-draft.ts` stores its sentences with `storedPressNotes`, each with a plain one and its types.

Tests: a reader of slips without stock, and a reader of jobs with the charge hidden. `standing-yes-update` has a role of that kind already. Add one control.

## SHOULD

**1. Goods that were bought for a job go back, and nobody is told that the job loses its hold.**
- Example: 4 SEAL are ordered for a line of Kiln, arrive and are held for it. A program sends 1 back, and the hold falls to 3.
- `planLineStockSentBack` lowers that hold, but `planGivingWay` puts it among `reliefs` and not into `giving` (`waiting-stock.ts:769`). `givingWayWords` reads only `giving` (`giving-way-review.ts:49`), so there is no warning and the act is done.
- A person's page does not say it today either, so the program does no more than a person would. But "FOR THE OWNER" (`STANDING-YES-1.md:29`) promises that goods "held for another job" wait for a person. The new test covers only goods bought for nobody.
- Cure: say it in the review too (then it is a warning like the others), or correct the sentence there and on the signing page.

**2. The closed inner list is missing for the third kind.**
- `documentPosting`, a bill's target, its lines and its rules are listed. `lineStock` of a slip is not (0499:123-136), and neither is the level below, such as the lines of a posting or the price of hours.
- Nothing is open today. The schemas are strict, and a signed yes ends when any such word changes, because the whole act and the whole button are in the contract.
- But a new word there could be signed for without anybody having looked at it. One line for `lineStock` is enough.

**3. The sum of the day, for whoever sees only their own records.**
- "That day so far: CAD 100.00, 2 in all", beside "This one: CAD 15.00", tells the other record's 85.00 (`standing-yes-words.ts:69`). The same goes for "… that day would be above …" in the list of what waits (`workflow-answers.ts:1839`).
- Where the figure stands on the record itself, only that one record is asked. This is from slice 2.
- Cure: tell the day's sum only to who reads the whole list.

## WHAT HOLDS

**Your seven points**

1. **What an act makes, and unknown words.**
   - `standing_act_makes` names the slip and its lines, the draft and its lines. It feeds what is told, the contract, the reserved types and the followers.
   - The bill is rightly not in `standing_act_leaves`.
   - The stage that goods leave is told as `out`. A workflow cannot listen to leaving alone, because its trigger always names the stage it goes to.
   - `gathers` is right in both places. What undoes a finish is followed back, and the schema allows no longer chain than is followed.
   - No way round by a later design: the contract and the whole judge are asked again once for each release, when the wish is taken. So a type of arrival that becomes a finish later also closes the return that was signed before.
2. **Dropped and made anew.**
   - `standing_yes_told`, `_why` and `_offer`: the pages' login before and after, and nobody else.
   - `_identity`: the worker's login only.
   - PUBLIC is taken away in the same transaction. SECURITY DEFINER and the fixed search_path are kept, and `jit` off for the offer.
   - Compared by the installed text: only the named columns and the new answers differ. No caller asks for the old column names.
   - The four new functions inside can be called by no login. Between the two snapshots no function outside this packet changed.
3. **`standing_yes_identity`** tells the operations of the one yes whose lease the worker holds, in its own tenant. Nothing of another company or another yes.
4. **The figure itself**
   - No named type is nobody's leave. Whole list, withheld fields and company are asked.
   - The refusal for the unit names two units and no figure.
   - The page of the signature and the list of yeses are for owners only.
5. **The end of 0499**
   - Each migration is one transaction, so trigger off, filling and trigger on stand or fall together. If the rows were not seen, the new CHECK would refuse the update.
   - An ended yes cannot be made live (`standing_authority_only_ends`). A suspended one fits the CHECK, for no lapse writes a `stopped_by`.
   - Older yeses keep 0 days back and `aloneRecords`. For the acts of slice 2 the parts, and with them the contract, come out the same. No yes becomes wider.
6. **Ended, replaced or right lost between lease and act; two workers; the same wish twice.** The functions for claiming, leasing, taking, counting and looking again at the commit are untouched by the cure. What I found sound in the first read stands: a new lease makes the old one worthless, and what is not counted is undone.
7. **`migrationsDirectory`:** `main.ts` and both command lines name each option by hand and pass it nowhere. No setting or argument reaches it.

**My first read**
- **Warnings:** all three go through `withWarnings` and stop the program. The own record's helping lines do not. A job over many leaves such a record to a person, who can go on at its page. Both halves of a delivery carry their words.
- **Day:** both sides use the company's calendar, and no calendar is a refusal.
- **Listed rights:** one without an act has to be a read of the design, or one of the three gates.
- **Form:** the word of each kind is asked there too.
- **Undo:** for a button's act it only tells and changes nothing. Its list answers owners only.

**Controls:** the four new ones and the moved one change the line they are about. The two on the database fall by the act or type they name.

## FOR THE OWNER'S LIST
- Should a person read it first when goods that were bought for a job go back to the supplier? Today neither the program nor a person is told. My advice: yes, for both.
- The units offered on the form are those of all goods of the business, not of the one company. They are names of units only.

## NOT READ
ci.yml. The snapshot beyond the functions of this packet and the comparison of all function texts. The tests I read, but did not run. The money side (accounts and cost) I leave to the other reader.
