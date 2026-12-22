# HELD-SESSION-2 — a signed-in person's save never waits for itself

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730
Branch `packet/HELD-SESSION-2` from `packet/BATCH-252`, merged again at 0cf8313d3 and e2d195620. Critical: sessions and policy. No migration, permission, role or grant.

## What existed, what was missing, what this builds
- Existed: a staff write holds the person's session row until it ends. `withRecordCompanyPolicyClient` (current-policy.ts) decides a permission on that same connection; `withinHeldStaffSession` (request-context.ts) covers Generate charges.
- Missing: four questions a save asks midway were asked on a second connection, which waited for the row the save itself held. PostgreSQL sees no deadlock (the holder is idle), so the page never ended.
- **All four reproduced first with a real staff session and a 20 s limit** on the unfixed code; PostgreSQL named the save's own idle transaction as the blocker each time.

| Case | Hung | Now |
|---|---|---|
| H1 typing a price over a looked-up price | yes | saved; refused without the permission |
| H2 filling lines whose rule reads a linked record | yes | filled |
| H3 (new) saving a type with a rule over a total (shown on a create) | yes | saved, or refused by the rule |
| H4 (new) a quantity entered in a unit | yes | saved |

- Built: (1) `#decideOnWrite` in module-runtime-interpreter.ts: the same live decision on the held connection, for all four; (2) a refusal in words for any future case; (3) an end to waits for somebody else's row.

## Claims
1. No check is skipped. The decision is the same code reading the same live grants. It runs as the runtime login, the only role that may read them; the module role is put back and checked.
2. The session is verified again before each such decision (`verifyHeldStaffSession`). A session whose time runs out while its save waits is refused and nothing is stored. Revoking it meanwhile is impossible (the row is locked: tested); once revoked, the next save is refused.
3. A second write of one session from inside the first is refused at once (`StaffSessionHeldError`): "This could not be saved because one of its checks would have waited for the save itself. Nothing was changed." This holds for the transaction runner, the stock posting service and the Task journal writer.
4. On the main staff pool each wait for a row another request holds ends after 60 s. That is per wait, not per request: a cut save then writes its failure evidence, which may wait once more. Where the database error reaches the page as it is, it says "Other work was in the way. Open the record to see whether it was saved, then try again." A wait behind another person's save of the same record passes the operation gateway first and reads "Save unavailable" (corrected at the join, batch 253: the gateway drops the reason; follow-up).

## The lock wait (job 4): safe, so built, for that pool only (`openStaffRuntimePool`)
- It limits waiting, never working: a statement that runs long without waiting is not cut (tested). A cut wait rolls its transaction back.
- Shorter bounds of their own still end first: stock posting 15 s, imports 1 s. Go-live swaps run in the staff worker on another pool, with 5 s of their own.
- The page does not claim that nothing was saved, because a later step may have been the one that waited.
- Not done, needs a choice: no limit on waiting for a free connection. Six people who each hold one and need a second still wait for each other (N9 of the RENTAL-FORMS-1 review). Options: a connection-wait limit (safe, but refuses people at busy times), or giving Generate its reads on its own connection (the real cure, larger).
- Not done: a statement limit. It would cut long legitimate work.

## Every other place with this shape
Two searches: a script over each transaction opener in `packages` and `apps` for a decision, query, or pool use inside its callback; and a traced copy that logged every transaction opened inside another of the same person, demo identities included, callbacks through objects included, while the suites below ran.

| Place | Verdict |
|---|---|
| interpreter: price override, fill reads, rule totals, unit grants | hung; fixed here |
| interpreter: linked move's rule totals and unit grants | same shape; fixed by the same change |
| interpreter: line-fill authorize, record company, link target, deferred reads, replay owners, linked-move authorize | clear: decided on the held connection |
| billing-generate.ts (quote and service review) | the only nesting the trace saw; clear: inside `withinHeldStaffSession` |
| document-attachments.ts (all `authorize` calls) | clear: held connection |
| record imports (`record-writer-transaction.ts`) | clear: one connection, joined |
| line-stock-draft, open-item, inventory-posting `mayPrepareInCompany`; booking `authorizeUnitStock` | clear: asked before their transaction opens |
| read-backs in booking, custody, ledger, docgen, open items | clear: after their transaction ends |
| inventory-posting-service.ts (opens its own transaction) | clear: no second connection of the runtime login inside; now refuses if nested |
| tax-catalog, time-clock, address-geocodes, move approvals | clear: decided before the write |
| record-template-library.ts | clear: the trace saw one, a race its test stages by hand |

The trace ran 45 PostgreSQL files, all green (billing, raise, bill, collect, open items, booking, receiving, payables, receivables, fulfillment, custody, line and document stock, attachments, logic blocks, approvals, imports, time clock, ledger, assets, statements, workflows). A path those files never run could be missed; it would now be refused in words, not hang.

## Controls (`test/evidence/HELD-SESSION-2.expected-red.json`; each red and restored in the sandbox)
`hs2-ended-session-decides`, `hs2-typed-price-without-permission`, `hs2-fill-asks-elsewhere`, `hs2-unit-asks-elsewhere`, `hs2-total-asks-elsewhere`, `hs2-wait-for-itself`, `hs2-wait-without-end`: 7/7.
Older controls pointed at moved text, claims unchanged, run again red: `rf1-held-session-unchecked`, `x39-read-grants`, `b249l-staff-erp-survives-a-terminated-backend`.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
- At the final head (after the last merge): typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (4968 entries): clean. 43 unit, web and architecture files that name the touched modules: 706/706.
- PostgreSQL at the final head: `held-session` 6/6 (new), `staff-signin` 10/10.
- PostgreSQL at 9e5fe81fa, before that merge: `line-fill-append`, `logic-block-line-fill`, `logic-block-quantity-entry` 1/1 each, `tasks-survive-staff` 9/9, `owner-clicks-purchase`, `owner-clicks-sale`, `owner-clicks-repair` 1/1 each. At 945850da6: `price-lists` 7/7, `line-fill` 1/1.
- `owner-clicks-sale` and `owner-clicks-repair` first failed on a 20 s page wait with five suites sharing four cores; each passed when run again with less beside it.

## Not verified
Full CI. The browser file `message-catalog.spec.ts` (one entry added) was only typechecked. `hosted-card-collection` was not run. The trace ran on the first fix, before the session recheck and the lock limit. No go-live or import was timed against the 60 s limit; that they are unaffected is by reading.

## Decisions
- H3 and H4 are fixed here though not named in the brief: same cause, same line of repair.
- The refusal of a wait for itself is an error, not a silent switch to the lighter check, so a new case is found and fixed at its cause.
- Outside my topic, kept small: `pilot-composition-root.ts` (the pool), one message in `message-catalog.ts` and `gateway-error-codes.ts`, one line in `plain-refusals.ts`. PostgreSQL shard 196 is provisional.

## Test it yourself
1. Signed in as the owner: open a draft sales order for an item with a price, type another price on a line, Save. It saves at once.
2. Or run it (2 minutes): `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/held-session.test.ts`
