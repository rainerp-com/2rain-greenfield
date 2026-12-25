# GENERATE-POOL-1 — people who press a confirmed action at one moment never wait for each other for ever

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51266147224
Branch `packet/GENERATE-POOL-1` from `packet/BATCH-256`, its tip `696149f3f` merged in. Critical by effect (Generate charges, approval). No migration, permission, grant, table, setting, dependency, pool size or AI exception. Stops: none.

## What existed, and what was wrong
- The staff server has ONE pool of **6** runtime connections (`openStaffRuntimePool`, `pilot-composition-root.ts`) with no limit on the wait for one. The demo composition has 6 too.
- **Proved red, twice.** (1) Generate charges held a connection with its transaction open and read its quote on another: six presses on six records gave `6 waiting, 6 held`, an idle database, no end. (2) Not in the brief, found by the search: approving a release held the release lock on one of the two admin connections and asked the same pool again; a second approver, queued on that lock, held the other one.
- (2) concerns `openCustomizationService` (demo and local). The staff worker approves one at a time and bounds its lock wait to 30 s.

## What was built
- `readsOnHeldConnection` (`request-context.ts`): the reads of Generate's review run on the connection Generate holds, one after another, same person, tenant and row security, the session checked again before each. Each read is a savepoint that is **rolled back** when it ends, so its row locks, role and settings end with it, as they did in a transaction of its own, and the order in which locks are taken does not change.
- `withTrustedRequestCheck`: the same for the check of the unit's use, which locks rows while it looks.
- **A bounded wait for a second trusted transaction:** a request that holds a connection of a pool in a transaction opened through `request-context.ts` waits 5 s for a second one asked for the same way (a raw `pool.connect()` or `pool.query()` is neither counted nor limited; none is nested today), then: "Many people are saving at once. Nothing was changed. Try again." The first connection of a request is waited for as before: a limit there could end an action after one of its steps was saved, and the sentence would be untrue.
- Approval: the two checks run on the connection that holds the lock; the verifier's transactions run on it too, one after another (`lockedConnectionAsPool`).
- **The guard:** `onPoolOfOne(what, action)` in `test/helpers/pool-of-one.ts` runs an action while the runtime login has ONE connection; `pressedTogether` presses several at one moment. A standstill is named and then resolved, so the test ends.

## The class: every path that opens a transaction
Found by (a) a scan of the syntax tree for a pool, gateway or policy call inside a transaction body, and (b) a recorder on `pg.Pool` that logged each request made while the same flow held a connection, over 48 PostgreSQL files. "At once" is what one press holds at one moment.

| Path | At once | Safe | Why |
|---|---|---|---|
| Generate charges, its preview | was 2, now 1 | fixed | reads run on the held connection; since BATCH-257 the live decisions of an AI employee and of a standing authority too |
| Generate, record with a clocked-hours total | 2 | bounded | hours are added up in one snapshot, which that transaction cannot give |
| Approve or prepare a release (admin pool) | was 2, now 1 | fixed | checks run on the lock's connection |
| Save a design on the staff server (pool of 3) | 2 | yes | one at a time in the process; the lock wait ends after 10 s |
| Prepare storage, go live, staff worker | 1 of each pool | yes | the release lock lets one through; pools are asked in one order |
| Issue, void, apply, unapply, credit, deposit | 1 | yes | each step ends before the next begins |
| Release and void a held deposit in one step | 1 + 1 approval | yes | joined on one connection (`commitConfirmedSteps`) |
| Post stock, receive, ship, send back, count, transfer | 1, a return + 1 approval | yes | the attestation is one statement on another pool, which never asks for a runtime connection |
| Hold, confirm, hand over, take back, custody | 1 | yes | review, attest and act are separate transactions |
| Take from stock on a line, line holds | 1 | yes | as above |
| Bill time, bill lines, raise a document | 1 | yes | plan read first, then one transaction |
| Create, edit, move, fill lines, linked moves | 1 | yes | permission is decided on the held connection (HELD-SESSION-2) |
| Ledger: post, close, recognize, two companies | 1 | yes | one transaction each |
| Attachments, clock, work log | 1 | yes | decided on the held connection |
| Import of a file | 1 + 1 approval | yes | rows are joined on one connection; the attestation as above |
| Workflow worker, sweeps, schedules | 1, a remedy 1 + 1 worker | yes | their own pools, always asked for in one order (runtime, then worker: `withRemedyAuthority`); the workflow pools give up after 5 s |
| A page, and entering a request | 1; entry 2 side by side | yes | the two entry reads do not wait for each other |
| A refused read (audit row) | 1 + 1 evidence | yes | its own pool of 2, which never asks for a runtime connection |

