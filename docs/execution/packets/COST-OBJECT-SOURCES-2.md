# COST-OBJECT-SOURCES-2 — Review follow-ups of parts on the job (built); labour cost behind a pay-rate permission (stopped)

Status: STOP (part A, labour cost: a read permission cannot be made explicit-only with the existing mechanism; part B built, gates green in lane, full CI rides the orchestrator batch)
Branch `packet/COST-OBJECT-SOURCES-2` from `origin/packet/COST-OBJECT-SOURCES-1` at `d6d76e79d`. Critical: posting (one migration, `db/migrations/0201_record_parts_put_back.sql`, next free number, provisional; it replaces one body, `north_star_internal.ledger_record_pl`, last defined in 0200). No table, index, grant, permission or role. One plain-language line in `inventory-posting-service.ts` (a Critical path; refusal map only). PostgreSQL shard postgres-140 (new, provisional; wired in `ci.yml`, `run-matrix.sh`, `package.json`, the reachability producers and the lock-observability expectation, as batch 245 did for 135-139).

## What exists, what is missing, what this slice builds (≤ 20 lines)
- Exists: clocked time, append-only (`platform.time_entry_revisions`, 0133:18-45: person, worker record, record clocked on, `work_day`, `seconds`; no work type, no rate). Hours reach a page only as a derived total and the Time list, gated by the block's own "See … time" read permission, which "all" roles hold (`customization/src/time-clock.ts:150-166`).
- Exists: explicit-only grants for operations only. `north_star_internal.staff_selected_grants` (latest 0197:244-286) builds its `explicit` set from (1) operations whose effect is a registered capability with a `platform.capability_engine_grants` row `binding='' AND explicit_only` and (2) Overbook bookings. ENGINE-GRANTS-EXPLICIT-1 (`5957062c5`, not in this branch) only flags more such capability rows.
- Missing for part A: any way to keep a query or record read permission out of `"all"`. A rate-read permission would go to every "all" role, the shipped Admin included (`packages/domain/src/app/builder.ts:451-455`), which breaks the brief's rule. Making it explicit-only needs a new source in that CTE (a migration redefining `staff_selected_grants`), the same change in its TypeScript mirrors (`canonical-model/src/capability-engine-grants.ts` `explicitOnlyPermissions`, `customization/src/learn-guide.ts` `staffRoleGrants`, the local demo filter in `composed-application-runtime.ts`), and a fix where `canonical-model/src/line-totals.ts:2646-2652` assumes `"all"` holds every read permission. That is role and grant code another lane owns (OWNER-SEAT-3), and the brief authorises only the permission itself. Stopped before writing any part A code.
- Built (part B): the review's M1, M2, L1, L2, L3, L5 and L6 (unused variable). L4 (index) not added: nothing measured in the lane shows a need.
- Follow-ups: part A as written, once the explicit-only mechanism takes read permissions (owner or orchestrator ruling on who widens `staff_selected_grants`); a bill or invoice line and a take on one record under test; a held put back under PostgreSQL.

## Part A stop, exactly
Which: the one new read permission for cost rates (and its write companion). Why: an explicit-only read permission has no source in `staff_selected_grants`' `explicit` set, so `selection='"all"'` grants it. No other existing mechanism withholds a permission from "all". The brief says to STOP in that case. Nothing of part A was written: no rate table, no permission, no panel lines. The ways-out list (reports, list CSV, sort and filter, formulas, templates, price rules, AI) was read and is in the session report, not built on.

