# BOOKS-HANDS-1: the assistant can book what a person can book

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/BOOKS-HANDS-1` from `packet/AI-JOIN-1` 24ca2bebca; its head f97f08017a (on main b4d5630f7b) is merged. Design read: ACCEPT at 1163bc5045 with two additions, both built. A company adds nothing for this and sees no new button, field, list or page. No migration, no grant.

## For the owner
- The assistant now books a bill, a journal, a payment from a named bank account, and that payment on several bills, equal to the cent to a person's clicks. Your yes is asked where it was asked before.
- **Of the 42 operations on papers that post: 38 it does, 4 stay with a person** (three voids and "bill it again": their page shows what becomes due), **0 are missing.**
- **Of the 75 acts a button or a step can have: 12 it does, 15 stay with a person** (an answer they are asked for, what an owner alone may do, access for somebody, what opens on their own screen), **48 it cannot yet.**

**RULE ZERO.** Which blocks make this: none is new. The five tools read what kind of act an operation is, never a type, page or trade. The proof runs on types made up in the test.

## What changed
| | Before | Now |
|---|---|---|
| Currency | refused unless a screen offered it, even when the person said it | what the books and price lists of the company use needs no word; one is told as the default |
| Two currencies | | the order or bill it comes from, the bank account that was named, the customer's or supplier's own decide; silent or not agreeing: asked once for the chat |
| Several bank accounts | `ambiguousRole`, no way to name one | `{"account": "1010"}` or its name, whole; without it refused with all of them by name |
| Money on its paper | no list allowed | `{"lines": [{target, amount}]}`, each paper by number on the card with what is open; and off again |
| A refusal | a bare code | with the sentence the pages say, from their one table |
| Found by the walk | an archived record could not be brought back; a day told as an instant was refused | both work |

- **Where a home currency goes** (CURRENCY-1): `home` in `#companyCurrencies`, one place.
- **An account is its ID** in the plan and on the card. Under a new name it is still the same one, closed it is refused; both tried with a kept plan and without.
- A real currency is one of `CURRENCY_MINOR_UNITS_V0` (as AI-JOIN-1 e9552dd16f), or one the books hold.
- **Rights:** the two reads (`ledger_own_money`, `ledger_statement_page`) and the list of accounts (`open_item_cash_choices`) are there already and ask the person's right themselves. Who holds none is told nothing. Another company's papers and accounts are not found.

## The walk
`books-hands-walk.test.ts` takes every operation of made-up posting types out of the release and every entry of `STEP_CATALOG`, tries the first with right values, and holds both against `books-hands-answers.ts`. A new act without an answer turns it red.

| Cannot yet | Piece |
|---|---|
| Turn a journal back | SAY-ENTRY-1 |
| Write off what is left | TAX-ENDS-1 |
| Bring in from before the books | BOOKS-IN-1 |
| Whole ledger as a file | BOOKS-ASK-1 |
| Bill at the other company, own company | TOGETHER-1 |
| Prepare what is due | BOOKS-RUN-1 |
| Send a paper or a reminder | AI-SEND-1 |
| The other 39: stock, bookings, time, codes, billing from work, costs that wait, own equipment | **no piece has them**: the assistant pressing a company's own button (BUTTON-FORMS-1 left that open) |

**A question for the plan:** should those 39 get a piece of their own?

## Limits
- Whether what a credit takes back whole is billed again stays on its page, as with a void. The assistant issues such a credit as before: the lines stay billed, and the card says so.
- In a company with two currencies a restart of the chat may ask for the currency once more.
- The currency of the bank account is known only after something was booked on it.
- Two uses of the same payment are two plans: the second needs the payment as the first left it.
- The balance sheet is read for the currency only by who may not post journals; above 500 lines it says nothing.
- The operations of the company's own page (bank, close, assets, accounts) are not in the walk: they stand on no paper that posts. `ai-coverage-reachability` holds them.
- `session.ts` is also changed by BOOKS-ASK-1. Here `#query` has one line more (`archived`).

## Controls (`test/evidence/BOOKS-HANDS-1.expected-red.json`)
`bh1-account-picked`, `bh1-account-by-part`, `bh1-account-dropped`, `bh1-currency-unsaid`: each red for its declared reasons and green again, on 278284d90d.

## Gates (sandbox, 4 cores, PostgreSQL 16)
On the merged tree:
- `books-hands` 1/1, `books-hands-choices` 8/8, `books-hands-walk` 44/44. Neighbours: `agent-run-worker` 25, `agent-limits-amount` 29, `ai-five-together` 7, `document-sends` 17, `money-to-bank` 1, `returned-unit-assistant` 8, `price-lists` 6, none red.
- Both type projects, eslint and prettier on the touched files, `regen-shared --check`, `check-expected-red`; 11 architecture files that read what changed 179/179; `operations-agent`, `business-map`, `capability-coverage`, `ai-coverage-reachability` 80/80.

Before the merge, on 24ca2bebca: 133 unit and assistant files that can reach the change (1963 tests), integration (503 passed, 2 skipped), nine more database files that use the assistant, the other architecture files.

**Not run or red here for want of history:** this clone is shallow, so `check-records.sh` stops at an older commit and one case of `ci-checkout` is red; `repository-hygiene`, `test-lock-observability` and `dependency-boundaries` were left out (they want a real Docker). The unit files that cannot reach the change were not run to the end. No model was asked: the tools were called as an assistant calls them.

## Test it yourself
In a company with two bank accounts say "Pay Slate Hollow 100.00". It asks from which account. Say "from the bank". Read the card: the account stands on it by number and name. Then "Put it on their two oldest bills" and read both on the card.
