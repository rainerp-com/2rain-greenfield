# CHECK-JOIN-2: booking, workflows and lines that take stock come into the check

Status: BUILT. Part 2 is closed to users. Read and proofs of the last repairs are in progress.
CI tier: pull request
**For the owner.** A check tells before anybody works with a company's set-up what in it will not fit. Three groups of things it could only call "not known" are in it now: what is booked and clocked, buttons that make papers and workflows, and orders whose lines take goods from stock.

Branch `packet/CHECK-JOIN-2`, from `packet/CHECK-JOIN-1` at 154b806074. Grants, migration, table, page: none.

## Part 2 repairs
A button that writes one record per line can take a new line later. A cancelled
record keeps its origin for undo. Its current stage decides whether the first
press still counts. Returning to the start counts again. A booking step that a
rule might propose cannot guarantee a return. The three focused cases passed.
The two slow proofs now run all their cases in smaller groups. The results
below describe the earlier version. A return visit can order a visit of its own.
An end to the return visit releases the first press when that end means cancellation.
**RULE ZERO. Which blocks make this?** None is made. The check reads what blocks declare, and names no trade, record type or field.

## Part 1, the join (JOINED: the code of b2299f53fa)
| Merged | At | What git could not decide |
|---|---|---|
| `packet/SAY-BOOK` | 5162f92f44 | the lists of guards of the books (`config-ledger-guards.ts`), the keys that are named in `config-keys.test.ts`; two lists by `regen-shared` |
| `packet/SAY-FLOW` | d9a39c07bc | two blocks that both widen `config-blocks.ts`, the same test of keys; two lists by `regen-shared` |
| `packet/SAY-2` | e92b2b1541 | `config-guards.ts` stands once; `config-blocks.ts`, the test of keys, one line of `repository-hygiene.test.ts`; two lists by `regen-shared` |
| `packet/CHECK-JOIN-1-names` | 97d8623a26 | nothing |
| `packet/BATCH-307` | bec1ce1b09 (955b5576ec, b8caa12979 and 9979f109cc before it) | shards, `package.json`, one list: by `regen-shared` |

- **Gates on exactly b2299f53fa:** `pnpm build`, both type checks, `regen-shared --check`, the shards, `check-expected-red.sh`: green. All 22 `config-*.test.ts` and `config-statements`: every file green.
- **Names:** what this branch spelled of document types and fields is read now where it is declared.

## Part 2: what the new words say now
Stopped on the owner's word at 3179e203fe and taken up again; `recover/CHECK-JOIN-2` held the same part as it was cut off before, and of the two writings the better one stands.
| | What the check says now | Where |
|---|---|---|
| Slips and returns | they begin made ready, in the press that writes them; nobody is told to write one by hand, which no page offers (`apply/line-stock.ts`, A2). Their ways go from the order to the end | `config-blocks-lines.ts` |
| Point 3: a role that Customize keeps from an action | is named in the design by the key under which it is stored, with a version; every key is compared as the design's own (`companyRoleKey`), for actions, lines of one's own, and whoever works there | `Rights`, `config-check.ts` |
| A right "or" a tick | the mark that a tick brings (`roleChoiceGrants`) stands in for the right, by another role of the same person too: what goods cost, and where goods move the wares, places and customers | `ActRight.or` |
| Who sends a paper | takes the tick and the sight of the paper, and no more the right to issue it (`document_email_stored`, 0379): a false "cannot" | `sent paper` |
| The time zone of the business | has its button as page, and only an owner | `BUSINESS_ZONE` |
| An undo | counts only what that very press made (`stage` with `madeBy`), and its way goes over the press; a button that makes one for each line is walked | `config-blocks-flow.ts`, `config-walk.ts` |
| One for each linked record | one of them at least needs a line; one without is left out, as a hint (`tells`) | the same |
| A workflow | asks the record that starts it, also one that a day or a value starts (`Runs.needs`); one that a clock or an email starts keeps its stand-in | the same |
| Point 4: "still has what ... took" | an ordinary action does not end a record while a thing that its step took is out, where another of its actions gives it back (`stepsToGiveBack`) | `keptTaken`, `config-blocks-booking.ts` |
| A button that works once | can be pressed again when what it made was called off or put away | `config-walk.ts` |

