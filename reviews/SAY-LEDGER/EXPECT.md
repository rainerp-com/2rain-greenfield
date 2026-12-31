# READ-SAY-LEDGER: what I expect, written and pushed before the check ran

The company: a calendar, books begun on 1 January 2026, an account named for every kind that is asked. Invented workshop, invented names. `designs.ts` makes each design; they compile. The packet's record was printed on my screen with the first files, before I read the engine; the check had not run on anything of mine.

## Four designs

| Design | Right? | What the engine does (from its code) | What the check ought to say | What I think it says |
| --- | --- | --- | --- | --- |
| R1 money put down for a repair, booked in the till and undone | right | goes both ways | nothing found | nothing found |
| R2 what was spent, line by line; hours for a repair, booked by a role Desk that may read repairs | right | goes, for the owner and for Desk | nothing found | nothing found |
| W1 as R1, and money given back that a check of the company holds to an amount below nothing | **wrong** | "Give it" is refused on every such record: `postingRule.negativeAmount` | a fault, or not known | **nothing found**: the amount is a "limit", held against no check |
| W2 the hours of R2, and Desk may not read repairs | **wrong** | Desk is refused with a repair named: `ledger.costObjectUnavailable`; without one it goes | that Desk cannot | Desk cannot: the right stands under `inside` |

## Six acts, from the press to the last function, and what I find unstated by reading

| Act | Refusal of the engine | Stated? |
| --- | --- | --- |
| A rule books (`posting_rule_step` 0210, `ledger_write_entry` 0450) | all that hang on the set-up, a box, a stage or the person | yes; each amount as a "limit" (W1) |
| It is taken back, and what it holds meanwhile (`requirePostingRuleUnlocked`) | a line that was put away is brought back while the record is booked: `postingRule.recordPosted` | **no**: create, update and archive of a line are named, restore is not |
| A journal is turned back (`ledger_apply_turn_back` 0402, then the triggers on `ledger_entries`) | matched with a line of the bank: `bank.entryMatched` (0465, for every entry with `reverses_entry_id`); in a finished bank month: `bank.entryFinished`; its cost stands in the register: `fixedAsset.sourceCapitalized` or `sourceDisposed` (0344); a filed tax return: `taxReturn.filedEntry` (0455) | **no**, none of them |
| A bank fee or interest is booked (`bank_apply_line_post` 0427) | a line dated before the first day of the books: `ledger.beforeBooksStart`; the statement itself may begin before it | **no** |
| Money goes to the bank (`bank_apply_deposit` 0465) | the account where it waited was switched off since: `ledger.accountInactive` | **no** |
| A thing is put in use, and its wear is booked (`fixed_asset_register` 0406, `fixed_asset_depreciate` 0191) | one of the chosen accounts was switched off since: `fixedAsset.accountRefused` | **no**, at either |

Each of these is pressed beside the check (`press.proof.ts`). "Unstated" is looked for in the needs of the act, in what is asked inside it, and in every "not known" of its type.
