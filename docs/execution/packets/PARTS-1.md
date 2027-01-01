Noor sells candles. She puts "Tips" away: "Care" is then on no form, page, list or file, and in no word of the assistant.
What was typed stays. In May she adds "Tips" again, and "Keep dry" stands on every candle that had it.
"Care" was hidden from her helper. It stays hidden: before, while the part is away, and after. Nobody has to think of it again.
A box that something still needs is not put away, and the page that needs it is named.
**Nobody can use this yet.** It is the foundation: no part of ours has boxes so far, so nothing changes for anyone, not one byte. We compared nine whole designs.
**You have to decide nothing here.**

# PARTS-1, slice 1: a design says what is away, and everything follows from it

Status: CODE FINAL (slice 1; an independent read follows)
CI tier: pull request
Branch `packet/PARTS-1` from b058cad449 (BATCH-304). Design: `PARTS-1-design.md`, corrected after its read (eight musts, f2ffbdc1d4). RUN = I ran it; NOT RUN is said. **New rights, logins, migrations, change kinds: none.**
**RULE ZERO.** Which blocks make this? None is added; every block reads the design it reads today. No engine, page or compiler step names a part, a box, a record type or a trade. The proof stands on a "Kite stand" that only the tests know.

## What it is
| File | What it does |
|---|---|
| `engine-parts.ts` | a part may have `boxes` (fields **and links**) and `choices`, found by a function of the design. None is registered (a test holds that) |
| `parts-away.ts`, `-schema.ts` | `partsAway` in the design; `usedOf` and `designInUse`: the design without it, by a closed list of places, or the places that still need it; what a writer is told (`absentInputs`) |
| `field-value.ts` | the check of a value by its box's contract, taken out of `module-runtime-interpreter.ts`: one check for what a person sends and for a filler |
| `row-writers.ts` | who stores a record past the one wall. Read from the design: an engine tells by its acts |
| `compiler.ts`, `unplaced.ts` | the design is checked whole, its storage is whole, all else is lowered from the design in use. Runtime floor 423, only with the key |
| `release-repository.ts` and nine readers | whoever checks or runs a stored release reads the design in use |

## Where it differs from the read, and why
- **Must 3 is stricter.** What a role may not see stays in the design in use too. An old workflow text or request asks the live release who may be told; without the rule a helper could be told the old value while the part is away (READ, `workflow-read-then.ts`).
- **More limits of that kind.** A check made at saving goes and comes back only if it reads boxes of this part alone. Whose records a role sees, an approval, how long something is kept, what outsiders see: these keep the part there, and it is named.
- **A field that waits for an answer nobody can give any more** is named, not hidden: a form promises that a field with a value shows.
- **Must 4 is built already,** not only written: the compile refuses a box, link or answer of a type that an engine stores past the wall.
- `says` (sentences) comes with slice 5, `readByEngine` with slice 3.

## Claims and controls (each run red and restored)
| Control | Claim |
|---|---|
| `parts1-rights-stay` | putting a part away changes no right |
| `parts1-hidden-stays-hidden` | what a role may not see is never shown because of it |
| `parts1-own-records-need-the-link` | a link that says whose records a role sees is not put away |
| `parts1-writer-past-the-wall` | a box that an engine writes past the wall is not put away |

`logical-allowed-values-unenforced` and `application-refuses-undeclared-option` follow the check to its new file; both run red and restored.

## Gates (RUN on the last code)
- Both type checks (7,000 MB), eslint and prettier on every changed file, `regen-shared --check`, `check-expected-red.sh` (10,296 texts), the general-block gate, the language ledger (24): green. The gate found record types named in my first list of writers; the list now reads the design.
- **The same bytes:** nine whole designs, before and after, each compiled in a tree of its own: the shipped one, one from before the parts, three trades, files, history, own blocks, three businesses in one. Time of the largest, the middle of nine, three times: 633, 624, 649 ms before; 616, 722, 607 after.
- **PostgreSQL:** the new file 6 steps (hidden, away, back, still hidden; a link; one company, three releases); 21 files that name what I touch, 256 green. One step of `release-activation` needs a real `docker pause`.
- **Units:** 89 in the two new files; 1,615 in the 136 files that name what changed; the files that scan the source; the compiler and integration suites. One list of reader numbers had to learn mine (`line-host`). I stopped the whole unit set after 621 green: two hours, and the bytes are the same.
- **Architecture:** 542 green. Red here for want of Docker or the whole history: `ci-checkout` 2, `dependency-boundaries` 3, `repository-hygiene` 1 (the wait for a lock). Not run: `preflight`, `test-lock-observability`, `tenant-completeness`.
- **Red on the base too, not mine:** shard `postgres-976` is over its budget (510 s of 480), so `pack-postgres-shards --check` is red; `link-set-later` (`workflow-answers.ts` stands on no list); `step-buttons` never ends here; 16 room tests of `code-room` (this machine cannot build the rooms).

## Slices 2 and 3 can start side by side: no file in common
- **Slice 2, the wall (14 h):** `module-runtime-interpreter.ts`, new `absent-row.ts`, `inventory-posting-service.ts`, `stock-count-route.ts`, `line-stock-draft.ts`, `line-stock-hold.ts`, `settlement-capability-executor.ts`, `open-item-capability-executor.ts`, `row-writers.ts` (`asks`), `semantic-operation-gateway.ts`, `surface-contract.ts`, `surface-runtime.ts`, `file-import-jobs.ts`, `record-with-lines.ts`, `program-answer.ts`. It fills in the filler: until then a must that is away stops a new record.
- **Slice 3, put away and add (11 h):** `engine-parts.ts`, `parts-away.ts`, `parts-away-schema.ts`, `engine-part-plan.ts`, both `declare-engine-part.ts`, new `part-away-count.ts`, `release-activation-service.ts`, `customization-service.ts`, one migration.
- Both write tests of their own; `parts-away-places.test.ts` belongs to slice 2. The trial of the six doors is in the history at 10fc3cecb7, for slice 2 to take its tests from.

## Limits, and NOT RUN
- A box is a field or a link of a record type. A box for files or a signature (`documentFields`) and a value that is worked out are still needed where they are declared, so they cannot go yet.
- With a part away the compile takes nearly twice as long (0.6 s to 1.2 s, three businesses in one), for it is lowered twice. Without one: no change.
- NOT RUN: the six doors, papers, reports and outside pages with a part away; an upgrade by Customize; the browser suites; the real sign-in.

## Test it yourself
`node --import tsx --test test/unit/parts-away.test.ts test/unit/parts-away-places.test.ts` (a minute), then with PostgreSQL `test/postgres/parts-away.test.ts`: one company, three releases, two people.