## Counted again, type by type against 154b806074
| Types | nothing found | a fault | not known |
|---|---|---|---|
| a company built, 108: before / JOINED / now | 55 / 55 / 57 | 4 / 4 / 4 | 49 / 49 / 47 |
| our own, 264: before / JOINED / now | 118 / 118 / 118 | 0 / 0 / 0 | 146 / 146 / 146 |

Two types differ: the lines of a slip and of a return of the sales orders of `starter: distribution`. A button alone writes them, so they have no way of their own to press; their slips and returns are pressed below on made-up types. With the company's settings told (stock outside the books, books not begun, no numbers, no other currency), the returns read "nothing found" there too. No type turned into a fault.
The largest design of the twelve: 1.0 s, as before.

## Pressed on PostgreSQL (sandbox)
Green on the code of part 2 at the commit "a record gives back what its steps took"; later commits change three remarks of the read and two proofs:
- `config-ways` 29 tests, `config-papers` 24, `config-booking` 22, `config-clock` 11, `config-ordinary` 10, `has-now-finish` 8 (Write off with the thing out), `config-both-rows` 8 (61 ways, none refused), `config-taken-reader` 7 (the tick), `config-alone` 4, `config-rows` 4, `config-later` 3.
- `config-taken`: 9 of 10; the tenth, orders that wait, pressed a button without its answer and a change without its yes. Cured in the proof, and green alone. In all three designs every way of an order, its slips and its returns goes: 28 ways, 161 steps, none refused.
- On the last code, alone: `config-flow` 5 (both undo ways among them) and `config-flow-cure` 8.
- **Not green: `config-flow-runs`, 6 of 7.** "What it does by itself" ran into its limit of 500 seconds, twice, on a busy machine; the first time five others said "The workflow draft took too long to verify", and those are green now. No refusal was seen. Whether it is slow alone or stands still was not looked into.
- **Stopped in the middle:** the second run of the whole `config-taken` on the last code.
- Not pressed: one person who has the right by one role and the tick by another (unit test alone); the ticks for wares, places and customers; a restriction under a stored key.

## The read of part 1
ACCEPT at 6c06722927, no musts (`reviews/CHECK-JOIN-2-1.md` on `claude/review-CHECK-JOIN-2`). Its first three remarks are cured here: the list of stock sees words that a small function makes (red first, then stated); lines that would make a list contain itself; a button that asks for a stop that is only planned. The fourth: the proofs that the join changed have run now, above; one file of the product changed, `inventory-posting-error.ts`, which takes its one code from `held-goods.ts`.

## Gates
- **On exactly be00b4199e:** `pnpm build`, both type checks, `new-document-names.ts`, `regen-shared --check`, the shards, `check-expected-red.sh`: green. Only this record changed after it.
- **Unit, on the code before the last merge (which brought tests alone):** all 20 `config-*.test.ts` and `config-statements` green; eslint and prettier on what is touched.
- **`test/architecture`** without `record-claim-fidelity` and `test-lock-observability`: 59 files green, 4 with reds of this sandbox: no real Docker (`dependency-boundaries` 21 to 23, `repository-hygiene` 10) and no full history (`ci-checkout` 2, `pr-records-reuse` 17).
- **Not run:** the full suites, `check-records.sh`, the machine's 300 worlds against part 2.
- **Still to do:** the proof above, and a read of part 2 (nobody is asked for it yet).

## What stayed "not known"
- Buttons on ticked rows and the acts `approveRequest` and `sendBackRequest` (they keep the sales orders above from an answer); what several things at once took; a box that may be empty on a line of a linked record; a button that copies from more than one list of a linked record.
- Whether somebody sets a thing free by hand that a record took. So "Write off" with the thing out is "not known" and no fault.

## Role versions
The checker now compares stored versions exactly as the rights check does. It leaves the live policy alone. Confirm a real change of role before opening the checker to a company.
