# CHECK-JOIN-2: booking, workflows and lines that take stock come into the check

Status: STOP (handed over on 1 January 2027; part 1, the join, is done and green, part 2 is half written and has two red tests)
CI tier: pull request
**For the owner.** A check tells before anybody works with a company's set-up what in it will not fit. Three groups of things it could only call "not known" are in it now: what is booked and clocked, buttons that make papers and workflows, and orders whose lines take goods from stock.

Branch `packet/CHECK-JOIN-2`, from `packet/CHECK-JOIN-1` at 154b806074. Grants, migration, table, page: none.
**RULE ZERO. Which blocks make this?** None is made. The check reads what blocks declare, and names no trade, record type or field.

## Part 1, the join (JOINED: the code of b2299f53fa)
| Merged | At | What git could not decide |
|---|---|---|
| `packet/SAY-BOOK` | 5162f92f44 | the lists of guards of the books (`config-ledger-guards.ts`), the keys that are named in `config-keys.test.ts`; two lists by `regen-shared` |
| `packet/SAY-FLOW` | d9a39c07bc | two blocks that both widen `config-blocks.ts`, the same test of keys; two lists by `regen-shared` |
| `packet/SAY-2` | e92b2b1541 | `config-guards.ts` stands once; `config-blocks.ts`, the test of keys, one line of `repository-hygiene.test.ts`; two lists by `regen-shared` |
| `packet/CHECK-JOIN-1-names` | 97d8623a26 | nothing |
| `packet/BATCH-307` | b8caa12979 (9979f109cc before it) | shards, `package.json`, one list: by `regen-shared` |

- **Gates on exactly b2299f53fa:** `pnpm build`, both type checks, `regen-shared --check`, the shards, `check-expected-red.sh`: green. All 22 `config-*.test.ts` and `config-statements`: every file green.
- **Names:** what this branch spelled of document types and fields is read now where it is declared. `new-document-names.ts` is still red by two words of batch 307 itself (`step-back-text.ts`, `menu-suggestion.ts`); `packet/BATCH-307-cure` cures both (ae43b450cd).

## Part 2, as it was left (written on top of JOINED 6c06722927; not finished, not read)
**Written:**
- Slips and returns begin made ready (`Makes.stage`); only the press that writes one readies it (`made`). The three made-up order types, their slips and returns read "nothing found" with ways to their end.
- The condition of a button is asked of the type its act is done on (`doneOn`), not of what it is read back as.
- A right "or" a tick (`ActRight.or`, `together`), by two roles of one person too; `takenFrom` is gone. Where goods move, the ticks for wares, places and customers stand in for their reads (READ in `withTick`, not pressed).
- Point 3: role keys are compared by `companyRoleKey` in one place (`sameRole`, class `Rights`).
- `BUSINESS_ZONE` has the button of `setCalendar` as its page, and the owner alone (`ownerOnly`).
- `stage` with `madeBy`, a `line` at `here`, `tells`, and `Runs.needs` for workflows that a record starts. The walk follows a button that makes one for each line.

**Red, both in tests written here, causes not looked into beyond this:**
- `config-check.test.ts`, "a role that Customize keeps from an action ...": it looks up a made-up design by its whole name; the helper beside it uses the beginning of the name. So point 3 has no green test yet.
- `config-taken.test.ts`, "a slip that somebody made by hand ...": one assertion is false; which of them was not looked at.

**Ran on this state:** `config-flow` 19 green, `config-check` 41 of 42, `config-taken` 13 of 14, eslint. A little earlier: `config-walk` 51, `config-later` 7, `config-flow-cure` 21 green.
**Not run on part 2:** both type checks, `pnpm build`, the other `config-*` tests, `test/architecture`, `regen-shared --check`, `check-expected-red.sh`, any PostgreSQL file. Nothing of part 2 was pressed.
**Not begun:** "still has what ... took" (third part of `finishRefusal`); the count after part 2; the presses; the last merge of `packet/BATCH-307`.
**Counted at JOINED, type by type against 154b806074:** no type differs: 55 / 4 / 49 of the 108, 118 / 0 / 146 of our own 264 (nothing found / a fault / not known).

**READ, not pressed, to be looked at:** a restriction names a role with its version, and the policy takes that key as it stands (`current-policy.ts`, `operationRoleNarrowing`). When a role is changed its holders can move to a new version (0217), and I found nothing that rewrites the restriction. If so, it stops holding for them without a word, and the check, which compares without the version, would say "cannot".
