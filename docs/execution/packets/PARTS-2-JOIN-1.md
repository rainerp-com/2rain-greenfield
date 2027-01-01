# PARTS-2-JOIN-1: the five slices of PARTS-2 as one branch

One of your companies can have a part of the program and another not, from a day on and with an ending, and everything that saves, reads, counts stock or moves goods now asks for it.
Example: Tidewater lends kite stands, Harbour does not. In Harbour nobody can lend, also not a customer who says yes by a link, and no list, report or assistant there knows the word. Goods can go over though only one of the two follows them by batch.
When lending ends, nothing new begins in that second; what is out can still come back, also where a check follows by itself.
An ending, and a new version of your design, no longer wait for ever while many people save without a pause.
What you notice today: nothing. No part is set up so, and nothing opens with this.
You have to decide nothing.

Status: CODE FINAL (independent read owed: rights, stock, companies apart, migrations)
CI tier: pull request
Branch `packet/PARTS-2-JOIN-1` on `packet/BATCH-307` bec1ce1b09 (everything below ran on 955b5576ec or before; only tests moved since). **RULE ZERO:** no block, page or type is added; no part, type or trade is named; the proof stands on made-up types.

## The join
- Merged: ROWS c85fa79445 (0512), READS 2e2eb1f2cf (0513), PRESS 389dfa85d0 (0514), FOLLOWED c896684505 (0515), MOVES 21e4a1536d (0516). The join's own: 0517, 0518, 0519.
- **Nothing was lost:** the pictures of the database of 307 and of each slice against this one: whatever one of them changed stands here the same. No function that two slices, or a slice and 0498 to 0511, both state.
- **New doors of 305 to 307:** on the lists of `part-doors.ts`; standing yes, older papers, answers to a version, a workflow's role. The form for a standing yes names no act of a part that the company has not got.

## The musts of the three readers, cured here, each with its test
| Found by | Cure | Test |
|---|---|---|
| ROWS-READS 1: a link of a part shuts the form of a shared type | links that are away are left out, optional ones to a type that is away too | `part-reads-away-words` 1, the reader's own |
| ROWS-READS 2: the assistant names the box as a missing right | sources go out without what is away; a report that uses such a column is not there | the same, 2 (the reader's) and 3 (the report, which the reader had only read) |
| PRESS 1: a customer's yes by a link is not asked | 0517 | `part-press-customer` |
| PRESS 2: what follows by itself shuts the way back | a follower knows what it follows from | `part-press-goes-on` |
| PRESS 3: acts "asked everywhere" that are not | 14 acts are on the list of those that are not, so no part with a width may have them | `part-doors` |
| FOLLOWED 1: units in stock cannot be booked after an end | 0518 | `item-followed-kinds`, `-gone` |
| FOLLOWED 2: own equipment does not come back over the day | 0518 | `item-followed-equipment` |

**A should, taken:** PRESS, "many presses". 0519, a gate with one queue before the row of the live version, out of `recover/PARTS-2-JOIN-1`. It orders and protects nothing: who presses stands there 400 ms at most, then goes on as before. With presses of 40 ms by 16 people every 20 ms an ending had it in 4 to 64 ms; PRESS had measured "never". Nothing saved after an ending, no deadlock, also with journals, goods and a go-live beside it. `version-gate-golive` was red there because it did not allow "retry it" in the second of a go-live; only that was changed.

## For the owner's list
Three tables more, and one gone: see ROWS; `stock_back_numbers`: see FOLLOWED. No login, role or permission. The functions of the slices stand in their records. New here: `version_gate_alone` (the two logins that make a release live); `part_shut_outside`, `version_gate`, `version_gate_pass` (nobody: inside the database). Changed here: `contact_decide`, `own_equipment_plan`, `booking_kind_unstocked`, `stock_units_gone`, `hold_business_write_fence`, `program_act_open`, `part_press`, `part_alone`.

## Run (Node 22.22.2, PostgreSQL 16, all in this sandbox)
- **Across the slices,** `part-together` 9: begin, work, two people in the second of the ending, finish what is open, a report over both, goods over and back, begin again, an item followed in one company alone, another customer beside them. A company chosen on the form is refused as "A company you chose does not have ..."; the walk expected "this company", which would be the wrong one. **A backup brought back,** by hand with `pg_dump` and `pg_restore`: the same rows, and the program on it lends in the one company and refuses in the other.
- **Nothing changes today,** against 307: 82 pages and a list, the same once the random IDs, suffixes and order of the made-up world are taken out; a page, a list and a press send the same 20, 40 and 40 statements. Half of 100 under, two rounds in turn: page 46.4 and 48.8 ms before, 49.2 and 48.0 after; list 9.0, 8.9 and 9.5, 9.1; press 13.1, 11.7 and 12.6, 12.0.
- PostgreSQL, green: the 23 files this work brings (`part-go-live`, `-press*`, `-reads*`, `-rows*`, `-together`, `item-followed-*`, `version-gate*`); `company-moves-two-numbers`, `-numbers`, `-owed`, `-step`; `program-door`, `standing-authority`, `shop-stock-ship`, `staff-menu`, `staff-owner-when-stuck`, `structure-followed`, `try-it-price-ends`, `workflow-mail`, `due-again-joins`, `fixed-once-live`, `batch-272-menu`, `batch-277-kind-company`, `arrange-menu-clicks`, `customize-release-switch`. `release-activation` 1 of 14 red: it needs `docker pause`. Some ran before 0519 or the last merge: `-crowd`, `-file`, `-customer`, `-goes-on`, `-workflow`, `-carry`, `part-reads-together`, `-day`, `-back`, `-booked`, `-equipment`, `company-moves-two-numbers`, `-numbers`, `-owed`, `batch-272-menu`, `arrange-menu-clicks`; the full run has them.
- **Controls:** six new, `PARTS-2-JOIN-1.expected-red.json`, each red for its own reason and restored. Those of the slices: text checked (10,451 entries), not run again here; the readers ran them or part of them.
- `test/architecture`, 68 files: red for want of a real Docker, a user who is not root or older commits: two of `ci-checkout`, the matrix and its locks in `repository-hygiene` and `test-lock-observability`; one of `preflight`, red on 307 here too. Two real reds were cured: two tests stood on the frozen design, and three controls were not pinned.
- Unit and integration, the 269 files that name what is touched: 2,973 green; six red, of which one was real and is cured (a word rule of the query gateway), and five are green with the older commits fetched and a clean tree.
- eslint, prettier, `regen-shared --check`, the shards: green. `pnpm build` and `pnpm typecheck`: on the last commit, before it was pushed.

## Left
- The other shoulds of the readers are for whoever builds the change that gives a part a width (slice 6), and RESTATE-1.
- NOT CHECKED: a phone, a run on GitHub, a real model of the assistant, a paper, a mail and own code with a part away (they go through the same door: READ).
