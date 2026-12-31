# CHANGE-1 slice 1: whatever a company added can end from today, or stand in another form

1. A company can now take back what it added to its live design, or give it another form, whatever kind it is, as long as it holds no money, stock or signature. It is one general way, so what we add next month is in it.
2. **Example.** A bakery added the rule "a note has at most 3 letters", and two boxes after it. It ends the rule from today: the two boxes stay, and what was saved stays. If it ends that ending, the rule is back.
3. What stands is worked out from the last change back. Something that ended does not come back through another change, and our next version makes the same design, to the byte.
4. A box that every record must have asks first what holds for the records that are there. A stage keeps its way on, a number that was given stays on its record, and a box that ended keeps its values.
5. What holds money, stock or a signature is refused in plain words until slices 7 to 9 say what stays of it (a posting rule already ends). So is everything by which somebody would get a right back, or an approval would go: that is slice 5.
6. **Nobody can press it yet:** it is closed in the real sign-in and has no screen (slice 4). There is no question for you.

Status: BUILT
CI tier: pull request
Lane 2026-12-31, `packet/CHANGE-1` from 0f28da305. Critical: it decides what is live, and rights. No migration, no new right, no new page.
Which blocks make this, and can a company build it itself? None: this is Customize itself. It names no kind, record type, field or trade; the tests use made-up types.

## What people who work today notice
- Nothing of the new kind. Four faults that the 300 designs found are mended for everybody: a box that was put away stood on the form again when lines were added later; a new record type landed in the menu group that was put away with the last one, and was not seen; a number series could start at a number that stands in a box that was put away; on a newer version of ours a column could get the ID of its neighbour, where a changed answer stood in it.

## How it works
- `what-stands.ts` (`whatStands`, `standingMembers`): what stands of each part, with the answers to versions of ours. The list of changes, a new ending, the upgrade and its questions ask it.
- `live-change.ts` (`workOutLiveChange`): the changes that stand are played with the ending and without it, by the replay of the upgrade, in the isolated worker, from the first change an ending is about. The difference is stored (`live-edits.ts`), with digests of what stood there; packed where it is long.
- `upgrade-replay.ts`: leaves out what ended, puts away what it held at its own place, makes a form that names what came later where it was said, and passes over a later change that only says what stands already.
- `live-rights.ts` (`opensRights`): the two designs compared; asked in `candidate.ts` at the draft and at every remake.
- `taken-off.ts`: `ends` is read off the live design and stored in the change; `signed` marks a place to sign.
- `customization-service.ts` (`#liveChange`): the change is looked up in the live chain of the company that asks. Another form passes all that a new change passes, and is recorded as one.

## For the lanes beside this one
- **CHANGE-MUST:** the mark for old records is `askedOfOld` on the field, written for "when next edited" alone. `carryMarks` (`put-away.ts`) carries it wherever a design is made again, and `workOutLiveChange` writes it: your mark for both answers goes into these two. A link that becomes a must is refused in `newMusts` (`live-change.ts`): take the refusal out when your planner rule is there. A must that comes back brings the answer that was given for it (`oldAnswer`), else the person is asked.
- **CHANGE-ACT:** nothing of `lifecycle.ts` or `under_way_kept` was touched. A form of an action with your new word is a form like any other.
- **Slice 5:** the list of checks is in section 0 of the design. The worker does not work the difference out again yet; a stored one is trusted, and only the server writes it.

## Proof
GATES
