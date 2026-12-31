Verdict: REVISE
0d2cdda18a9714b67612c3b80b33f5a210ef1c8e

Read with git only: the difference from eb97c080cb and what it touches. Nothing was run. The rule itself holds. The one must is a line in the migration that breaks a control of A1. Whoever joins can cure it while renumbering, and it needs no second read.

## Musts

**1. The migration stops A1's control on the same function from proving anything.**
`db/migrations/0421_linked_has_closed.sql:8-9` looks for the line `('guardMove','$.**.askedWhen'),` and stops with an error when it is not there. A1's control `aw-row-in-the-database` (`test/evidence/OUTSIDE-1-A1.expected-red.json:287`) takes exactly that line out of 0420.
- **How it goes wrong:** with the control on, 0421 raises "is not the text this change was written for". The database never comes up, and the case "closed in the database, alone and in a set" never runs. The control goes red for another reason than `OUTSIDE-1-A1 row`, so it fails, and nothing proves any more that the database keeps "asked only when" closed. The same happens in BATCH-302, where the control points at 0447 with the same line. The record says only that the control texts are found, not that A1's controls were run again.
- **Cure:** anchor on a line that no control takes out, for example the comment `      -- SELL-HOME-1: what may be sold or written off, and how its stock leaves.` It stands once in 0420 and once in 302's 0447, and in no control text. Put the new row before it. (A6's migration already anchors on a comment line like this.) Then run `aw-row-in-the-database`, `aw-set-in-the-database`, `lh-row-in-the-database` and `lh-set-in-the-database`.
- The other half (`staff_part_waits`, anchored on `addRatePlanVersion ... prepared`) is right: no control takes that line out.

## Shoulds

1. **Two moments are compared by day, and nobody is told.** `linked-has.ts:69-89` (provider) turns both sides into the company's day. A permit good until 10 May 08:00 lets a hire go that comes back 10 May 17:00. The sentence (`linked-has-draft.ts:103`) and the refusal say "not before", which is not so for those two hours. Cure: where both sides are moments, compare the moments; or say "compared by day" in the approver's sentence and on the form (`linked-has-forms.ts`, "And valid long enough").
2. **After a merge of duplicates a finished paper is forgotten.** A merge leaves finished records on the old name (MERGE-RECORDS-1). `linkedHasNow` looks for the ID of the record that stayed, and never asks where a merged one went; `linksAgree` does (`linked-record-facts.ts:240-262`).
   - A "Followed" course (last stage) of a person who was merged no longer counts: refused, "There is none", though the course is there.
   - Worse with "asked only when there is one": a warning in its last stage that names the old customer is not found, so the signature is not asked, without a word.
   - Cure: look for the record and for all that were merged into it; or, for now, say it under Limits and in the approver's sentence. `noOther` has the same gap, so it may be one cure for both.
3. **A crash in a small window.** `linked-has.ts:283` reads `until!.theirs.label` for every record in a wanted stage. If the rule has no date and somebody accepts the paper between the search (line 194) and the list (line 217), `until` is undefined: the person gets a program error instead of a sentence. With a date the sentence is then wrong ("earlier or empty"). Cure: when `besides` finds one in a wanted stage and there is no `until`, throw `busy(given.subject)`.
4. **The order in the search serves nothing and can cost much.** `linked-has.ts:185` has `ORDER BY` the record's ID with `LIMIT 1`. One is enough, whichever. With very many papers spread over few customers, PostgreSQL may walk the whole table in ID order instead of using the index on the link. For a customer with none that counts, it then reads all of it, inside the action. Cure: take the `ORDER BY` out. I did not see a plan; this is by reading.
5. **Time is measured with 40 papers only.** The index is there and fits (tenant, environment, company where both belong to one, link: `compiler/src/storage.ts:1541-1546`). Measure once with 100,000 papers, one customer with 10,000 that all ended, and one with none.
6. **The count for whoever writes "asked only when"** asks each of up to 100 records by itself, at least two trips to the database each, more for a type that can be exchanged (`asked-when-read.ts`, the `namers` loop; `asked-of-last.ts`, `LAST`). Bearable for a draft; one statement for all records would be better when this is opened.
7. **Three ways an action runs have no test of their own:** a workflow, the clock, many records at once. The record says so. By reading they pass the same place (below). One case with ticked rows, one good and one bad, is cheap and worth it before it is opened.

