Verdict: REVISE
eb6a9cc0f8572f8dec3c65b5939b953080171f3b

The difference to 8dad659b78 only (the design and section 5.14 of the plan), by git, with the code it names. No suite was run. Musts 2 and 3 of the first read are cured, and nearly all of 1, 4 and 5. Three musts are left. Two of them (2 and 3) touch slice 1, which is being built.

## Musts

1. **Two roles can have "the very same rule" in words and still mean other records (rights 4 and 6; slice 6).** For a type without a link to a person, the rule is only "this tree". Whose records it gives then hangs on the rule of the type above. Role A: machines by the link "mechanic", engines by the tree, the price of an engine hidden. Role B: machines by the link "seller", engines by the same tree, the price shown. On engines both rules read "no link, this tree", so by rights 6 they are the same and B shows the price. The person then sees it on engines that only role A gives them. The same happens with an own link beside the tree. Rights 4 also does not say what is "own" above when the role reads all machines, or has no rule for them.
   In the code of today "no link" means "reads them all": `ownOf` in `fieldsHiddenFromRoles`, `own(role) === undefined` in `rolesShowPrice`, `mine.relation IS NOT NULL` in `paper_kept_from_roles` (0379). A rule with only a tree must never be read that way.

   Cure: a rule is its own link, its tree, **and the own links of that same role on every type above in that tree**. Two rules are the same only when all of it is the same. Each role's walk uses that role's own rules above, never those of another role. A tree-only rule is refused in Customize when no type above has an own link for that role. Owed control: the two roles above, asked of every statement of the rule.

2. **"Never mixed" keeps most trees over built-in types out (contract 1; slice 1).** Item, Location and Party are shared by all companies. A type of a company's own may belong to one company, and must for stock, for billing and for a cost plan. Such a machine cannot stand at a Location, nor such an engine under an Item, though a link from it to them is allowed today. The new sentence "the others can be a top at once and can stand under a company's own type" is true of Item and Party only with shared types, and of the two orders only with types of one company. In the first read I called "never mixed" needed, and that was too strict: only the other direction is dangerous, and `apply/link.ts` refuses it for built-in types.

   Cure: shared records may stand above records of one company, never below them. Each step down stays held to the company asked for. The key of such a tree is taken without a company, because moving a shared record changes the levels below it in every company; a refusal for that reason speaks by rights 2. Owed control: two companies under one shared record, each reading and adding up only its own. If the lane does not want this now, say it plainly in the contract and under "Decisions", and `post owner` with one question; it narrows "any other tree a company makes".

3. **The time limit that contract 8 leans on is not there (slice 1).** The switch sets only `lock_timeout` (`setSwapLockTimeout` in `release-activation-service.ts`). That ends a wait for a lock, not a long check. I found no `statement_timeout` in that file. The check runs while the pointer is held FOR UPDATE, so every save of the company waits until it is done, however long it takes.

   Cure: the check gets its own limit of time inside the switch, for all its statements together, and passing it refuses the switch in words. Put the old limit back afterwards, so the rest of the switch is not cut. Write down the limit and the measured time. Owed control: a check that outlasts it; the old release stays live and people can save again.

## Shoulds

1. **Say which switches run the check.** Going back to a release without the tree and then forward again leaves a time with no guard. Compare with the release that is live at that moment, not with the version before: run it whenever the live one does not have the same tree (same types, links, limits), and only then, so that other changes do not pay for it.
2. **"Slice 3 opens" a link of a built-in type to its own kind.** `apply/link.ts` gives a reason for refusing it: it "would reach into another module's engine". Say in slice 3 why that does not hold here, and ask for its read; today only slices 2, 5 and 6 get one. That slice also moves records with rights passing down later.
3. **`docs/execution/doctrine-coverage.md` line 208** still says "Unowned", "materialized ancestry" and "compiler-maintained ancestor path". Change it with the plan.

## The first musts, one by one
- 1 (two roles): cured where the link and tree tell the rule; open as must 1 above. The copies of 0393 are named.
- 2 (place of the check): cured. I looked for a fifth writer: a move of stage writes fields and no links, and a line that moves goes through `updateRecord`. The key for a link that starts by itself is told, with what happens when two meet.
- 3 (names and counts): cured by the one rule of rights 2.
- 4 (a move that slips in): cured; every switch in the program goes through the one statement behind that lock. Its time limit is must 3 above.
- 5 (built-in types): the five are in, Location with the link it has; open as must 2 above.
- The shoulds are taken: "not under", a walk that ends by itself, the exclusive key first, acts said in plain words, the plan, the cost of the index, and what cannot say "is under".

## For the owner
- The question of must 2, only if the lane does not cure it.
- Passing down also gives the acts of the role on everything below (rights 5). It is in the list.
- No migration in this difference: no new functions, logins, rights or tables.
