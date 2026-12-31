Verdict: ACCEPT
3f84ceba4bf82dd2e8007ca65c3fd6fa390ea4b7

Read with git only: the difference from 0456425dd8, and what it touches. Nothing was run. `step-needs.ts` is `packages/postgres-provider/src/step-needs.ts`.

## Musts

None.

**The three of the first read, each cured at its cause, with a test that must have been red before and a control on the very line of the cure:**

1. **Another record of the same type.** `READS_ITSELF` names the few kinds that read the record itself; every other kind, a later one too, asks for the right to see all. In `restsOfWhen` whatever a link names is `whole`. The test takes a Zibbet that "replaces" another one, and a role that sees only its own: he reads the same before and after the hidden record changes, and is still told what rests on his own record. Controls `sn-own-by-type`, `sn-own-when-by-type`.
2. **Lines.** The read of the line type is asked for `linkedActive` with a line, `linkedHereIn` through lines, and the agreed price (its line, amount, mark, and the bill it is on). A line nobody can read is told to nobody. Tested without the right, both ways, and with it. Controls `sn-lines-of-the-linked`, `sn-lines-that-link-here`, `sn-agreed-price`.
   - The lane found the same fault in totals, from my third should, and cured it: `sn-total-of-lines`. Such a total can only add up the record's own lines (`approval-amount.ts`), so the plain read right of the lines is enough.
3. **What the press brings.** Values typed in with the request for an approval, a field an own step sets, and a total where a value or a line is written, make "asked only when" a matter of the press. Compared with the real press for the approval and the own step. Controls `sn-typed-in-for-a-yes`, `sn-own-step-sets`, `sn-own-step-adds`. One half is left, see should 1.

**My shoulds.** The lock has its own control, `sn-an-action-holds`. My proposal was wrong and the lane showed why: a void holds the record as well, so "void race" stays green. The new test asks the function itself, in a writing and in a read-only transaction. `g16-linked-reads-s2` has its line and its assertion. The place of the design and the type shared by all companies stand in the record.

**Did the cure break anything?** Nothing found. The rights only became stricter; whoever may read everything is told what he was told before. The migration, the locks and the comparison with the press are unchanged. No new table, login, right or function.

## Shoulds

1. **The other half of must 3, one line; best cured at the join.** Where an own step fills in the very field that is asked for ("Finish" asks for the finish day, and its own step sets it to today), the step writes before the action is judged, so the press goes through. The page says "Still needed" for ever. `judgeNeeds` looks only at `typedInWith` for the state `press`. Cure: there also the `setField.fieldId` of the steps without a `relationId`; the word is already right, "Filled in with the action". One more case in `test/unit/step-needs.test.ts`. Nobody is told too much and the press is right, so it is no must.
2. `changedByPress` does not know the type of a record that a step makes (`step.makes`). Today no condition can go by such a record. With A3 one can: see below.

## For the joiner (batch 302, refs/look/302 at f9ce473dd9)

**A2 on 302 itself**
1. **Two kinds of 294 are not known to A2: `bankMatched` and `unchangedFor`.** Both get `{}` in `NEED_KINDS` and a sentence in `needWords`. Forgotten, it is red by itself: the type check (both places) and `step-needs.test.ts` ("every kind an action can ask has its place"), which also wants each compared with the press: in `PLAIN`, or by `needsBeside` in a file that presses it.
   - Leave both out of `READS_ITSELF`.
   - **Silent:** `bankMatched` with `here: true` reads records that link here without asking their company, as `linkedHereIn` does. Put it into the `oneCompany` check of `restsOfThing`, by its `relationId`.
   - Neither takes a lock, so both work on a page that may not write.
   - `listEmpty` is asked of a press and is no kind of `CompiledMoveCondition`: it does not belong here.
