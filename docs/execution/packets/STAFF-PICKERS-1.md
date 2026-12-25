# STAFF-PICKERS-1 — an owner links a sign-in and gives a role by name, and is told how long to wait

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730
Branch `packet/STAFF-PICKERS-1` from `origin/packet/BATCH-251L` `cacd284d7`. Tier: Critical (sign-in and roles). No migration, permission, grant, limit, passkey check or decider changed; no reader rung.

## Start (what exists, what was missing, the slice)
- Exists: the signed ceremony over IDs (`staff-identity.ts` `begin`/`finish`), the people list on Decisions (0208 `staff_review_choices`), roles by name once a company ID is typed (0118). **Gap 11 is already closed on this base**: the approval page shows `requestedByName` (`surface-composition.ts` `recordApprovalFacts`, OWNER-APPROVER-1; `named-approver.test.ts` reads "Olive Owner"). Nothing built for it.
- Missing (checked): Staff asked for a typed Staff ID and record ID, Decisions for a typed Staff ID and company ID; every limit answered only "Unable to verify this request".
- The obstacle: the identity database login may read no contact and no company, and may get no grant to.
- Slice: the ERP lists them under the person's own permissions; the identity service vouches for each name with its ID.
- Follow-ups are listed at the end.

## What was built
1. **People** (`/people`): *Find people by name* on Staff, *Find people for a company role* on Decisions. The rows are the ones `staff_review_choices` already offers this session, each with its full Staff ID.
2. **Contacts and companies** (ERP page `/?staff-names=contact|company`): the ordinary List query through the semantic query gateway, 25 a page, with search. Number or code, the ID and "Linked to" are shown; a contact that cannot be linked has no link to choose it.
3. **The vouched name** (`apps/api/src/staff-names.ts`): the ERP server sends the names it read, with the person's own ERP session, over the existing backchannel (`/seal-names`). Each comes back as an HMAC over kind, ID, name, tenant, environment, person and an end 15 minutes on (the identity service's existing rate key, own label). The browser carries it in the address fragment.
4. **The words**: "Link the sign-in of Sam Lee (Staff ID …) to the contact Sam Lee (W-02 · ID …)." and "Give … the role … in the company …", made on the server for the IDs in the request. `begin` makes the words again and refuses a different digest; the stored intent and signature still cover the IDs, as before. Typed IDs still work: the words then say the name is not shown.
5. **The wait**: the 31st request from one address answers "Too many requests came from this network address. Wait 7 minutes, then try again.", still status 403. The ERP's own sign-in button says "Wait up to 15 minutes": its login may not read the counter.

## Claims, and where to test each
| Claim | Evidence |
|---|---|
| A name is never shown beside, or signed for, another ID | `nameWords`; `reviewLink` and `begin`; controls 1, 2 |
| A vouched name serves one person, for 15 minutes, unchanged | `mac`, `openName`; control 3; `test/unit/staff-names.test.ts` |
| Nobody the owner was not already offered is listed | `people`; control 4 (pending and inactive accounts, owners) |
| A browser cannot have a name vouched for | `/seal-names`; control 5 |
| A person without a company role gets no contact and no company | last step of `staff-pickers-browser.test.ts` (403, no row) |
| The wait depends on the address alone | `spendByAddress`; control 6: a real passkey past its own limit and an unknown one get the same bytes |

The limit of one account or passkey (5) deliberately keeps the plain refusal. Saying "wait" there would tell a stranger the account exists. The sign-in page instead adds, after every refused sign-in alike, "If you have tried several times, wait 15 minutes first."

## Controls (`test/evidence/STAFF-PICKERS-1.expected-red.json`, each run red and restored here)
`picker-name-is-the-signed-id`, `picker-link-words-are-signed`, `picker-choice-is-one-persons`, `picker-people-already-offered`, `picker-only-the-erp-vouches`, `wait-never-names-an-account`.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- PostgreSQL, final code, all green: `staff-names` 1/1 (8 s), `staff-pickers-browser` 1/1 (71 s, installs only, no release published), `staff-signin` 10/10 (one new assertion: the ERP refusal says to wait), `staff-published-assignment-part-2` 1/1, `owner-clicks-second-approver` 1/1.
- PostgreSQL, green in one pass while the list of names was still being moved behind the surface runtime (no behaviour changed by that move): `staff-published-assignment-part-1` and `-part-3` 1/1 each, `staff-sole-owner-approval` 2/2, `staff-approver-raise` 1/1, `staff-second-approver` 1/1, `staff-owner-seat-journey` 1/1, `staff-owner-seat-boundaries` 2/2, `staff-worker-link` 2/2, `staff-worker-link-w2` 1/1, `staff-company-memberships` 18/18, `customer-link-browser` 1/1, `tasks-survive-staff` 9/9, `named-approver` 6/6.
- Unit and contract files touched: 301/301. Architecture (14 files): 215 of 219; the four that call real docker are red here (`docker ps failed`: three matrix pre-lock guards, matrix lock), the rest green.
- `tsc` (5120 MB) 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; expected-red validate OK (4881 entries); six controls red and restored.
- Not verified: full CI; the whole unit and compiler suites; OWNER-REPAIR-1's journey (not on this base: its helpers type the IDs into boxes that are still there, and press the same buttons); a narrow screen.

