Verdict: REVISE
d25dc13f380ac667e96736b8270d0ba95ba36ef1

Reread of the difference from 923827890. By reading alone; nothing was run. Both blocking points of the code review are cured. One way is left in which an error is swallowed; it is the same defect as blocking point 2 and a small cure. `I` is `packages/postgres-provider/src/module-runtime-interpreter.ts`.

## Blocking

**A required amount that the new record does not have still holds back everything, in silence.** `I:7489`, `I:7500-7508`, `I:7664-7667`.
- `fillingWhatMayChange` finds what cannot follow among the fields in `fill.filled`. A required amount without a new value (or whose mark-up table gives no answer) throws before it is put there. So the search tries every field but the guilty one, each try fails on it, and the last way out is `without()`: the link is changed, nothing follows and nothing is said.
- Scenario: a contract has the access note and the required day price (85.00) from its site, the note's rule first. The site is changed to one with another note and no day price. The save succeeds. The note is still the old one and says "Access note of Site"; the 85.00 says "Day price of Site"; every other amount from the site stays old too.
- With the price's rule first, nothing was filled yet, so the whole change is refused with "Type the value yourself", which a change of a link cannot do. Which of the two happens depends on the order of the rules.
- The ruling: the link is changed, every other field follows, and what could not follow is named. The packet does so for a required link (`I:7664`), not for an amount.
- Reach: as before, Customize writes the change of a link only for the lines of a cost plan. LINK-SET-LATER-S3 opens it for all.
- Cure: where the value follows a changed link (not where a person emptied it, and not on a new record), call `filledIn(fill, fieldId)` before each of these three throws. The search then finds it, it stays and says so. Red test: the scenario above, in both orders.

## Checked and right
- **Point 1, the line fill.** Dates with a time and addresses are expanded before the insert; raised lines go the same way. Test and control are there.
- **Point 2, the address.** The whole address is written; a site without one empties every column of the old one, and the test reads the row itself.
- **One that cannot follow.** Refused by a check of the record, it alone stays and says so; the link and the others follow; later it follows again. If the change of the link itself is refused, that is the answer. What was read under a lock given back is read again.
- **Rights, at every door.** Form, button, line fill, raised lines, import, assistant and a changed link all read places through the same check of the writer's right. A suggested person is named through that person's own read, and not suggested where the name is withheld. The new words name the place, never a value or a record. The words of an amount stay hidden with its source. A role kept to its own records and such a rule refuse each other. I found no door that tells the value.
- **Build-ins.** The emptied text after an approved change, the required link, the ways out for a field, the approver's sentence, the suggested person outside the list, the malformed ID, and what decides asked first: all done as ruled.
- **Release check.** Its trial records now fill a required link that may start by itself; right, for nothing else would.

## Tests owed
1. The red test of the blocking point, in both orders of the rules.
2. An import with blank cells: named in the ruling, not found in the difference.
3. A plain form that suggests a person outside its listed choices, and one whose name this person may not see: the code is there, no test reaches it.

## Filed (no round)
- The record is behind the code: the limit about the plain form, ten controls (now thirteen), shard 620, the counts of the gates.
- Changing one link tries the save once more for each field that was filled, when one of them is refused. Fine for a handful; look again if a record has dozens.
- Where the record takes no write at all, a value stays with its old words: known, and as for amounts.
