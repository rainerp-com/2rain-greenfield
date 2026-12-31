# What I expect, written before the check or PostgreSQL saw any of the designs

I had read the difference and the program, and only applied the designs through Customize.

| Design | What PostgreSQL does | What the check should say | What I think is wrong |
|---|---|---|---|
| 1 right, a filled line | the pattern gives no cost, the reed has 4: the line is made with cost 4 and price 5 | `ivy_hamper` nothing found | **the page refuses it.** The write fills the cost before the price; `at()` in `line-fill-action.ts` takes the empty copied cost as final (`row.values[id] === undefined ? undefined : …`, and it is `null`), so it says "Nothing in Cost" before the yes |
| 1 wrong | the reed has none either: refused | `oak_hamper` not "nothing found", the price named | nothing |
| 2 right, a button | the firing is made | `elm_order` nothing found | nothing |
| 2 wrong | no shelf on the order and none in the room: refused; with either of them it goes | not silent: the order is asked for its shelf, or it is "not known" | nothing |
| 3 right, a changed link | the new house has no rent: the link changes, the rent stays | `lodger` nothing found | nothing |
| 3 wrong | the new seller asks two prices for the same: refused | `parcel` "not known", the price named | nothing |
| 4, the page | the jam has no usual bin, one was chosen for its sort before: the write fills it | `crate` "not known" | **the page refuses it**: it does not know the sort yet, asks what was chosen before without it, finds nothing, and then nothing in "Usual bin" |
| 5, the page | a hundred lines of a hundred tiles: goes, or one sentence with five names "and 95 more" | `roof` "not known" | it may be slow: one read after another |
| 5, a slater who may not see the price | the page must not say that a tile has none; it says that the price is looked up | | nothing |
| two people | the price is emptied between the page and the yes: refused, nothing is added | | nothing |
