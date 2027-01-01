Verdict: REVISE
23f2d0a75b97644fe7da0080af7732a90f9c6c71

**For the owner.** 1. The general way works: I could not make a design in which something that ended came back by itself, and our next version was always the same to the byte.
2. Three small cures are needed. If your own calculation fills in an amount, ending it leaves the old amount standing: I saw 3 pieces at 10.00 booked as 20.00.
3. Some rights still come back by an ending, though you are told that none does. And one refusal says something that is not so.
4. Nobody can press any of it in the real sign-in. No question for you.

My cases and the bar (`EXPECT.md`) were pushed before the first press. All tests are in `reviews/CHANGE-1-S1/`. I had read `what-stands.ts` before I wrote my second way, so it is another way, but not a blind one.

## Musts
1. **A calculation that fills in a value "holds only a check".** RAN on PostgreSQL (`block-money.test.ts`): Amount = pieces x price, set by a `saveLogicBlock` with `uses.sets`, booked by a posting rule. Ended: the pieces go from 2 to 3, the amount stays 20.00, and 20.00 is booked. The approver reads only "Removes calculation". It is what `addDerivedValue` is refused for. It can be reached today too, by a next version of the calculation that is used nowhere (RAN: drafted). *Cure:* `taken-off.ts:185`: where a use `sets` something it holds `money` as well, until slice 6. Red today: `mine.test.ts`, MUST 1.
2. **Rights come back.** The record (line 5) and section 0 of the design say that such an ending is refused, whatever the kind. `opensRights` does not see: "may be changed later" on a link (`declareLinkLater`; RAN through the service: went live, the act was there again), sending by email (`declareDocumentEmail`), a sort of files that customers see (`addUploadCategory`, `visibility: customer`, which is closed for good for staff), and the writers of a work log (`addWorkLog`). The last three RAN without a database. The approver does read it for the link, and no more people may do it than after adding it anew; but a link can decide whose records a role sees. *Cure:* `live-rights.ts`: `documentEmails` and the customer's sorts of files go into `OUTSIDE`; an act that is there again, while its record type was there all along and no stage brought it, counts as a right. Red today: MUST 2, three tests.
3. **"It wrote nothing into your design" where it did.** Once a company ended a number series or a posting rule, every later ending of a change that another one wrote over is refused with these words, and the person is sent to "where it was made". RAN, both ways. Why: in `madeNothing` both plays stop at what the ending left behind, `upTo` gives null twice, and null equals null. Ending the later change first is a way round that nobody is told. *Cure:* a play that stops proves nothing, so return null there; better, leave the ending's remainder out of these plays. Red today: MUST 3.

## 1. The thirteen musts of the design read
- **1, 2, 3 cured** (`what-stands.ts`, `at`): RAN, four endings deep, three numbers one over the other, a set of three with one part in another form.
- **4 cured** (`patch.ts`, `unsupportedMember`; service, `#liveChange`): RAN, `difference` and `leaves`, alone by the assistant's channel and in a set.
- **5 cured** (`upgrade-replay.ts`, `stays`): RAN, two ways on, ended twice. **6 cured** (`declare-numbering.ts`, `declare-time-corrections.ts`): RAN without a database. **7 cured** (`askable`, `madeNothing`), but for must 3 above; `ends` of a rule that was replaced is READ.
- **10 cured** (`newMusts`, both ways): RAN. **11** refused in words: READ.
- **8, 9, 12 are not in this slice** (CHANGE-MUST), and a box can become a must already. So they have to land before the kind is opened. READ.
- **13:** slice 5 by the order; the part that belongs here is must 2.

## 2. Sixty designs by chance
RAN (`sixty.mts`): roles, approvals, closed actions, sights, sets of three, lines, stages; 150 endings, 148 endings of endings, 28 other forms. What stands was compared by the names people read, after each step. 59 agree; no role got an act that stood before. Our next version was the same to the byte each time, and one that really brings something new gave the live design and that. Two faults that I put into `what-stands.ts` were both found.
The one that differs (design 19): see the first should.

## 3. Money, stock, signature, right, approval
- Every kind but two, off and on again (`backs.ts`): RAN. What holds money or stock is refused also by a second ending and by the end of its own way off. The two (`declareOpenItem`, `declareOpenItemApplication`) could not be made in my harness: NOT CHECKED.
- Stages that a posting rule needs, ended before and after the rule: the compiler refuses (RAN), so "Undo" stays, but in words of a program. Nothing else was left naming what is gone (`dangling.ts`, RAN).
- Another own company: a type that becomes shared is refused (RAN). Another customer: the lane's test, RAN, passes. Posting, upgrade and company rule: the lane's tests, RAN, pass.

## 4. Records
RAN on PostgreSQL (`records.test.ts`): a value is there after ending, step back, ending, and back; a record that lacks the must is told when it is edited, and its action goes; of two people at once one goes live. Saved files and the history page: NOT CHECKED.

## 5. Landing and time
- No migration. The worked cases of 131 kinds give the same design by the old and the new code (`digest.mts`, RAN). Of the four faults I pressed one (`landing.mts`, RAN): the old code puts a put-away box on the form again, the new one does not.
- The first change ended in the real worker (RAN): 20 behind it 6.0 s, 100 behind it 13.7 s, 100 with 20 endings among them 9.4 s. The limit is 90 s and does not stop it. Drafting and compiling come on top.

## Shoulds
- Another form can give a link the name of a later link: two "Belongs to" on one record (RAN, service). Boxes, types, lines and actions are refused, but with "came later, end that first": say that the name is taken.
- Say in the record when a company notices the mended faults: with its next change or our next version, where a put-away box goes from a form.
- A number series that ended cannot come back once a number was given (lane's test, READ): "if it ends that ending, the rule is back" is not so for it.
