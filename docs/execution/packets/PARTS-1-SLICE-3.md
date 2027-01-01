Noor puts "Units" away with one yes. The page says first what goes, how many candles hold something there, and that it stays.
Every candle is kept in pieces, so each new candle will get "piece" by itself. If one is kept in kg, even one in the archive, nothing goes, and the page names that candle.
If somebody saves a candle in kg between the reading and the yes, the change does not go live, and nothing is changed.
In May she adds "Units" again with one yes: every unit stands where it stood, also on a form she arranged meanwhile.
**Nobody who works today notices anything:** no part of ours has boxes yet, and a part with boxes stays closed in the real sign-in until its own review.
**You have to decide nothing here.**

# PARTS-1, slice 3: put away, and add again

Status: STOPPED (handed over on 1 January 2027; the code is in, the gates are not finished)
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
Three are written in `test/evidence/PARTS-1-SLICE-3.expected-red.json`: `parts1-switch-counts-again`, `parts1-archived-records-count`, `parts1-count-for-two-logins`. Their texts are found in the code (`check-expected-red.sh`). **No run that turned them red is known: NOT RUN by the session that stopped.**

## Gates
- **RUN at 1616cf1d12, before the merge:** `test/unit/part-put-away.test.ts` 12 green; `test/postgres/part-put-away.test.ts` 9 green (8 steps and the whole, 5.5 minutes).
- **RUN at f031e590f8, with BATCH-307 b8caa12979 merged in** (the migration is 0512 there): both type checks, the build, eslint and prettier on the changed files, `regen-shared --check`, `check-expected-red.sh`: green.
- **Architecture at f031e590f8** (without `preflight`, `test-lock-observability`, `tenant-completeness`): 519 green, 7 red. `ci-checkout` 2 and `repository-hygiene` 1 (the wait for a lock) were red for slice 1 here too. **Open, read from their output, none cured:** `expected-red-live-target`: `parts1-count-for-two-logins` has to be reviewed by hand and pinned. `record-names`: `part-away-count.ts` reads the name of a record by itself, beside the shared place; use `names.told`, or admit it with a reason. `test-reachability`: this slice's shard 978 leaves a gap after 909; and `postgres-638`, which holds no file of this slice, is over its time (535 s of 480).
- Red and open: `new-document-names.ts` names `step-back-text.ts` and `menu-suggestion.ts`, which this slice does not change. `check-records.sh` ended for want of an older commit in this copy.
- **NOT RUN after the merge:** every unit and PostgreSQL test. NOT RUN at all: the check of the schema snapshot (it was started without the stand-in for Docker), the files of others that name what changed here.

## What meets (tried in a throw-away tree on f031e590f8)
- `packet/PARTS-1-WALL` c95e6d99db: one conflict, `test/unit/parts-away-places.test.ts`.
- `packet/CHANGE-1` 23f2d0a75b: twelve conflicts; none in `customization-service.ts`. In the program: `apply/shared.ts`, `change-kinds/index.ts`, `patch.ts`, `targets.ts` of `packages/customization`.
- `packet/CHANGE-JOIN-1` deaaf63882: six; in the program `customization-service.ts` and `release-activation-service.ts`.
- Only the conflicts were listed; no merged tree was built or tested.

## Limits
- Until slice 2 (the wall) is joined, a new record gets no filler, and a must that is away stops it. The tests use values that stand there already.
- A saved list that is saved again while a part is away loses that part's column; only forms keep hidden places.
- Two parts that share a check come back only in one change; a form of Customize makes one at a time, the assistant a set.
- A part with boxes is closed in the real sign-in by the program's list; the database closes the whole kind. A row of its own in the database comes with the first part that is reviewed.
- NOT RUN: the real sign-in, a browser, a second company, a real model, an upgrade (slice 4).
- By mistake I ran `npx tsc` once without the project's packages: npm fetched an unrelated, deprecated package of that name, which printed a notice. I deleted it; nothing of it is in the repository.

## Test it yourself
`node --import tsx --test test/unit/part-put-away.test.ts` (half a minute), then with PostgreSQL `test/postgres/part-put-away.test.ts` (five minutes).
