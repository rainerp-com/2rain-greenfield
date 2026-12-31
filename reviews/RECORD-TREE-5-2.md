Verdict: ACCEPT
0b047ded5173ff636d0f19a6e1bf65751a2343da

RECORD-TREE-5, second read: only the cure, 86698c2f2a..c718739fde, against the must and the first three shoulds of `RECORD-TREE-5-1.md`. Read by git only, nothing was run. What came after it: the merge of 0b9f4863c1 (its four files are byte for byte those of that commit; read elsewhere) and two lines of the record.

## Musts

None.

## The must of the first read: cured

- `numbersOf` no longer offers a number of a built-in type whose design says neither a currency nor a unit. The customer's credit limit is such a number, so it is never added up. That is the second of the two cures the first read allowed, so a sum with a customer in CAD and one in USD cannot arise and needs no test of its own.
- It is a general statement (the field is the company's own, or it says its unit or currency), and no type or field is named. The other built-in types go through the same line.
- The same hole is not left open on the company's own types: a money field added in Customize always states its currency in `reportSource.amounts` (`field-definition.ts`), so it is money here; one whose currency its header says is not offered at all (`describedField`).
- The test makes the way in that the review described (shared type, link from Customer, tree) and expects only the company's own number. The control lets built-in numbers through again, and the test would fail with the sentence it names.

## The three shoulds: done

1. A number without a unit says in `about` that it adds up only where every record counts the same thing.
2. `mayFigure` that throws leaves that one figure "unread". It is not read afterwards, so no value gets out without the answer; a plain no is still "withheld".
3. A company's own query and a workflow are not handed these figures, both in what is offered and in what is checked, and each is told why. That is narrower than handing over the note, and safe. No figure from before is touched: only these say `overlaps`.

## Shoulds (none holds it up)

1. The catch of should 2 has no test: a figure whose engine throws in `mayFigure`, beside one that answers.
2. At the join: 0448 is also RECORD-TREE-4's, and BATCH-301 holds 0447 to 0459, so both 0447 (RECORD-TREE-1) and 0448 move. Suites 914 to 916 are provisional.
3. `open-for-RECORD-TREE-3-and-5` on the board (the page of a shared record and of an item, proved over HTTP) is not yet answered by RECORD-TREE-5. I did not read that; it is outside this difference.

## For the owner

Nothing new in the database, no login and no right in this difference. The list of the first read stands. One sentence more: a customer's credit limits are not added up in a tree, because their currencies can differ.

Not verified by me: that the suites pass, a page in a browser.