## Review round 1 (ACCEPT with notes; `claude/review-STAFF-PICKERS-1`)
- Note 1, fixed: one link by name took four of the 30 `names` requests; it takes three. The press uses the words already on screen, and `begin` still makes them again and refuses a different digest; after any press they are asked for afresh. A wait on the way back from the ERP is said as the wait, not as "That choice can no longer be used".
- Note 2, fixed by the same change: a link by typed IDs takes one of `names`, so the 15 links the older `source` allowance permits come first. By name it is about 10 links in 15 minutes. No limit was raised.
- Note 3, fixed: an empty search says that the owner and full approvers are not listed and that their Staff ID can be typed.
- Note 4, listed: the role sentence does not say that it replaces the role the person holds in that company (only "previous Role Version" below it does). Notes 5 to 12 are listed in the review and not changed.
- Run again: `staff-names` 1/1, `staff-pickers-browser` 1/1 (106 s; now also counts the three requests, the empty search and the wait), `staff-signin` 10/10, `staff-worker-link` 2/2, `owner-clicks-second-approver` 1/1, `staff-names` unit 4/4, typecheck, eslint, prettier, `regen-shared --check`. No control was added or changed, and none was run again.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/staff-pickers-browser.test.ts` (about 75 seconds): `ok 1`.
2. As the owner: account menu, *Manage sign-in*, *Manage staff*. *Find people by name*, press the person; *Choose the contact by name*, press the contact. Read the sentence, then *Link record*.
3. *Review a decision*: *Find people for a company role*, press the person; *Choose the company by name*, press it; press the role; *Review terms*; read the first sentence; confirm.
4. Reload the sign-in page and press sign-in more than 30 times in 15 minutes: it says how long to wait.

## Not built (follow-ups)
- Full approvers and the owner are not in the people list, because the existing list leaves them out. Their Staff ID is still typed. Listing them is a wider list: the owner's ruling.
- A company manager who is not the owner is offered no people, as before, and types the Staff ID.
- The review still prints every raw permission of a role between the sentence and the confirm button (long for Admin).
- The typed ID boxes stay on both pages, filled in by the choices.

## Decisions
- Names come through the ERP, not a new database function: a function would have needed a grant.
- Reading names (`/people`, `/chosen`, `/link-review`) has its own allowance of 30, as receipts do (BATCH-248), so choosing never uses up deciding. The existing allowances are unchanged.
- Status stays 403 at the limit: existing tests assert it.
- A link sent without `reviewed` and without a vouched name is accepted by `begin` as before (existing tests do so); the page always sends its words.
- Edits other lanes may meet: `app-server.ts`, `surface-runtime.ts`, `customize-screen.ts`, one property in `pilot-composition-root.ts`. BATCH-252 also edits `staff-identity.ts` (a few lines in `finish`).

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "STAFF-PICKERS-1", "base": "cacd284d75e0714d6a2b90c84a9d6dff62f288b3", "head": "2680cb0c7a57db88cd44288eb5d3592e0e995beb", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/pilot-composition-root.ts", "apps/api/src/staff-erp-transport.ts", "apps/api/src/staff-identity-http.ts", "apps/api/src/staff-identity.ts", "apps/api/src/staff-names.ts", "apps/api/src/staff-protocol.ts", "apps/web/src/app-server.ts", "apps/web/src/customize-screen.ts", "apps/web/src/staff-names-screen.ts", "apps/web/src/surface-runtime.ts", "package.json", "packages/postgres-provider/src/account-link-read-model.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/STAFF-PICKERS-1.expected-red.json", "test/helpers/reachability-producers.ts", "test/postgres/staff-names.test.ts", "test/postgres/staff-pickers-browser.test.ts", "test/postgres/staff-signin.test.ts", "test/unit/staff-names.test.ts"], "symbols": [{"path": "apps/api/src/staff-names.ts", "name": "sealName"}, {"path": "apps/api/src/staff-names.ts", "name": "openName"}, {"path": "apps/api/src/staff-names.ts", "name": "nameWords"}, {"path": "packages/postgres-provider/src/account-link-read-model.ts", "name": "accountLinkStates"}, {"path": "apps/web/src/customize-screen.ts", "name": "renderStaffNames"}]}
```
