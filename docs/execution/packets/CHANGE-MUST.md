# CHANGE-MUST: a live box or link becomes a must, and every reader knows it

**For the owner.** 1. A company can say today: from now on this box, or this link, must be filled in. Records that are there already may still have nothing in it.
2. **Example.** A bicycle shop has 37 repairs without a frame number. It makes “Frame number” a must, “only new records”. A new repair without it is refused, by its name. The 37 stay as they are and can be worked on.
3. With “when next edited” each of the 37 is asked for it as soon as somebody edits it; closing or archiving one does not wait for it.
4. No figure counts one of the 37 as nothing in silence: whatever needs a value in every record goes on seeing a box that may be empty, and refuses it in words.
5. The box becomes a full must only when no record lacks it any more; that is counted when the change goes live, while everybody else waits, and refused with the number if one does.
6. Closed in the real sign-in, no new right. No question is yours.

Status: BUILDING
CI tier: pull request
Branch `packet/CHANGE-MUST` from 0f28da3051. RUN = tried here, READ = read in the code. RULE ZERO: no new block and no new kind; the box and the link of every record type take one more word. The tests stand on types the code never names.

## What was built
- **The mark** is `olderMayLack: 'newOnly' | 'whenEdited'` on a field or a link that MAY be empty (`presence: 'optional'`, `required: false`), not beside `required` as the trial had it. “Required” is read in some 600 lines. With the mark beside `required` each that trusts “every record has it” is silently wrong until it is changed, next month's too; beside `optional` each is right without a change. Only who ASKS a new record has to know the mark, and one that is forgotten is refused at the save: loud, never silent.
- **It is said** by `olderRecords` beside `required: true`, on the box or the link itself, wherever one is made (`addRecordType`, `addLineTable`, `addField`, `addLink`). So a new must can also be added to a type in use, which was refused until now. The approver reads what it means for new and for older records.
- **One question**, `mustBeGiven` (`older-may-lack.ts`): is a new record asked for it. Some 90 places ask it now: contracts of a create, forms, files, buttons, bills, outside forms, and engines that need a box to stay empty.
- **A new record** is asked at the one insert, by the design and not by the column (`insertRecord`, `asksNew` of the storage target). An engine with an insert of its own names its rows to `recordCreations`, and there they are looked at (`musts-asked.ts`).
- **An older one:** `whenEdited` is asked in an edit by a person, a step, an app; never in an action, an archive, or what the program works out again. What is there is never emptied, box or link.
- **It goes** when the same box is said to be a must without the word (`musts-swap.ts`, 0490): in the switch, after the live pointer is locked, the table is locked and what lacks a value is counted, archived ones and every company's too. Not counted: the records with which a go-live tries a design and which it leaves archived; found by RUN. They are known by proof: everything ever written of them was written under a release that had not been live.
- **Links:** the column keeps allowing empty; `sameButForAsking` is the one rule by which the planner and the storage take two claims that differ in asking alone.

## The readers
`test/architecture/must-readers.test.ts` finds every line that reads it, in the program and the database, and is red for a new one that does not say what it takes it for (`test/fixtures/must-readers.json`). 162 trust “every record has it”: right with the mark. Shown in words by a test: a total over days, a budget, an outside form.

## What CHANGE-BUILD-1 has to call
- `markOlder(design, live, answer)` in `withLiveEdits`, on the design with the other form, instead of writing `askedOfOld` (gone from the language). It marks what is a must there and was none in `live`, and gives the IDs. No answer and something to mark: ask, as today.
- **A must that comes back by an ending:** the same call on what the ending gives, before `putAway`. One that was marked when it ended comes back with its mark by itself; `putAway` leaves it, for it is no `required`. A plain one needs the answer; “every record has it” (no call) is counted in the switch.
- `putAway` needs no `mustAsked` any more.
- `asked` there has to look at `mustBeGiven`, and at links (`relations`) as well as at fields.
- A code of its own for the refusal of the switch, in the list of `customization-service`: until then `MustsLackingRefusal` goes by the code of the record tree, with its own words.
- Until then two tests of the trial are red, `live-change.test.ts`, “becomes a must”: they ask for a plain must while a record lacks it, which is what the switch refuses.