## Controls (`test/evidence/GENERATE-POOL-1.expected-red.json`, 5, each run red and restored here)
`gp1-second-connection`, `gp1-wait-without-end`, `gp1-ended-session-drafts` (silent: 210.00 drafted for an ended session), `gp1-read-keeps-its-locks`, `gp1-approval-asks-elsewhere`. Also red and restored: `hs2-wait-for-itself`, beside a line that moved. For the orchestrator: the other controls on the changed files (`HELD-SESSION-2`, `BILLING-FOLLOWUPS-1`, `BILLING-MANY-1`, `BATCH-251L`); all still name live text.

## Gates (Node 22.22.2, sandbox PostgreSQL 16, zone data `zone-data/icu`)
- PostgreSQL on the merged tip, 16 files, 137 passed, 0 failed: `generate-pool`, `approve-together`, `pool-of-one` (new, 11), `billing-drafts`, `billing-binding-possession`, `billing-many-possession`, `billing-many-bindings`, `billing-binding-rollback`, `charge-so-far-possession`, `time-billing`, `docgen-bill`, `document-stock-issue`, `supplier-return`, `held-session`, `staff-signin`, `staff-deposit-settlement`.
- The recorder's 48 files: 46 passed. `staff-deposit-settlement` failed before the merge of the newer base, which corrects that test, and passes after it. `inventory-stock-counts` was cut off by the recorder's own 25 minutes, its ten finished tests green; not run again to the end.
- `onPoolOfOne` runs: Generate (plain and by possession), issue, void, hold, confirm, hand over, bill time, bill lines, receive, send back, post stock, order, reserve, ship, invoice, payment.
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, `pack-postgres-shards --check`, `expected-red validate`; unit and architecture files of the touched parts: 186 of 187, before the merge 195 of 199. The failures call `docker ps`, which this sandbox has not.
- The controls ran before the base was merged; the lines they change did not move.

## Not verified
- Full CI. Six people in six browsers on a running staff server: the presses go through the real operation gateway, demo and signed-in, on a pool of the staff server's size.
- Generate on a record with a clocked-hours total was not run on a full pool; its wait was tested at the function both share.
- The attestation row of the table (another pool) is by reading and by the recorder, not by a crowd test.

## Listed, not done
- Six people billing records with clocked hours at one moment may each read "Many people are saving at once" and press again. To end that, the total must be read in one statement.
- The first wait for a connection still has no limit: if every connection is in long work, a page waits. No circle, so it ends.
- `onPoolOfOne` guards the actions named in Gates; custody, linked steps and the ledger were only recorded.

## Join notes
- **BILL-AT-CAP-1** adds a second `withinHeldStaffSession(r.context, …)` around `reviewChargeBinding`: make it `readsOnHeldConnection(ctx.pool, r.context, client, …)`, or the second connection is back. **RATE-START-1** conflicts in the same lines: keep this wrapper.
- **BOOKED-STAGES-1**: `issuedStartOf` moves; its read needs no change.
- **GREEN-TAG-1** lends the other way: a kernel that WRITES uses the host's connection and its savepoint is kept (`writerConnection`); here a READ's savepoint is rolled back. Keep both. Its `refuseWaitForItself` unwraps a lent client: keep that inside the renamed loop (`openTransactions`, was `staffWrites`), and keep `held.session &&`.

## Test it yourself
1. `node --import tsx --test test/postgres/generate-pool.test.ts` (about 90 s): six presses at once, on different records and by six sessions, all finish; the six save-twice requests end after 5 s.
2. `approve-together` and `pool-of-one` in `test/postgres/` (2 minutes each).
3. To see the fault, undo it: in `billing-generate.ts` put `{} as Pool` for `ctx.pool` in `readsOnHeldConnection(...)` and run step 1.