2. **`record-facts.ts`, conflict:** keep `type Kind = CompiledFact['kind']` of 302 AND `holdsStill` of A2. After the merge, search the facts for `otherwise === 'refuse'`: where it decides a lock it must be `holdsStill(asked)`.
3. **Migration 0421** gets the next free number after 0448, and after A3's. In 302 the last text of `transition_guard_signature` is still 0349, so the file goes in as it is. Its name stands in three control files: SIGNED-MOVE-1 (five), PAPERS-LINKED-1 (one), OUTSIDE-1-A2 (one).
4. `CLASSIFIED` is one more than what 302 has then. Suites 881 to 883 are taken: after 1083 and A3's. The other conflicts are lists: `ci.yml`, `package.json`, `run-matrix.sh`, the producers, `g16`, and the first lines of `semantic-operation-gateway.ts` (keep both).

**A2 with A3 (0d2cdda18a, the fact `linkedHas`)**

| What | Forgotten, is it red by itself? |
|---|---|
| `NEED_KINDS`: `linkedHas: {}`. The company answers it, a stranger does not. | Yes: type check and unit test |
| `needWords`: a case with `linkedHasPhrase` (label, link, stages, days), `about` the own link where there is one | Yes: type check |
| It is compared with the press, met and missing | Yes: the unit test asks for it |
| `linkedHasFact` passes `condition.otherwise === 'refuse'` as "hold". It must be `holdsStill(asked)`, or the page asks `FOR SHARE` in a transaction that may not write, and fails | Only by that comparison, and only with a rule that refuses, not one that warns |
| **`restsOfWhen` must read `when.namers`.** To `whole`: `...(when.namers ?? []).flatMap((one) => linkedHasReads(one).map(({ queryId }) => queryId))`, that is the get of the type that names it and, where there is one, of the linked record | **NO. Silent.** `namers` is optional, and nothing else looks at it. Somebody who may not read permits then learns from a line that stands there or not whether there is a valid one |
| `changedByPress`: add `step.makes` to the set of types, for an action whose own step makes such a record | **No.** The page only says less than the press |

- Hidden fields need nothing: `names: [when]` holds the namers whole, with stage, days and links. A day of the record that the action writes is found as well.
- As a thing, `linkedHas` needs no entry in `READS_ITSELF`: its two reads are `whole` by themselves. Do not put it there. `oneCompany` is not needed: it asks the company itself.
- `askedHere` keeps A3's last argument `holds`: `true` only in `requireConditionsMet`, never in `whatIsNeeded`.
- **Two tests to add**, for the silent one: "asked only when it has none", read by somebody without the right to that type, once with a valid paper and once without: the same answer, `asked: 'unknown'`. And the same with a type that names itself, for somebody who sees only their own. One control that takes the `namers` out.

**A2 with A7 (an amount inside `billsPaid`; read at 8541221128, being corrected)**
- **By itself right, after a plain merge:** the kind is the same, so `NEED_KINDS` stays. The read of the record (`amountTold`) comes in through `recordFactReads`, the amount and currency fields through `names`, and the key `billsPaid:amount|...` through `#grantedReads`, which the page uses too. Whoever may not see one of them reads only that the company looks at it. So does somebody who sees only their own records, though the refusal would tell him: stricter, fine.
- **`hold`:** A2 has `hold = holdsStill(asked)` as the default of `billsPaidFact`. Keep it, and see that every lock the correction adds goes by that `hold`. A lock without it is red only where the page is asked beside the press.
- **Silent, the words:** `needWords` says "Its bills are paid as far as they have to be". With `amount` say "CAD 500.00 is paid for it", or "as much as “Deposit” says is paid for it". No figure of the record in it.
- **Silent, the press:** where the action or its own step writes the field that says how much, the page goes by the old amount: "Done", and the press refuses. `press` would be the wrong word, for typing an amount pays nothing. Say `unread` there, or at the least write it under Limits.
- **Silent, the comparison:** the kind is compared already, by `going-out-paid`, so nothing asks for a case with an amount. Call `needsBeside(['billsPaid'])` in A7's own PostgreSQL test. Its two musts change what counts as paid, and the page follows because it asks the same function.

## What I could not check

- That the tests pass, that they were red on 0456425dd8 and that each control turns red: by reading, yes. The record says all were run.
- The page times (187 and 181 ms).
- The joins: from `git merge-tree` of this SHA with 302, A3 and A7, each singly. A7 will change again.