## What holds

**Can it be passed when it should stop?**
- Same linked record, company, stage, day and "not archived" stand in one statement (`linked-has.ts:175-189`). The company is the one the action's own row was written in, never what the person sent.
- **The edge of the day:** the very day counts, the day before does not, an empty date is no. A moment is taken in the company's time zone with its own start of the day. Tested at 22:30, which is the next day by UTC.
- **An empty link, an empty date on the record, a linked record that is archived:** refused, each with its own sentence. In "asked only when" they count as "cannot be told", so the thing is asked, for "has" and for "has none".
- **Withdrawn between the look and the press:** asked again inside the action, after its UPDATE of the own row, and the paper that is found is held (`FOR SHARE`) until the end. Tested both ways, also for a paper because of which something is NOT asked. What the action's own steps change is asked again at the end for things left out (A1's place).
- **It never waits:** a paper somebody is changing is passed over. Another one will do; if it is the only one, the person reads "Try again". It counts as "cannot be told" for "asked only when".
- **After an exchange** the machine the record has now has to be named (`unitNow`), with a test and a control.
- **A design that changed:** a date, stage or link that is taken off later makes the design refuse (`moveConditionProblem`). A condition that cannot be compiled stops the release (`projections.ts`, "declared and not compiled").
- A record never counts for itself.

**Every way it runs.** Every change of stage that a rule may stand on goes through `transitionRecordState` and `requireConditionsMet`: a press, ticked rows, a step of another action, an approved request, a workflow, the assistant. Actions the system makes by itself take no such rule. An action a customer decides over a link takes none either, and the compiler refuses the two together (`compiler/src/documents.ts:435`). An import runs actions by the same place; what it only creates passes no action, as with every other rule. Things that go by A1's reader (what goes out, work behind a bill, who waits) get the live release and answer the same question.

**What it tells.** Who may not read the papers gets one sentence, the same whether there is none, a late one or a withdrawn one; "Try again" names only the own record. Names go through `names.told`, which knows the company and "only their own". The date itself is never told. A workflow and the assistant get no more than the person's rights. The approver's sentence and the assistant's list hold names of types, stages and fields only. Who writes a rule and is signed in gets no count.

**The migration.** Both functions are changed in place from what stands in the database, checked to be there exactly once: nothing older is lost. Grants, `search_path` and the kind of function stay. No new function, so no SECURITY DEFINER. Closed in four places: `STAFF_PARTS_CLOSED`, `onNoForm`, and the two functions; inside "asked only when" too. I found nothing open in the real sign-in.

**RULE ZERO.** No type, trade or page is named. It is a kind of the existing rule on an action, sayable by clicking and by the assistant, on types the tests make up. The second page of the form is Customize itself.

**Tests and controls.** All 13 controls name live text, and by reading each reddens for its reason. No older test was weakened: the two older unit tests get one entry each, the exchange test gets a type and a case. No old expected-red file changes in this difference (those lines came with A1). No limit is raised. The only older control harmed is that of must 1.

## For the join (BATCH-302, on 296)

Looked at 302 as it stood at dc76155801: A1 is migration 0447, reader 410, suites 1080 to 1082; A6 is migration 0448, reader 411, suite 1083.

