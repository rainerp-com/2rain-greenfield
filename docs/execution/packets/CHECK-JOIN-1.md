# CHECK-JOIN-1: the check, its machine and its first statements become one branch

Status: CODE FINAL for part 1, the join (closed: only the page of "Fill lines" changes for people who work today)
CI tier: pull request
**For the owner.** Four pieces tell beforehand what in a company's set-up will not fit: the check itself, the ordinary blocks, papers and stock, and a machine that looks for mistakes in the check. They are one now, on top of batch 304.
- **What a person notices from the landing on:** the page "Fill lines", and nothing else. It says before the yes what is missing. An example: *"Price" has to be filled in on every line, and 1 of 3 would have none. Nothing in "Price of Oil": "Rye".* Before, it said nothing, let you say yes, and refused then.
- **What stays closed:** no page, right, migration or company meets the check yet. That is the piece GATE.

Branch `packet/CHECK-JOIN-1`, from `packet/SAY-1` at 8f765e95ff. Grants, migration, table, new page: none.
**RULE ZERO. Which blocks make this?** None is made. The check reads what blocks declare, and names no trade, record type or field.

## Part 1, the join
| Merged | At | What git could not decide |
|---|---|---|
| `packet/SETUP-CHECK-1` | 8a0ef08edc, its last commit, words of its record alone | nothing |
| `packet/KIND-1` | a32e6c1f17 | two lists of statements, both kept |
| `packet/CHECK-MACHINE-1` | d68a90394f, tests alone | three lists of tests, written by `regen-shared` |
| `packet/BATCH-304` | cdc865f746 | two lists of tests, and the shards, written by `regen-shared` |

Against batch 304 the product differs in the three files of KIND-1 (`line-fill-action.ts`, `step-record.ts`, `line-cost-for.ts`) and in the check, which nothing of the product calls.
- **What nobody states is "not known" by its own name.** After the merge 142 keys and answers that a design can have were silent; 16 of them no parent had. Each has a line of its own now (`config-blocks-unsaid.ts`), and none is silent. No type changes its answer by it.
- **Found on the way: a check that is asked only of some records** (`askedWhen`) was held against all of them, and so could be told as a fault that is none. The same with a button that copies only some lines (`only`). Neither stops anybody for sure now; both are "not known".
- **A setting or an answer that the contract does not know** (one of a brother, one that a company says and nobody stated) is "not known". Before, an answer that nobody stated broke the check off.

## Counted again (`lane-briefs/config-causes.mts`, the twelve designs; type by type, not by the sums alone)
| Types | nothing found | a fault | not known |
|---|---|---|---|
| a company built, 108: SAY-1 / KIND-1 / joined | 26 / 55 / 55 | 3 / 4 / 4 | 79 / 49 / 49 |
| our own, 264: SAY-1 / KIND-1 / joined | 0 / 118 / 118 | 0 / 0 / 0 | 264 / 146 / 146 |

Not one type differs from KIND-1. Against SAY-1 one turned into a fault, "Sized sections" of `proof-make-price`, and it came with KIND-1. I opened it: "Fill lines" takes its lines from a record that the form need not name, and no page can name it later. The press is refused there for good; the lines can still be typed by hand. By the ruling on closed boxes it is a fault.

## Pressed on PostgreSQL, on the joined tree (sandbox; no run on GitHub)
- **The four proofs that press ways, whole, none refused, and 26 faults that stop where the check says:** `config-ways` 767 ways in 2,175 steps; `config-alone`; `config-ordinary`; `config-papers` 24 of 24. Together 67 tests.
- **The machine, 300 new worlds** (90000 to 90299), 41,946 presses, 68 worlds walked to the very end; 37 the compiler refuses, 3 cannot go live. The same maps held against the check of SAY-1 before the join: the same finds, one by one in number and kind, and two types more read "nothing found". So nothing that was right turned wrong.
- **One sure find**, 90267, opened: the machine gave no line to a second record. In the same world a line goes in at that stage, and the act goes. It is a limit of the machine. 18 are "to look at", and are not settled.

## Gates of part 1
- Both type checks, eslint and prettier on the 80 files that differ from batch 304, `regen-shared --check`, `pack-postgres-shards --check`, `check-expected-red.sh`: green. No job of `ci.yml` stands twice.
- Unit: 410 in the 13 files of the check, `config-statements` among them: all pass.
- `test/architecture` without `record-claim-fidelity` and `test-lock-observability`: 554 of 558. The four reds are "matrix ..." and want a real Docker, as in the records before.
- **Not run:** the full suite, any other PostgreSQL file.

## Part 2, 0: the ledger (`packet/SAY-LEDGER` at 89499fa120)
- The twelve lines of `open` in `config-blocks-goods.ts` that won over its journal are out. Not one type of the twelve designs changes its answer by this merge.
- **Its list of guards stayed green, and that was wrong.** Batch 304 let "Set books start" raise what another function answers (`ledger_start_held`), and the list saw three refusals no more, without a word. It reads such an answer now, and a new one in it is red. No guard and no other code is new on what the acts of the books reach; the first day also counts an old paper that was brought in, and the statement says so (READ, not pressed).
- One test planted a button in a shape that no design has; it has the true one now, and a button that was taken off counts as none.
- **Pressed on PostgreSQL with batch 304:** `config-ledger.proof` 9 of 9 and `config-books.proof` 6 of 6, 20 ways of the check among them, none refused. Unit: 440 in 15 files, all pass.
