# SETUP-CHECK-1: one contract and one check for engines, blocks and own code

Status: CODE FINAL (closed: no page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** Before a company works with a set-up, this can say what in it will not fit, in plain words, with a cure.
- **An example.** "Send" on an order asks that the buyer's credit is above 9. That box stands on the Buyer, may stay empty and says nothing. The first check called it fine and "Send" was refused. Now it says: *"Send" never passes while "Credit" is empty. The box in "New Buyer" may stay empty, and does not say so.*
- **It no longer says "fine" too early.** Of the 18 wrong designs that were called fine, none is now. The best it can say is "nothing found", and only where nothing it touches is "not known".
- **Tried in the real program.** 829 things it calls possible were done there, as the people it names: none was refused. Ten wrong designs and three workflows were refused or stood still there, and each is told now.
- **Our own designs:** 58 different faults in 124 designs; 11 are newly seen, nearly all "needed, and no box says so".
- **Not yet:** the inside of our engines, and 37 places of a design that nobody has described. They read "not known". You notice nothing until the piece GATE shows it in Customize.

Branch `packet/SETUP-CHECK-1` from `origin/main` f8fca1f721, with main b8ffbb94cf (batch 292) merged in. Critical paths: none. Grants, migration, table, package: none. No existing product file is changed.
**RULE ZERO. Which blocks make this?** None is made: it reads what blocks declare and names no trade, record type or field. Its tests stand on made-up types.

## The contract, and where it differs from `READ.md`
`config-contract.ts` is the one contract; `act-behavior.ts` (inside an act) uses the same four lines, `Needed`, `Box`, `Fill`, `Refused`.
- A value stands in the `want`, not beside it: a "filled" without a value cannot be written.
- `mayFail` and `from` of a filler are always said; silence would have read as "never fails".
- `inside` holds the engine's whole contract, not its choices alone: stated once, used behind many actions.
- A box says `usedBy`; the words for an empty one no longer hide that nothing uses it.
- `unattended` is said by an act that a workflow may do alone. Today that is only making a record (`workflow-gateway.ts:641`).
- New words: `neededWhen`, `mustWhen`, `atLeast`, `atMost`, `right`, `sides` (two companies in one act), `setting`, `setUp` with page and right.
- `act-behavior-own` is gone: the check reads own code itself. "Go on without the program" is gone from the ring.

**What did not fit:** (1) a refused value: built, question `refused`; (2) the right inside: built, one person has to hold them all; (3) answer and setting: built, the setting is read and a copy that differs is a fault, one not given is "not known"; (4) one design, many companies: built, one run for each that differs; (5) workflows: built for who and what; what its code fills in, or whether it waits, is "not known".

## Each must and the test that holds it (`setup-check` unless said; the reader's own run on the old code was the red: 18 designs and 10 acts called fine, run again here)
| | Holds it | | Holds it |
|---|---|---|---|
| M1 | "what nobody stated takes the answer" | M9 | "a workflow presses…", "a workflow that makes…"; `config-workflows-met` |
| M2 | three pairs "M2"; PostgreSQL `setup-check` | R1 | `code-ring` "two stated answers" |
| M3 | "a value that fails sticks"; PostgreSQL `setup-check` | R2 | `code-ring` "a stated range" |
| M4 | "two of the same name", `links-that-never-agree-again` | R3 | `code-ring` "a program that breaks is taken off" |
| M5 | two pairs "M5" | B1, B2, B3 | `act-behavior`, by these names |
| M6 | two pairs "M6", "a step that needs a yes" | B4 | `act-behavior` "B4"; "an engine's act behind an action" |
| M7 | the pair, "in one company alone says in which" | 28 designs | "the designs of the reader" |
| M8 | the pair; `config-designs-met` | 10 acts | `act-behavior` "the acts of the reader and new ones" |

**M6 is told otherwise than the reader asked.** He called the step impossible. Pressed here: refused without the yes, and it goes once the boat got its own yes. So it is "nothing says so", and impossible only when nobody can give that yes.

## The list for new work (`test/architecture/config-statements.test.ts`, GREEN)
- Of 117 kinds of change 57 state themselves, 9 but for their engine, 40 in part, 11 have no part to try. 37 places say "not known, because"; none is silent. New faults in what we ship: none (one known, in the baseline).
- Turning it red is `LIST_IS_RED`. Both sides are tested. **Tried** with `declareMenuCount` taken out: one line, as the message writes it, in `config-blocks.ts`; the question took 4 seconds, the whole test about one minute.
- `declareMenuCount` is stated: it shows a number and asks nobody. A kind that does not say what it touches counts as money, stock and a right.

## Measured (sandbox, Node 22.24.0, 4 cores)
Largest design we have (60 record types, 340 actions): MEASURE_SIZE. Middle of 124 designs: 18 ms.

## Not done, and limits
- The piece RING puts the ring into the host; until then `codeRings` stands beside a design in tests alone.
- A must over a link is told also for a yes/no that has to be yes. A stuck value is followed over at most 2,000 sets of values; beyond that "not known".
- A company's own changes to its data later (a credit that is emptied) are not followed.
- Run by hand, in no shard: `config-check`, `config-real-designs`, `config-designs-met`, `config-workflows-met` (`*.proof.ts`).

GATES_HERE

## Test it yourself
`node --import tsx --test test/unit/setup-check.test.ts`: each fault by its name. `node --import tsx test/helpers/config-new-work.ts`: what says nothing yet.
