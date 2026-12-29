Verdict: ACCEPT
e302468dde00b020a551044dbc8503f3c2fb3f6f

Read with git only, nothing run: the difference from 8d1a033294, against the two musts and four shoulds of the first read. No new must.

- **Must 1, cured.** The lines' list of every total stands in `queryIds` and `wholeQueryIds`, and so also behind the refusal of the action. It is found by `aggregateReadQuery`, the rule by which the total itself is shown on the record, so both ask the same list; a total without such a list cannot be named in a plan. Tested in the list and at the action, for somebody with and somebody without the lines' right.
- **Must 2, cured.** `known` now stands before the checker's own times, and asks for the order too. Empty or impossible minutes, an empty leaving, a missing pin, an empty or double order number: no arrival, beginning, leaving, wait, late, way back or latest. Without an order also no drive, no sum on board, and no "too much" that only one order would make. All columns are tested for null, eight cases.
- **Should 1, in.** No latest leaving while anything of the load is not known.
- **Should 2, in.** Midnight and both changes of clocks, in a zone that has them; checked by hand: 23:30 and half an hour and 45 minutes is 00:45, 15 after 00:30; an hour from 01:30 in March is 03:30.
- **Should 3, in.** The record says what more than 5,000 stops does, and that 60 stops a trip were not measured.
- **Should 4, in.** The control takes away exactly that list, and fails because the person then reads what the test says they may not.

**One small thing, no reason to wait:** where the load is not known, arrivals are still told, without minutes for moving things aside. The row says "not known" beside them. If it is touched again, say there that such minutes are not counted.
