Verdict: ACCEPT
e1db665f0a3fe1a9067b414550ed104ab2309baf

Read with git only: the difference from 75ec6ec6c4, what it touches, and a trial join held outside the repository. No test was run; "red before" is judged from the code.

## Musts

None. The three of the first read are cured in the code:

1. **After the tick the page no longer says that nobody agreed.** `previewMoveRefusal` leaves `wordsAgreed` out (`looking`), and also "the figures were not read", which hid the figures in the same way. The press itself is unchanged: it asks for both. The yes to figures goes along only when their sentence stands on the page. `words-agreed-paid.test.ts` would have been red before in both cases; controls `wa-said-after-the-tick` and `wa-figures-not-shown` name the right reason.
2. **The board, as ruled.** `boardTask` asks for the words before its review and again at Confirm. If any are left there is no box, no Confirm and no grant; it says where to agree, gives the link, and says that nothing was agreed to and nothing changed. The link is left out for somebody who may not open the record. Words agreed to before let the card move. Clicked through in `words-agreed-clicks.test.ts`; control `wa-on-a-board`.
3. **The company is kept with the yes** (`wordsAgreed.<number>.<company or none>`) and asked for with it. The writer takes the company from the stored row, never from the page. A type without a company says "none" on both sides. One ID in two companies is pressed for real in `words-agreed.test.ts`; control `wa-same-id-elsewhere`.

Shoulds 1, 3 and 4 are cured, with their tests where there is something to test. Should 2 is cured for the steps of a Task and for the assistant; one door beside it was opened again, see should 1 below.

Also right: a refusal took the name of a record by its ID alone; it now asks for the company too.

Checked again: the database part is the same as at 75ec6ec6c4; all 9,045 control texts stand exactly once; suites 878 to 883 stand once each in the workflow and in package.json, and the two new test files belong to 882.

## Shoulds

1. **An exchange no longer says beforehand that words stand in the way.** `previewExchangeStage` (`semantic-operation-gateway.ts:4617`) uses the same `previewMoveRefusal`. At 75ec6ec6c4 the review was refused with "Nobody has agreed to ..."; now Confirm is offered and the press is refused. Nothing is changed and no yes is kept, so no must. Cure: ask `previewWords` for the other unit there and give `wordsElsewhere` as the refusal; one test.
2. **The same cure in the review of an action with steps has no test of its own** (`prepareMoveReview`, `credit` only without a stop). The two controls hang on the page without steps. One case: an action with a step, a bill not paid, and a limit that may be passed; its input must hold no `figuresSeen`.

## For the joiner (302 at 5fad3e5a73, A2 at 3f84ceba4b)

**Turn nothing red by themselves, or only late:**
1. **`warnsBeforeMove` moved.** In 302 it stands in `packages/operations-agent/src/catalog.ts`; A4 adds its line `c.kind === 'wordsAgreed'` to the old copy in `session.ts`. Taking 302's side of that conflict loses the line, and the assistant no longer says that words are asked. Put it into `catalog.ts`, take the old copy out, and give it a test.
2. **302 has more doors that go by `warnsBeforeMove` and then ask only `previewMoveWarnings`:** `bulk-jobs.ts`, `open-item-step-engines.ts`, `row-make.ts`, `workflow-answers.ts`. None of them says the words. The press refuses, so no yes is invented, but a person says yes to something that cannot go through. Best said in one place: `wordsElsewhere` of `previewWords` beside those warnings.
3. **A2 would say "Somebody of the company looks at this." of words, always.** `restsOfThing` takes a kind without reads as unknown, except `textGiven`, and the reads of `wordsAgreed` are empty. Add `wordsAgreed` beside `textGiven` at `known`.
4. **A2's answer and the company.** `conditionStands` goes through `RECORD_FACT_ANSWERS`, so it reaches `wordsAgreedFact` and `agreedBefore` with the company: right as it stands, and no second reader may be written. No test there would notice the company missing. Add one: the page of a record whose ID stands in two companies, agreed to in one, says "Done" there and "Still needed" in the other; name it as a second kill of `wa-same-id-elsewhere`.
5. A2 will not compile without `wordsAgreed` in `NEED_KINDS` and `conditionWords`. Give it `outside: 'words'` (reserved for A4) and put it into the list of the test "a stranger may bring only ...", else the checkout never offers it. Put the kind into `PLAIN`, so that the page is compared with the press.
6. **Suites 881, 882 and 883 are taken in 302.** The first lines of the five A4 tests join without a conflict and run inside other suites. New numbers after 915, and package.json, workflow and lists with them.

**The migration:**
7. `0421` is taken (`0421_agent_runs.sql`; A2 has a 0421 as well). New number after 0449 and after A2's.
8. **A4's file states `staff_member_closed_part` whole, from a text far behind 302's: as it is, it would open again what 0428 to 0449 closed.** Change both functions in place, in the form of `0449_linked_has_closed.sql`: the row `('guardMove','$.**.kind ? (@ == "wordsAgreed")')` before the comment `-- SELL-HOME-1: what may be sold or written off, ...`; the line of `staff_part_waits` before the comment `-- LINK-DAYS-1: ...`, as A4 does now. Both comments stand exactly once in 302's last text.
9. 300 states both functions whole again (its 0447 to 0449) and 299 has numbers up to 0445. Whoever lands later must stand behind the other and change in place. The file of A4 is then safe; 302's own 0447 states the first one whole and needs the same care.
10. The older evidence files: keep 302's file names (0447, 0438, ...), not A4's 0421. Only `wa-closed-sql` and `wa-closed-in-a-set-sql` name the new file. Run those two and `aw-row-in-the-database` red again. Add `OUTSIDE-1-A4` with its row to `OF_LANES` of `closed-parts-kept.test.ts`.

**The rest:**
11. Reader 310 is taken (`FORM_PART_SURFACE_READER`); 412 is the last one: take 413 or higher.
12. `move-condition.ts`, "each thing once": keep `words:<title>` beside 302's `has:`, `bank:` and `changed:`; else two texts on one action are refused.
13. `requireConditionsMet`: keep `readyBeforeMove` of 302 and the filter by `looking` of A4, both.
14. `record-fact-draft.ts`, `guard-move.ts`, `customize-screen.ts`, `record-fact-forms.ts`: both sides, also in the list of `alone(...)`.
15. Make anew: the picture of the database, `staff-kind-fields.json`, the company-rule pins, the count in `expected-red-live-target`.
