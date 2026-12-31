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

## Proof (all run on 2026-12-31, on this branch, in the sandbox)
- **300 designs made by chance**, 5 to 12 steps each (`live-chance-1..6`): after each step the design is what a second, simple way says, and our next version is the live design to the byte. All pass. **20 of them on PostgreSQL with records**: all pass; two were red first for a fault of the test. They ran before two small last edits of the service (words when it takes too long, the company rule); two were run again after them.
- **The table:** 130 kinds, each form judged. Of 84 whose worked case holds nothing 78 end through the compiler, 4 wait for slice 5 (rights), 2 have nothing to end. 45 hold money, stock or a signature and are refused; one ends by its own `ends`. It is run in the form it now has.
- **PostgreSQL:** the six `live-change*` files (records before and after, a must, posting, an upgrade, what is kept) and 17 neighbours: upgrades and their answers, numbering, musts, closed parts, the company rule, kinds open to staff. All pass.
- **Unit:** 69 files that name what was touched, `customization-upgrade`, `stored-start-kinds`, `reworded-kinds`, and `live-change` (27 tests). Red at first and cured: the lists that did not know the new kind.
- **Controls** (`CHANGE-1.expected-red.json`), all six seen red and restored: money ends unsaid, another rule ends, a role gets wider, an approval goes, a difference put on another design, a difference that was sent along.
- **Gates:** both type checks, eslint, prettier, boundaries, document names, `regen-shared --check`, the shard check (one new shard, 963: those with room were full), `check-expected-red.sh`.
- **Architecture:** all 64 files ran. Three reds were mine and are cured. Thirteen tests are red for the sandbox: nine want Docker (`dependency-boundaries` 7, `tenant-completeness` 1, `repository-hygiene` 1), two a user who is not root (`test-lock-observability`), two a full clone (`ci-checkout`).
- **How long it takes:** ending the first of 20 changes 3.2 s, about 0.16 s for each change behind it, on a busy machine.

## Not checked
- The whole unit and PostgreSQL suites, the browser suites, `check-records.sh` and `check:language-coverage` as a whole (this clone is shallow; preflight's part of the latter passes). No live model wrote such a change.
- `part-pairs` has one red that the base has too, line for line: `record.tree` was never tried with the other parts. It is not of this packet.
- What is under way when its action ends was read, not run: CHANGE-ACT.

## Decisions
- A live change inside a set is refused until slice 4, and the assistant is no longer told that it could.
- The assistant and staff take no company rule off by an ending: refused as its own way is.
- The table runs inside `reworded-kinds-1..4`: it needs their worked cases, which stand on the frozen design, and that list may only lose lines.

## Test it yourself
1. `node --import tsx --test test/unit/live-change.test.ts`: 27 pass, each named in plain words.
2. `node --import tsx --test test/unit/live-chance-1.test.ts`: fifty designs by chance, under two minutes.
