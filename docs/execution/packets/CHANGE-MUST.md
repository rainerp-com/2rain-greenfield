# CHANGE-MUST: a live box or link becomes a must, and every reader knows it

**For the owner.** 1. A company can say today: from now on this box, or this link, must be filled in. Records that are there already may still have nothing in it.
2. **Example.** A bicycle shop has 37 repairs without a frame number. It makes “Frame number” a must, “only new records”. A new repair without it is refused, by its name. The 37 stay as they are and can be worked on.
3. With “when next edited” each of the 37 is asked for it as soon as somebody edits it; closing or archiving one does not wait for it.
4. No figure counts one of the 37 as nothing in silence: whatever needs a value in every record goes on seeing a box that may be empty, and refuses it in words.
5. The box becomes a full must only when no record lacks it any more; that is counted when the change goes live, while everybody else waits, and refused with the number if one does.
6. Closed in the real sign-in, no new right. No question is yours.

Status: CODE FINAL (gates green in lane but for the reds named below; its read follows)
CI tier: pull request
Branch `packet/CHANGE-MUST` from 0f28da3051. RUN = tried here, READ = read in the code. RULE ZERO: no new block and no new kind; the box and the link of every record type take one more word. The tests stand on types the code never names.

## What was built
- **The mark** is `olderMayLack: 'newOnly' | 'whenEdited'` on a field or a link that MAY be empty (`presence: 'optional'`, `required: false`), not beside `required` as the trial had it. “Required” is read in some 600 lines. With the mark beside `required` each that trusts “every record has it” is silently wrong until it is changed, next month's too; beside `optional` each is right without a change. Only who ASKS a new record has to know the mark, and one that is forgotten is refused at the save: loud, never silent.
- **It is said** by `olderRecords` beside `required: true`, on the box or the link itself, wherever one is made (`addRecordType`, `addLineTable`, `addField`, `addLink`). So a new must can also be added to a type in use, which was refused until now. The approver reads what it means for new and for older records.
- **One question**, `mustBeGiven` (`older-may-lack.ts`): is a new record asked for it. Some 110 places ask it now: contracts of a create, forms, files, buttons, bills, outside forms, and engines that need a box to stay empty.
- **A new record** is asked at the one insert, by the design and not by the column (`insertRecord`, `asksNew` of the storage target). An engine with an insert of its own names its rows to `recordCreations`, and there they are looked at (`musts-asked.ts`).
- **An older one:** `whenEdited` is asked in an edit by a person, a step, an app; never in an action, an archive, or what the program works out again. What is there is never emptied, box or link.
- **It goes** when the same box is said to be a must without the word (`musts-swap.ts`, 0513): in the switch, after the live pointer is locked, the table is locked and what lacks a value is counted, archived ones and every company's too. Not counted: the records with which a go-live tries a design and which it leaves archived; found by RUN. They are known by proof: everything ever written of them was written under a release that had not been live.
- **Links:** the column keeps allowing empty; `sameButForAsking` is the one rule by which the planner and the storage take two claims that differ in asking alone.

## The readers
`test/architecture/must-readers.test.ts` finds every line that reads it, in the program and the database, and is red for a new one that does not say what it takes it for (`test/fixtures/must-readers.json`). 158 trust “every record has it”: right with the mark. Shown in words by a test: a total over days, a budget, an outside form.

- **In the real sign-in** the kinds that make a box or a link are open, so this word of theirs is closed: alone and in a set, in the worker and in the database (0513, `STAFF_PARTS_CLOSED`).

## What CHANGE-BUILD-1 has to call
- `markOlder(design, live, answer)` in `withLiveEdits`, on the design with the other form, instead of writing `askedOfOld` (gone from the language). It marks what is a must there and was none in `live`, and gives the IDs. No answer and something to mark: ask, as today.
- **A must that comes back by an ending:** the same call on what the ending gives, before `putAway`. One that was marked when it ended comes back with its mark by itself; `putAway` leaves it, for it is no `required`. A plain one needs the answer; “every record has it” (no call) is counted in the switch.
- `putAway` needs no `mustAsked` any more.
- `asked` there has to look at `mustBeGiven`, and at links (`relations`) as well as at fields.
- A code of its own for the refusal of the switch, in the list of `customization-service`: until then `MustsLackingRefusal` goes by the code of the record tree, with its own words.
- Until then two tests of the trial are red, `live-change.test.ts`, “becomes a must”: they ask for a plain must while a record lacks it, which is what the switch refuses.

## Each way in, RUN on PostgreSQL
| Way | What happens without the box |
|---|---|
| Sent past the form; the form | refused by the box's ID; the form has it as a must and says it by name |
| A file | told before a row is read that a column is missing; a row without it is named, the others are good |
| A button that makes a record | refused, nothing is made |
| An app outside | 422 with the field, nothing is made |
| A workflow of the company's own, written before | rests: “examples no longer pass”; it made a proposal before the must and none after |
| An engine that writes its own slips | “Colour” must be filled in on a new record; no slip |
| Edit, action, archive of an older one; emptying; a link | as in the example above |
| A person outside | nothing writes such a record yet (READ): a design whose form does not ask the box is refused in words (unit) |
| The assistant (its channel) | refused, as the form |

## Gates (final tree)
Both type checks; eslint, prettier on all touched files; `regen-shared --check`; `check-expected-red.sh`; two controls of its own and three older ones it re-pointed or touched run red and restored. PostgreSQL: its four files and 23 neighbours green (links, budget, totals over days, holds, storage, files, copies, sign-in). All unit, compiler, integration and architecture files ran.
- **Speed**, 300 saves of a type without the mark, three times each in turn: median 20.63 ms before, 20.66 ms after (0.2 %; single runs scatter by 4 %). A test holds that a save sends as many statements with the mark as without; another that a type without it is stored to the byte as before.
- **Red before this lane too** (RUN on 0f28da3051), all for the trial's kind `declareLiveChange` or its shard: `general-blocks`, `block-pairs`, `ai-builder-parity`, `change-kind-ids`, `company-rule` (its pins are to be taken anew, my word is in them too), `customization-ai-draft-gates`, `customization-two-stage-draft`, `customization-upgrade`, `design-writes`, `link-start`, `part-pairs`, `reworded-kinds-4`, `staff-review-kinds`, `unit-parts`, `pack-postgres-shards`, `test-reachability`.
- **Red for this machine alone:** the matrix and lock tests (Docker, a user who is not root), `ci-checkout` (shallow clone), one part of `release-activation` (`docker pause`).

## Decisions, one line each
- `olderRecords` is not offered by the forms of Customize yet: the question belongs to CHANGE-BUILD-1's page. The assistant can fill it in.
- Migration 0513 and reader rung 424 are provisional.

## Known, not closed
- **A step back** to a design that says “every record has it”, over records that lack it since, is never refused (accepted rule), so a total there leaves them out unsaid. It is so today, without this lane. Cure: the page before the press says the number (`under-way.ts`); it needs its own look.
- Boxes for files, date-times and addresses do not take the word yet; the storage and the check know the last two.
- A box that became a full must over a column that allows empty is refused by a posting that wants the column itself to refuse it: at the draft (READ).
- `record-follower.ts` asks `f.required` of a field, which has none: that question never says yes. Older; found by the script.
