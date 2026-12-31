Verdict: ACCEPT
6ac682daecad41637ee9c58a0d8a6b5bff46564c

The eighth read of the join BATCH-303, with git only; nothing was run. Read: the difference 7b3e374e3e..6ac682daec.

## Musts

None in the program. **But the full run will be red until should 1 is cured. It is one word in a test helper: do it before the pull request.**

## Shoulds

1. **`test/helpers/part-pairs-parts.ts`, the part `place.plan`, still says `order: field(...)`.** 4f8ef6a72d renamed the word to `turn`, and `PlacePlanPatch` is a strict object, so the part is "NOT PARSED". 70 lines of `part-pairs.json` name `place.plan`, sets that `part-pairs-1` to `-10` try among them. Cure: `turn: field(...)`. It is the only place left that I found. A difference of this one word needs no read of its own.
2. **`staff file-room` tells the installer a wrong number while `moreFiles` is shut.** `apps/api/src/staff-file-room.ts` asks `file_room_usual()` itself (twice: `most` and `promised`), so it says 2 GiB, or 100 GiB, where the database stops at 100 MiB. Its warning from 80 % on then never comes, and files are refused without one. Cure: the same choice as in `file_rooms` (0484), best in one function that both ask. `docs/operations/staff-signin.md`, "Room for files", needs the sentence that all this waits for `staff open-kinds moreFiles`.
3. **The record says less than is shut, and once more than is shut.** (a) `findAnything` closes every list that answers typed words, so "Follow a number" of the stock too, not only "Find anything". That is right, for both would have been new; say it to the owner. (b) "Shut means what holds today" is not so for what waits for its check: 400 MiB a company instead of 40, 120 instead of 20 for customers' links, and 20 MB instead of 10 for a file on a form that is not saved yet. No kind, no larger stored file and no more kept room comes from it. Say it, or tie it to the word too.

## 1a. The assistant's search: no way past it found

- The real sign-in has one door to the assistant, `staffChat`, and it hands over `OPEN_PARTS`. The other two that make a session are the runs in the background, which only the demo's composition starts, and the command line.
- Asked by its ID, by its short name or from an earlier list, the question goes through `invokeSource` with `typed: false` and is refused in words before anything is read. It is gone from the map and from the search; its contract reads "not-found".
- No report can stand over such a list (`reports` in `engine-sources.ts`), so the branch for a report is no way round.

## 1b. More kinds, larger files, more room: no way past it found

- Bytes of a record's file come into two tables alone. Each statement that puts bytes there is an INSERT, and both tables have the trigger before it. The two that meet a row already there write the same bytes again, for the digest is the key. Every UPDATE of the waiting table takes bytes away. So people, forms, customers' links and made papers all pass the trigger; files a button takes along bring no new bytes and ask the room.
- The condition of the trigger is what the CHECKs of 0044 said: three kinds, 20,971,520 bytes. `content_type` may not be null, so nothing slips by as unknown.
- The room: every function that held the old number asks `file_room_left`, which goes through `file_rooms`: 100 MiB while shut. The installer's `--gib` for one company still gives more while shut; it needs a ruling, so it is a yes of its own.
- The word itself: open only by `staff open-kinds`, with a ruling. No row of a sign-in means the demo. The functions are the owner's; the pages may run `document_more_files_open` alone, which answers yes or no for the caller's own company. If it has no answer, the door stays shut.
- The door asks the database for every file; only the words of a page may be half a minute old. A category that names newer kinds alone says on the page that it takes nothing yet.

## 2 to 4

- **The closed lists:** other currencies were shut in the real sign-in before and are now named as waiting; the tree and the words of files have their answer for a merge; `place-plan-engines.ts` only moved in its list; `planHolds` is on the list of what is closed. `jit = off` stands in the picture of the database.
- **`turn`:** the schema, the apply, the form, the offer, the rule and the example agree; what is stored in a design (`orderFieldId`) did not change, and no company has a stored change with the old word, for the kind never landed.
- **Main with 301 and NEW-YEAR-1:** both merges, made again by git, are what git makes, with nothing by hand. The new-year part here is one record and two tests, which ask no less.
- **The picture of the database** changed by exactly the four functions, two triggers, one right, and the three functions said anew.
- **Controls:** the two new ones name the line that shuts, and their tests ask for the words and, for files, for the wall behind the door.
- **RULE ZERO:** no page, type or trade is named.

## For the owner

Nothing new opens with this difference; two things that would have opened now wait. Both questions stand in the record.

## What I could not check

That tests and controls ran. Batch 298 as it lands is not in this commit.
