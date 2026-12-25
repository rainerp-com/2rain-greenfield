# TASKS-SURVIVE-2 — a confirmation page survives a restart or a second server

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50639313586

Branch `packet/TASKS-SURVIVE-2` from `a09b572f1` merged with `origin/claude/batch-246b` @ `8e8f0bb07`. Critical (confirmation authority, migration 0204, login grants). Design: `TASKS-SURVIVE-DESIGN-1` with its review's 16 amended rulings (they win). Slices S2a (commit `a51102e1b`) and S2b (commit `1669d6c37`) only, then controls and gate pins; S0, S1, S3-S5 are other lanes or later.

## Logins first (the STOP question), settled: no stop

The staff ERP is given the approval issuer login when the deployment sets it: `apps/api/src/staff-services.ts:14` passes `STAFF_APPROVAL_DATABASE_URL` to the ERP child, `staff-main.ts:357` hands it on, `pilot-composition-root.ts:81` opens it as `north_star_approval_issuer`. Without it no invoice, stock, journal or booking can be confirmed today (each executor refuses `approvalRequired`), so a working deployment already has it. `staff-signin.md:22` ("only the runtime login") was out of date; fixed. Issuing is refused at start without that login.

## What exists, what was missing, what this builds

- Today: one HMAC key per process (`semantic-operation-gateway.ts`, `#confirmationKey`); a page confirmed on another process or after a restart answers "Confirmation expired".
- Built, S2a (accept): migration 0204 `platform.confirmation_grants` keyed by sha256 of a `g2.` token; `confirmation_grant_issue` executable only by `north_star_approval_issuer`; `confirmation_grant_read` only by `north_star_runtime`, returning a row only for its tenant, environment, person and live staff session, unexpired by the database clock (60 min); `confirmation_grant_sweep` only by `north_star_workflow_worker` (a day after expiry, 500 a batch, SKIP LOCKED, count only). No role has a table privilege. `log_parameter_max_length(_on_error)=0` on the runtime and issuer logins. The gateway reads a `g2.` row once per request (`resolveConfirmationGrant`) and every executor's and the linked-step runner's synchronous verify reads those claims for the same view: no second read, executors unchanged. The row's `single_use_id` is today's `grantId`, so attest and consume functions are untouched (ruling 3). Pages that read a grant before the gateway (reviewed Issue input, payment apply and unapply) resolve it first. Approval pool 2 → 4 connections.
- Built, S2b (issue, off by default): `confirmationGrantRows: 'issue'` (staff `STAFF_CONFIRMATION_GRANTS=issue`) makes `renderConfirmationGrant` write every rendered grant as a row: the ordinary confirm, line fill, exact set, payment apply and unapply (`surface-runtime.ts`, minimal edits in payment code), board move (`board.ts`), the gateway's Issue and linked-move reviews. A failed write refuses the review; there is no fallback. Grants made and used inside one request stay in memory.
- Follow-ups (listed, not built): the staff worker does not run the sweep yet (only the demo workflow scheduler does), so stored rows stay until it does; S0 wording "This review has expired. Review again." with typed values (an expired page today answers 422 "Confirmation expired"); S1 Task journal; S4 universal single use.

## Decisions (one line each)

- Cap 500 live grants a person, not 50: 50 an hour would refuse a clerk's 51st invoice review.
- The hard-delete architecture rule gets one scoped exemption for the grant sweep statement, as login transactions have; grant rows are session state, not business data.
- `renderConfirmationGrant` re-verifies the HMAC it just issued and writes its claims; issuing stays one code path.
- Company is bound through the target record and revision (no separate column), as today.
- Two migration controls (a GRANT, an ALTER ROLE) pinned in `expected-red-live-target.test.ts`; nothing later redefines them.

## Proofs (sandbox PostgreSQL 16, real processes)

- `confirmation-grant-rows.test.ts` (6 pass): runtime cannot issue (42501), issuer can; no role reads the table; another person, tenant or environment, an unknown token, a session-bound row without its live session, and an expired row read nothing; the sweep is the worker's and removes only rows a day past expiry; an oversized and a refused issue leave no typed value in the server log (`log_statement=all`) or the error.
- `confirmation-grant-survive.test.ts` (7 pass), order-entry, in-process A (accept) plus two spawned servers: a page drawn with issuing on carries only `g2.` grants and is confirmed on another server; survives SIGKILL and restart; a lost reply pressed again on A, on another server and after a restart answers "Archive complete" from the receipt, revision 2, one receipt; another person, record, revision and a moved fence are refused, nothing written; an expired row is refused and a fresh review works; an accept-only server confirms its own process page and a stored page.
- `confirmation-grant-stock.test.ts` (6 pass): Take from stock and Receive stock reviewed with a stored grant, posted on a second runtime, pressed again there, on the first and on a fresh runtime: one movement (−2 / +2), one consumed attestation; another person refused with "confirmation grant is expired or unknown".
- Controls `test/evidence/TASKS-SURVIVE-2.expected-red.json`, 6 entries, all reproduced red and restored by `expected-red.mjs run`: (i) runtime login granted the issue function; (ii) principal compare dropped; (iii) session compare dropped; (iv) expiry dropped; (v) issuer log-parameter setting dropped; (vii) a rendered grant left as a process token (6 subtests die). A seventh (single-use id replaced per read) stayed green: stock posting is guarded by the terminal source index and the receipt, so it was dropped and claims nothing.
- `tasks-survive-today.test.ts` (6 pass) is unchanged on purpose: issuing is off by default, so cases a and b still describe deploy 1; the flipped cases a and b are `confirmation-grant-survive.test.ts` with issuing on. Case c is S1 (TASKS-SURVIVE-1).

## Rollout (ruling 13)

Deploy 1: every server with the setting unset: accepts `g2.`, still issues process tokens, so it behaves as today. Deploy 2: set `issue`. Old and new mixed in deploy 2: stored pages are accepted everywhere; a deploy-1 server's own process page still confirms only on that server, as today. Rollback past S2a: each open stored page is refused once. Signing out and in expires open stored pages.

## Not verified

- A real staff (passkey) session issuing and reading a row: only the refusal of a dead session ran. Run a staff browser check before setting `issue` in a staff deployment.
- Issue (bill, invoice), payment apply and unapply across servers: not run (no demo door); payment apply's second deliberate application after a lost reply (design hazard) is unchanged and not run.
- Booking doors and linked steps with a stored grant: by reading (same verify path).
- Node 22.23.5 ran, not the 22.22.2 pin. No CI ran. Architecture suite: 382 of 391 pass in the sandbox; the 9 others are fake-Docker matrix and lease tests (two re-run on the base commit fail the same way), one collided with my own mutation run, and the hard-delete and live-target ones were fixed and re-run green.

## Test it yourself

1. Install PostgreSQL as in the lane brief; `mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker`.
2. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/confirmation-grant-survive.test.ts` (about 3 minutes). The `#` lines quote what the person sees: confirmed on another server; a foreign or expired page refused.
3. Same for `confirmation-grant-rows.test.ts` (seconds) and `confirmation-grant-stock.test.ts` (about 6 minutes).
4. In the app: start two servers on one database, one with `confirmationGrantRows: 'issue'`; open a party, press Archive on one, Confirm on the other: "Archive complete".
