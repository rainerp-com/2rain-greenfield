Verdict: ACCEPT
1925c5a42b6f3fecd66af30a79014a648791dd1c

The second read of ARRANGE-MENU-1: only the difference b612319b3a..1925c5a42b. By BATCH-306, who wrote none of it, by git only; nothing was run.

## Musts
None.

## The seven shoulds of the first read, each looked up in the code
1. **A page keeps its place in our design.** `applyOwnPage` writes `before.menu` where the place was not changed, also for a page that had none. The panel at the side never had one. Tried for a page in a group and for one with no link.
2. **Two of one name are told apart** by the group of the design, or "a page of your own". Only the form, the assistant and the words of the approver read that label: the release carries IDs, so the drawn menu does not change, with or without an arranged one.
3. **The shortcut beside the start page is told** to the approver by its name, and the form says it. A tile names its list by a plain ID in the authored and in the normalized design, so the sentence comes in both.
4. **An unknown group is refused while drafted** (`askedOnce`), and let pass when recorded or on another base.
5. **"Not in the menu" from the page's own form** now stands in `noLink`, so it is not called new. A page that is taken off is taken out of every list.
6. **A suggested group that the menu does not have carries no ID.** The form's script takes such a group for a new one already.
7. **The form's script is held against the policy of the page** behind the real sign-in.
Beside them: own pages are ordered without the language of the machine, and by their ID where two are alike.

## Shoulds, nothing waits for them
1. The comment "By their names, as the menu of the design has them" is no longer quite true: the menu as it comes orders own pages by `localeCompare` (surface-runtime, `peoplesPages`), the arranged one by code units. Names with accents can stand in another order after the first arranging. One order for both would be better.

## For the join and for the owner
As in reviews/ARRANGE-MENU-1-1.md: reader 425 is provisional, the shards are made again. No migration, function, right or table; nothing more opens than was read there.
