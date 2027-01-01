# CHECK-JOIN-2: booking, workflows and lines that take stock come into the check

Status: BUILDING (part 1, the join, is done and green; closed: no page, right or company meets it yet)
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
