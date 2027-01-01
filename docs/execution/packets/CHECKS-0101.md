# CHECKS-0101: checks that were red for the wrong reason, and slow patterns

Status: BUILT
CI tier: pull request
Branch `packet/CHECKS-0101` on `packet/BATCH-311` (e387eb2664). No migration, permission, grant or dependency. **RULE ZERO:** no page, block, engine or type is added.

## Three controls that were red on main (run 53108964097)
No protection was missing. Each control had fallen behind newer code.
- `described-apply-dispatch`: every change kind has a row in the test, and the control breaks nearly all of them, so each new kind made it red. It now reads the six rows it names; the test still asks every kind.
- `purchase-author-reviews-own-design`: it changed the text of 0503. 0511 changes that text again and stops when it is not there, so the migration failed first. It now changes what 0511 writes, which is what stands. It counts only a refusal that did not come.
- `answers-worker-as-itself`: a scene put in later died first, on a count. The test now asks there who made the version, and the control names that sentence.

## Slow patterns
- Five places in the program read a name, a list of moves or a path of IDs with a pattern whose time grows with the square of the length. The texts are short (names up to 240 characters), so nothing was slow. They are read in one pass now: `words-at-end.ts`, and `offeredWords` one ID at a time.
- `words-at-end.test.ts` compares them with the old patterns on 140,000 made-up texts, and reads 200,000 characters at once.
- Served pages in tests are read with `visible-text.ts`, as others do.
- Left as they are: `uuidV5` (a stored name by SHA-1, it must not change) and the filter that a developer types for `config-machine.proof.ts`.

## One test that was red by chance
`code-room.test.ts`, "while the server starts no process at all": the keeper says that it is there at its first ready room, and the test counted on all of them. In run 53206214317 three came late, between two refusals. The test waits until all stand ready.

## Gates
- On GitHub: the three controls are red for the declared reason and restored (53206209269). 95 database tests that are new or changed since the last such look and go by days or months, at 6 January, 31 January and 1 February: green, and none needed a cure (ten runs from 53204000112 to 53204021535). Ten files that use the changed test helpers: green (53206211797).
- `described-apply-dispatch`: 6 killed, restored.
- Both type checks, eslint and prettier on the touched files, `regen-shared --check`, all manifests.
- One read by somebody who wrote none of it: ACCEPT. What it asked for is in.

## Left
Three older controls expect a sentence that also stands when a review is refused for another reason: `author-reviews-own-design`, and those of ROLE-PUBLISH-SIGNED-1 and SOLE-OWNER-APPROVAL-1. They can ask for "Missing expected rejection" too.

## Test it yourself
`bash scripts/check-expected-red.sh --run described-apply-dispatch` (a minute, no database) ends with `6 killed` and `expected-red: OK`.
