Noor puts "Units" away with one yes. The page says first what goes, how many candles hold something there, and that it stays.
Every candle is kept in pieces, so each new candle will get "piece" by itself. If one is kept in kg, even one in the archive, nothing goes, and the page names that candle.
If somebody saves a candle in kg between the reading and the yes, the change does not go live, and nothing is changed.
In May she adds "Units" again with one yes: every unit stands where it stood, also on a form she arranged meanwhile.
**Nobody who works today notices anything:** no part of ours has boxes yet, and a part with boxes stays closed in the real sign-in until its own review.
**You have to decide nothing here.**

# PARTS-1, slice 3: put away, and add again

Status: STOPPED (the owner's stop of 1 January 2027; the code is in, the last gates are not finished)
CI tier: pull request
Branch `packet/PARTS-1-AWAY` from 356b7c9a7f. Design: `PARTS-1-design.md`, sections 2 to 5. RUN = I ran it; NOT RUN is said.
**RULE ZERO.** Which blocks make this? None is added: the change kind `declareEnginePart` does both ways. Nothing names a part, a box, a type or a trade. The proof stands on a made-up "Kite stand", with parts that only the tests register.

## What it is
| File | What it does |
|---|---|
| `engine-part-plan.ts` | a part's boxes and answers go with the last of its buttons and come back with the first; every place that still needs one is named and nothing goes; a check over boxes of two parts; a new box of a part that is away is asked about |
| `part-away-words.ts` | what whoever says yes reads, told from the two designs |
| `part-away-count.ts` | the one value all records hold becomes the filler, else the first records are named; counted again in every switch, after it holds the live pointer |
| `0512_part_boxes_held.sql` | the one function below |
| `layout-revision.ts` | a form arranged meanwhile keeps the hidden places |
| `engine-parts.ts`, `parts-away-schema.ts` | `readByEngine` of a box; stored as `oneValue` |

**New function: one.** `north_star_internal.part_boxes_held(release, questions)`: how many records hold something else (or this, or anything at all) in a box, and the first three record IDs; never a value. It may be called by `north_star_runtime` and `north_star_activation_verifier`, the two logins of 0302, and nobody else. New rights, logins, tables, change kinds: none.

## Where it differs from the design, and why
- **Records of our own checks are left out.** RUN: each go-live leaves about twenty archived test records with made-up values in every table. Counted, no box could ever go. Left out is only an archived record whose every change is by an identity that gave evidence for a release and is no person who signs in. One that anybody touched counts.
- **The function also says how many**, not only yes or no: the page needs the number, and only it can leave those test records out.
- **The switch names no record** and no value: who reads that refusal may not be one who may read the record. The page in Customize names them, and a signed-in person only if they may read every record of that type.
- **Nothing found in any record** (and there are records): then "nothing" is the one value, and no filler is written. If the box is a must, the part stays.
- **What counts or shows a saved list that goes** is named, and nothing goes until it is taken off there.

## Two gaps of slice 1, cured here
- The three musts of its read (10fd4f726e, accepted). An ID inside a longer one is now found however IDs look.
- RUN on PostgreSQL: with an arranged form and one answer away, the release could not be read back. An arrangement now says of its page what that is now, both ways.

## Controls
Five, in `test/evidence/PARTS-1-SLICE-3.expected-red.json`; their texts are found in the code.
- **RUN red and restored:** `parts1-switch-counts-again`, `parts1-archived-records-count`, `parts1-records-named-to-who-reads-all`. The lines they change did not change since.
- **Not finished:** `parts1-count-for-two-logins` went red at the right step, with another text than it declared; the text is put right and it was not run again to its end. `parts1-closed-in-the-database` is new and was never run to its end.

## Found in these gates, and cured
- A signed-in owner could not add "Books" any more (`staff-engine-part`, `staff-engine-part-kept`; green on 307 alone). The live design was read inside an open transaction, and a signed-in person has one at a time. Both green after the cure.
- The database did not close putting boxes away. 0512 puts two lines into `staff_member_closed_part` (`away`, `back`); `STAFF_PARTS_CLOSED` holds the same. No right is new.
- Whoever says yes read "Removes field" of a box that only goes with a part, and "New field" when it came back.
- Who may read only some records is told of none by name (`readsEvery`): it had no test.

## Gates
Base: slice 1 as batch 308 takes it (f65a484314 on `packet/PARTS-1-PART-1`), with BATCH-307 at 955b5576ec. The last code is the commit before this record.
- **RUN on the last code:** `staff-review-kinds` 17, eslint and prettier on what the last commit touched, `check-expected-red.sh`, `staff-closed-go-live-notice`. With the same code before its commit: `staff-engine-part`, `staff-engine-part-kept`, `expected-red-live-target`, `record-names`.
- **RUN one commit earlier, not on the last code:** `test/postgres/part-put-away.test.ts` whole (9 steps; the tenth, of the database, is new and NOT RUN), `test/unit/part-put-away.test.ts` 13.
- **RUN while the code still changed:** 72 unit files that name what changes here: 69 green. `customization` was red for an older commit missing in this copy, and is 80 green with it. `staff-review-kinds` is cured. `customization-upgrade` has one red, 146 ("the isolated compile exited before answering"): **not looked into.** PostgreSQL, green: `record-tree`, `customization-world`, `books-parts-older`, `parts-away`, `parts-away-step`, `closed-parts-in-sets`, `put-back-rollback-used`, `derived-chains-customize`.
- `release-activation`: 13 green, one step red for want of a real `docker pause`. `upgrade-not-locked-out`: red because 0512 was edited while it ran; **not run again to its end.**
- **NOT RUN on the last code:** both type checks, the build, `regen-shared --check` after the last commit, the schema check (the snapshot was written anew from the last 0512), `test/architecture` as a whole, `staff-trip-buttons`, `staff-menu`, `staff-upgrade-settles`. `check-records.sh` ended for want of an older commit.
- **Not read by anybody** but the lane.

## What meets (by git alone; no merged tree was built or tested)
- `packet/PARTS-1-WALL` dcb2ddcc8a: three lists of tests and `parts-away-step.test.ts`.
- `packet/CHANGE-JOIN-1` 16fb06df14: in the program `customization-service.ts` and `release-activation-service.ts`, each time two lines side by side; both stay. Its `assertMustsFilled` compares whole designs, so a must that is back with a part does not stop it (READ).
- `packet/CHANGE-1` 23f2d0a75b: in the program `apply/shared.ts`, `change-kinds/index.ts`, `patch.ts`, `targets.ts` of `packages/customization`.

## Limits
- Until slice 2 (the wall) is joined, a new record gets no filler, and a must that is away stops it. The tests use values that stand there already.
- A saved list that is saved again while a part is away loses that part's column; only forms keep hidden places.
- Two parts that share a check come back only in one change; a form of Customize makes one at a time, the assistant a set.
- A part with boxes is closed in the real sign-in by the program and by the database, until the first one is reviewed.
- Who puts a box away is told the one value that all records hold, also if they may not read those records: it becomes part of the design. For the reader of this slice to judge.
- NOT RUN: the real sign-in, a browser, a second company, a real model, an upgrade (slice 4).
- By mistake I ran `npx tsc` once without the project's packages: npm fetched an unrelated, deprecated package of that name, which printed a notice. I deleted it; nothing of it is in the repository.

## Test it yourself
`node --import tsx --test test/unit/part-put-away.test.ts` (half a minute), then with PostgreSQL `test/postgres/part-put-away.test.ts` (five minutes).
