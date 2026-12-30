Verdict: REVISE
5764d9eae307bef6959e16d3c3a5b06e5e2d9ea5

Read with git only, the difference from f97f08017a. RULE ZERO holds: the tools go by the kind of act, no type, page or trade is known by name, and the proof stands on types made up in the test. No migration, function, right or login is new.

## Musts

**M1. A limit on the lines of money does not hold for the act that writes them.** (`session.ts`, `#planStep` and `#factsOf`)
Putting money on a bill, and taking it off, writes a line of a type of its own ("Quarry payment use"). That type has a list, so it stands under "On" on the form of a limit, with these two steps to choose. An owner says: the AI never does this, or asks first. But `entity` of the step is now the payment (`money ?? operationEntity`), and `#factsOf` gives the limits only that type and its parts. The line is linked to the payment by an ordinary link, so it is no part of it. `isAbout` finds no type in common, and the answer is "do": the money is put on the bills without the yes that the company asked for. Before this packet the assistant could not do the act at all, so the hole is new.
*Cure:* `recordTypeIds` in `#factsOf` holds `catalog.operationEntity(step.operation)` as well as `step.entity`. *Test,* on the made-up types: a limit "never" and one "asks first" on the lines of money, once for all steps and once for the named step, for putting on and for taking off, in a kept chat and in one without.

**M2. The assistant can choose the account.** (`review-asks.ts` `chosenOf`, `session.ts` `#reviewed`)
What is refused is a plan without an account. A plan with one is taken, whoever thought of it: nothing looks whether the person said it. The contract hands the assistant all accounts by name before anybody asked. "Pay Slate Hollow 100.00", a plan with `{"account": "1010"}`, and in a kept chat without a limit it is booked at once, with no card. The test shows it: `books-hands` issues with "bank" in a talk in which the person said nothing. The design says "asks the person and never picks", the control says "goes through none until a person said which"; for the currency the host holds the same rule, for the account it does not. A wrong bank account then stands in the books, and nobody was asked.
*Cure,* no new limit on what the AI may do, only the packet's own rule: an account is taken when the person's words in this chat name it (`accountsNamed` is there; a word that only one of the choices has is enough, so "from the bank" works), or when the choices were put to the person in this chat and they have written since. Otherwise the refusal with the choices, as without an account. Once said, it holds for the chat, as the currency does. The same for `ends`. *Test:* the sentence above is refused with an account that nobody named, books nothing in a kept chat, and passes after "from the bank". A control that takes the assistant's word.
If you rule that the AI may pick here, M2 falls, but then the record, the head of `review-asks.ts` and the claim of `bh1-account-picked` have to say so, and the answer has to name the account that was used.

## Your questions
- **Choose an account:** yes, see M2. It cannot choose one outside the review: only a whole number, a whole name or both, among the choices of this person and company.
- **Money on a wrong paper:** not by a slip of the program. Each paper has to have been looked up, is read as this person in this company, and stands on the card by number with what is open. Another customer or supplier, another currency, more than is open, more than is left, one paper twice: refused before the card. The engine asks company, party, currency and balance again under its locks.
- **Past a yes:** by M1. Otherwise no: the digest of the posting, the total, the due date, the lines, the revision and the account's ID stand in what is compared again; leaving the words out of that comparison lets only a new name through.
- **Closed between plan and yes:** refused, kept or not, nothing booked. **Renamed:** still the same account by its ID. Both tested on the made-up payment.
- **The three numbers:** 38 / 4 / 0 of 42 and 12 / 15 / 48 of 75 are right; I counted the second by hand (9 with a piece, 39 without). The test holds both and turns red for an act without an answer. The 48 are written down, not tried; the record's "tries the first" says so.

## Shoulds
1. **One known currency goes before what the paper rests on.** `#currencyRefused` takes the company's only currency before it looks at the linked order or supplier. In a company with CAD alone, a bill from its first order in USD passes as CAD without a word. The assistant is told that the record goes first; the host does not hold it. Ask `#restsOn` first and refuse where it names one other currency. It is the first addition of the design read, for one currency instead of two.
2. **A limit above an amount** is told no amount when money is put on papers, so it asks at 10.00 too. That errs on the safe side; the sum of the lines is known in `money-uses.ts` and could be given.

## For the owner
Two sentences of "For the owner" are not true until the musts are cured: that a payment goes through a *named* account, and that the yes is asked where it was asked before. The rest is right and plain. Nothing new is asked for in the database.

## Not read
The unchanged engines beyond the places named; `ci.yml` and the shards beyond the three new numbers; the import of the refusal words from the web part against the boundary rules (the record says its check is green). Nothing was run.
