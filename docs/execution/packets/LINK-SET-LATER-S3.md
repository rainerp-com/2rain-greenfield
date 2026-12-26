# LINK-SET-LATER-S3: the customer of a saved order can be changed, and an empty link filled in

Status: BUILDING
CI tier: pending full
Branch `packet/LINK-SET-LATER-S3` from `packet/BATCH-276` 28d053356. Critical: money, stock, permissions. Names and amounts are invented. No question for the owner so far; no new role, permission, account or tax rule.

## What exists and is reused
- The effect `setRelationEffect` with its writer (`prepareLinkSet`): record locked, company pinned, one refusal for unknown, foreign, archived and unreadable targets, validation rules against the new target, one line in the history, always a person's yes. Its write already passes the guards of every writer: billed and collected lines, billed work, agreed records, credit limit, meters, posting rules.
- The closed list `link-set-dependents.ts`, the count of open customer links (0138), the page flow of "Change place" (MOVE-IN-BOOKS-1), the one-request yes of a moved line (`line-cost-for.ts`), "Restrict an action for a role" (`operationRoleNarrowings`), what follows a link (`refillAfterLinkSet`).

## What is new
1. **Customize, `declareLinkLater`** ("May be changed later"): a record type he made, one or several of its links in one change, on or off, the stages (none chosen: wherever the record may be edited), and roles that may not. It writes one `setRelationEffect` for each link, with the edit's own right. Off retires it; on again brings the same one back.
2. **A required link** may go to another record and is never cleared (ruling 2; it replaces §3.4 of the design). The design key `asks` on the effect says so; without it an operation keeps S1's meaning and bytes. A new operation reader rung: an older server refuses the release instead of changing a link it does not check.
3. **What rests on it** (ruling 3). Each path of the closed list gets the KINDS of thing that rest there (`LINK_RESTS`): made, billed, posted, paid, sent, signed, booked, stock. `asks` is their union, written when the choice is made and worked out again by the compiler, so a later part that adds a kind is asked too, or, where it makes the link `never`, is refused by name. A link used only to show something asks nothing: the salesperson of a shipped order may change. A link to a customer asks all of them. Unknown stays never; links that a button or conversion writes, custody and posted papers stay never.
4. **Asked of the record**, under its row lock, in the write's transaction (`link-rests.ts` and one read-only function in the next free migration, `north_star_internal.link_rests`, executable by the runtime role): is there one that stands now? Voided, cancelled (by its own mark), archived and given back do not count. The refusal names it with number or name only when this person may open it, else its kind, and the way out.
5. **Preview by the same code.** The review runs the write itself and throws it away: the whole transaction is rolled back, always, before its commit. So what is shown is what the write does: fields that start from the link, line prices, totals, line fields that start from the record's link, credit limit. The yes is bound to a digest of every change, also those this person may not see, who reads "something else changes that you may not see". The confirmed write compares again under its locks and refuses "Something changed since you looked".
6. **Record page**: a button for each such link ("Change customer", "Set home shop"), with the search box of the create form, old and new names, the list of changes, open customer links that stop (counted), approvals that fall away, and what is worked out only later (days to pay and tax, when it is billed).
7. **Doors**: only that page carries the yes. The assistant, an import, an automation, a company rule or a plain call of the operation is refused and told where a person does it.

## Doors and functions that change
`schemas.ts` (effect key `asks`), `link-set.ts`, `link-set-dependents.ts`, `reader-rungs.ts`; compiler `conformance.ts`, `projections.ts`; gateway parser; `prepareLinkSet`, `linkSetRefusal` and the accept callback of the interpreter; new `link-change.ts` (run-scoped yes) and `link-change-gateway.ts` (review, confirm) of the provider; `document-gateway` count as it is; new kind with apply, words for the approver, builder form and drafter text; `surface-runtime.ts`, the component registry, `serving-gateways.ts`. `STAFF_KINDS_AFTER_OWN_REVIEW` names the kind: closed in the real sign-in in worker and SQL.

## Overtaken in the design note
§3.4 (required links) by ruling 2. §4 "never" for a link a booking rule names: stays never. §3.5 "a drafted invoice must be drafted again": refused instead, a draft made out of the record stands there. S4's picker and history line are part of this slice. B3 (which doors) is answered by 7.

## Lock order
As ADR-0094 point 9: the lines and then the record for a line; here the record first, its lines without waiting (as a change of a header value does), then what rests is read without a lock. Issue, bill and ship hold the record before they write, so one of two wins and the other reads the result.

## Waits for
PRICE-LIST-ANY-1 (prices on open lines follow the customer) and LINK-START-1 (a link that starts from a link: the salesperson). Merged when their records say code final.