1. **Migration:** 0449 in 302, but 301 has 0449 to 0452 already, so give it a number that stays free when both land. First must 1. Both texts it looks for stand once in 302 as it is (0447; 0438 for the set).
2. **A4 has to be rewritten.** Its migration states `staff_member_closed_part` whole, from the text before A6 and A3. A6 is in 302 already, so A4 as it is would silently take A6's rows away, and A3's if it comes after it. Turn it into a change in place. A2, A3 and A4 all still have a file 0421.
3. **Reader:** `LINKED_HAS_OPERATION_READER` is 310 here, and so is A4's. It must be above 410, not only free, because it stands inside "asked only when"; 411 is taken by A6, so 412 or higher.
4. **Suites** 881 and 882: give new numbers after 1083 in `package.json`, `ci.yml`, `run-matrix.sh` and the first line of the two PostgreSQL tests.
5. **A2, silent if forgotten:** `restsOfWhen` reads only `known` and `lines`. Add `linkedHasReads` of each of `when.namers` to `whole`. I checked A2 at 2232066ec7 (`packages/postgres-provider/src/step-needs.ts:397-417`), and it is still so: without it, a person who may not read permits learns from a line on the page whether there is a valid one. One test with "has none" and such a reader. `NEED_KINDS` gets `linkedHas: {}`. A page must call without holding (`otherwise` as A2's `holdsStill`), or it locks papers and says "Try again" on a page.
6. **`condition.ts` and `condition-sql.ts` by hand:** 296's `hasWords` and `dayOfMonth` and A3's `linkedHas` meet in every `switch`; keep all. `linkedHas` belongs only where lines are allowed. The type check finds most; look yourself at `needsDays`, `some` and `namerQuestions`, whose `default` hides a missing one.
7. **`move-condition.ts`:** keep every branch of the "each thing once" key (`bankMatched`, `unchangedFor`, `wordsAgreed`, `hasLine`, `nobodyHas`, `has:`), and `linkedHas` in the list that is compiled from the original design. The same for `askedOf` in `guard-move.ts`. A7 meets it in `move-condition-schema.ts`, `record-fact.ts` and `reader-rungs.ts`.
8. **`last-function-text.ts`:** 302 has the newer version, from A6. Keep that one, not A3's.
9. **Controls:** `lh-row-in-the-database` and `lh-set-in-the-database` follow the new file name; keep both on the list looked at by hand and count `CLASSIFIED` anew. The older controls on `staff_member_closed_part` stay on A1's file (0447), for A3 does not state the function anew.
10. **`closed-in-sets.ts`** builds `kind=linkedHas` rightly as it is. Do not add it to `OPEN_IN_A_SET` or `OPENS_BY_NAME`.
11. **Make anew, never by hand:** `db/schema.snapshot.json`, `staff-kind-fields.json`, the pins of `customerBWords`.
12. **Run after the join at least:** `linked-has`, `linked-has-clicks`, `booking-edges-exchange-return`, the six `asked-when*`, `closed-parts-in-sets`, the 13 controls here and A1's two on the database.

## For the owner: what is new

- **No new table, login, role, right, setting or function in the database.** Two functions that are there and keep things closed get one line each, so that this stays closed too.
- **New:** an action can need at least one record of another type, such as an accepted permit of the customer that is still good on the last day of the hire. It works on every type with actions, also your own. And something can be asked only when there is such a record, or only when there is none ("a photo only when the customer has no valid permit").
- **Closed everywhere in the real sign-in,** until you say yes to it.
- **Good to know before you open it:** it looks at the moment of the action, not later: a hire that is made longer afterwards is not asked again. Whoever may change an accepted permit can also change its date, so set who may edit it in that stage. When something is asked only without a valid permit, being asked for it tells the person that there is none.

## What I could not check

- That the tests pass and the controls redden: I ran nothing. Must 1 comes from the texts, which are the same to the letter.
- What PostgreSQL does with very many papers (shoulds 4 and 5).
- The joins: I compared this commit with each neighbour singly (296 0ca7d3359b, 301 8408596333, A2 e12c34d9fd, A4 5ff2c1a0b0, A6 1ec7946a46, A7 8eca7e5b32). 296, 301, A2 and A7 have newer commits since; I did not compare those again, except A2's `restsOfWhen`. The numbers in 302 are from dc76155801.