## Claims (part B)
1. A take that was put back is not counted as a part left out; a held put back of a posted take is counted on its own and the panel says so (L1).
2. The coverage sentence lists parts as missing only when some are (zero-value take, link with nothing taken: nothing listed); a server before 0200 keeps the old wording (L2).
3. The put back's review sentence no longer depends on the current release: "reverse the original cost of sales exactly as it was posted, on the same record when the take recorded one" (L3).
4. A take whose record cannot carry its cost (`ledger.costObjectUnavailable`) is refused in a plain sentence that says to restore the record or ask for access; it never posts without its record. A held take released by a person who may not read the record is refused and stays held; released by one who may, it posts on the record (M1).
5. Lines that take stock with cost gain "Record part costs" through the same `declareLineStock` member (every recorded choice repeated, `costObjectLink` added). Only the issue binding changes; the form and the drafter share one catalog target (`adds: 'costObjectLink'`); the approval says slips already confirmed keep their posting (L5).
6. Parts and other cost on one record add up: a take (15.00) and a manual journal (7.00) give parts 15.00, other cost 7.00, cost 22.00 (M2).

## Controls (`test/evidence/COST-OBJECT-SOURCES-2.expected-red.json`)
`cos2-put-back-not-counted` → 1; `cos2-edit-only-link` → 5. Re-pointed to 0201 with the same mutation: `cos1-panel-once`, `cos1-panel-not-included` (original now `m.effect='issue'`), `jp1-report-ties`, `jp1-company`, `jp2-record-complete`, `jp2-record-ties`, `jp2-own-record`. Re-pointed to the new return sentence: `document-books-return-review`, `staff-books-direction`. RESULTS

## Gates (lane, Node 22.22.2, sandbox PostgreSQL 16 with fake docker)
GATES

## Test it yourself
```
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/stock-issue-cost-object.test.ts
node --import tsx --test test/unit/cost-object-sources-followups.test.ts
PATH=/tmp/fakebin:$PATH node test/helpers/expected-red.mjs run --manifest test/evidence/COST-OBJECT-SOURCES-2.expected-red.json
```
In plain terms. Build a "Job" with lines in Customize, mark Job as a cost object, and add "Lines take stock" with cost but leave the box unticked. Publish. Customize now offers "Review recording part costs in each Job's profit" for those lines. Approve it and take 6 parts worth 15.00 on a job: its "Profit and loss" shows Parts 15.00. Put them back: parts net to 0.00. In a company without stock accounting, take and put back: the page no longer says a part line has no cost. Make the cost of sales account inactive, take parts, reactivate it: the take is held, and the page says 1 part line has no cost here. When the hold is released, the cost lands on the job.

## Decisions (one line each)
1. Part A stopped, not worked around. Modelling rate reads as an operation, or flagging a capability row, would make an operation explicit-only, not a read permission. It would also leave every "all" query path open.
2. The review's archived-job scenario cannot happen: a record with taken stock cannot be archived ("record has active dependent records"; nobody archives a slip by hand). The test asserts that refusal and uses the reachable cause, a releaser without read on the record.
3. The hold release has no app route (only `north_star_internal.stock_release_hold`), so the plain sentence lives in the stock refusal map. Every TypeScript route that posts stock uses it, and the PostgreSQL case translates the release's real refusal through it.
4. L3 is solved with a sentence that is true either way, rather than a new definer function (and grant) to read the original entry from the module role.
5. L5 widens `declareLineStock` instead of adding a change kind. A member that repeats the recorded choices and adds the link is the edit; anything else is a second declaration, refused as before.
6. The stock-issue suite grew from 2 to 3 journeys (272 s local). Shard 119 would exceed the 480 s budget, so the file moved to a new shard, 140.
7. COST-OBJECT-SOURCES-1's line 26 now states each of its 12 controls' result (all red at `d6d76e79d`).

## Follow-ups (one line each)
- COST-OBJECT-SOURCES-2a: labour cost (part A) after the explicit-only mechanism takes read permissions; needs a ruling on which lane widens `staff_selected_grants` and its mirrors.
- A bill or invoice line and a take on one record under PostgreSQL. The owner-built bill fixture and the Builder line-stock fixture do not compose in one runtime today; a journal stands in.
- A held put back (`putBacksWaiting`) under PostgreSQL; unit-tested only.
- L4 index, if a measured panel read shows the movement scan matters.
