Verdict: REVISE
0456425dd80bfbabaf0c78fdc40ad7571904d2f1

Read with git only: the difference from eb97c080cb, and what it touches. Nothing was run. File and line numbers are of this SHA; `step-needs.ts` is `packages/postgres-provider/src/step-needs.ts`.

The build is sound: one function per kind, rule zero kept, locks kept, closed in the real sign-in. Three gaps remain. The first two tell a person something they may not read; the third makes page and press differ. All three are small to cure.

## Musts

**1. Somebody who sees only their own records is told about another person's record, through a link to the same type.**
- Customize lets a type link to itself (only a *required* self-link is refused, `apply/link.ts`). "This Zibbet replaces that Zibbet" is such a link.
- `restsOfThing` (`step-needs.ts:265-275`) counts every read of the record's own type as "own", except for `noOther` and `creditLimit`. `linkedIn`, `linkedHereIn`, `linkedActive`, `linksAgree` and a `notBooked` holder read ANOTHER record of that type. For "own" the page asks only whether the right is there, not whether the person sees all records. So Ben, who sees his own Zibbets, reads "Done" or "Still needed" about Anna's.
- `restsOfWhen` (`step-needs.ts:329-332`) does it without any exception. A thing that stands there or not tells a value or the stage of Anna's record.
- Guard rules are safe: what they read over a link is always `whole`.
- Cure: "own" is only what is read of this very record and of its own lines. Every read reached over a link, or of other records, goes to `whole`, whatever its type, in both functions. In `restsOfWhen` that means: the `gets` of the record and its lines are own, the reads named in `known` are whole.
- Test: a same-type link, a role that sees only its own, both as the condition and as "asked only when". One control for each function.

**2. The right to read lines is not asked where a condition rests on lines.** Lines have a read right of their own (`..._lines_read`). A role may read the header without them, and the page then tells it about the lines:
- `linkedActive` with a `line`: whether the linked record has a line with certain answers. Its `reads` (`record-fact.ts`) name the header's read alone.
- `linkedHereIn` with `throughLines`: whether a line of another record names this one. The same.
- `partsBilled`: rests on an agreed-price line (`agreedPriceOf`, `billed-stands.ts:1117`). Neither the read of that line type, nor its amount, nor the mark field stands in `reads` or `names`.
- Cure: add the read of each such line type (`known = false` where it has none), and the amount and mark field to `names`, so that a hidden field counts too.
- Test: a role with the header and without the lines, for each of the three.

**3. Page and press differ where the press itself brings the value.** The design names this as red: "reader and step differ on one kind".
- *An action that needs an approval.* What it asks for stands in `effect.approval.argumentFieldIds`, never in `effect.argumentFieldIds` (`projections.ts`, about 2483: one or the other). `step-needs.ts:400` and `:521` read only the second. The page says "Still needed" for what is typed in with the action. For an "asked only when" over such a field it says nothing is missing, and the press then refuses.
- *An action whose own step sets a field of the record* (`setField` without a link). `changedByPress` puts the record TYPE of the step into the set (`:401`), but a condition on an own field names the field, not the type. So it is judged by the old value: the page can leave the thing out, and the press asks it. The same for a step that adds a line, where the condition goes by the lines. The record's limit ("sometimes more often than needed") says the opposite.
- Cure: `effect.approval?.argumentFieldIds ?? effect.argumentFieldIds` in both places, as the gateway has it. In `changedByPress` also `setField.fieldId`, and the line type of `addLine`.
- Test: one action with an approval and a typed value, one with an own step that sets the field, each compared with the press.

## Shoulds

1. **The new lock branch has no control.** Signing is one of the five areas. Turning `<> 'on'` into `= 'on'` in 0421 should make "void race" in `signed-move.test.ts:178-190` red. The test is there; add the mutation.
2. **The random comparison cannot see musts 1 to 3.** Its Ben lacks whole types only: no own-records role, no role without lines, no same-type link, no approval. `needs-beside.ts` compares nothing when any thing is "looked" or "unread", which is right, so these cases need tests of their own.
3. **A total in an "asked only when"** does not ask the read of the lines it adds up. Say in the record why that is no more than the page shows already, or ask it.
4. **A type shared by all companies:** `signature_places_kept_back(company ?? 'shared')` looks as if it fails on the cast to a uuid, and the part then says "could not be read". It tells nobody too much. Check it with one test.
5. **The design `OUTSIDE-1-SITE.md` is not on this branch.** The record should say where it stands.

## What was asked

1. **What a reader without rights learns.** Apart from musts 1 and 2, nothing found. The credit limit asks for the right to the amounts and for hidden customers. Bills ask what the bill page asks. Clocks ask the clocks of the lines. Signatures and files ask the documents right. A record linked from another company is told to nobody. A hidden name, a hidden stage and the number of hidden things are not told. "Somebody of the company looks at this" instead of a figure can hint that there is something to look at; very small.
2. **`transition_guard_signature`: no action can take the branch without the lock.**
   - Compared line by line with 0349, the last earlier text. Only the first select differs: it finds the signature by its full key, then locks that row, unless the transaction is read only. The check "signed and not voided" still comes after the lock.
   - It depends on `transaction_read_only` alone. An action writes, so it cannot be read only, and a read-only transaction cannot become a writing one after its first query. Nobody outside the program sets it.
   - The key of a signature row cannot change (trigger, no delete, unique), so the row found is the row locked. Owner and grants stay.
3. **The five places that do not lock when only looking: every action still locks.** `looks` is set in `conditionStands` alone, and the mark `onlyLookedAt` in `whatIsNeeded` alone, which is read only. The preview before a move keeps its locks as before.
4. **Older proofs: none is weaker.** FACTS-1 and JOB-RIGHT-1 break the same lock, now written `holdsStill(asked)`. PAPERS-LINKED-1 and five of SIGNED-MOVE-1 point to 0421, where the live text now stands. `EXPECTED_RED_RUN` only switches off the added comparison of page and press during a control run, so that a control turns red for its own reason; the ordinary runs keep it.
5. **Closed in the real sign-in: true.** Placing any part on a page (`arrangeParts`, `placePart`, `removePart`) is closed in `STAFF_PARTS_CLOSED` and in the last text of the database function (0420). The new source can be used in no list, report or figure, so there is no way round. When parts are opened one day, this one opens with them: name it in that list then.
6. **Rule zero: kept.** No type, stage or page is named. The part comes from the shared catalogue, on any type; the action is chosen in Customize. The tests stand on made-up types.

**The red `g16-linked-reads-s2`: a line on the list is enough.** `asked-of-last.ts` reads only which record was changed and in what order, by type and outcome. It reads no value and does not touch the change document. Add it to the list with that reason, and one assertion that the file does not name `changes`, as `count-lines-out` has it.

## The owner's list

- New tables, logins, roles, rights, functions: none. The migration shows it, and the record says so rightly.
- One function that is there, `transition_guard_signature`, is written again: a page that only looks no longer holds the signature for itself. Every action still does.
- Nothing opens.

## What I could not check

- That the tests pass, that the older controls turn red again for the reason they name, and the eight engine files compared with the press.
- The page times in the record (89 and 124 ms) and the browser test.
- The three musts are found by reading; a test for each should first be seen red on this SHA.

## For the joiner

- 0421 is provisional, and A4 and A6 have a 0421 too. Whoever writes `transition_guard_signature` again starts from this text, and the controls named above must point to the last file that states it.
