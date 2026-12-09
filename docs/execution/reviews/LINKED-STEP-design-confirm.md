**BUILD WITH AMENDMENTS (A1–A9).** No redesign: the P1 mechanism holds on main. A1–A3 must be folded in before S1 starts; A4–A9 can ride with the build. A1 needs a one-line owner confirmation of what "same unit" means.

Read-only against `origin/main` `4588d4711`; nothing was run. Not re-read this session: `G:1752`, the bodies of `I:3999` and `I:5928`, `0090:727-740`, `lifecycle.ts:185,489`, `trust:418-431`, and the door lines at `board.ts:499`, `document-editor.ts:3094,3250`, `surface-composition.ts:3324`, `measure-page.ts:67` (located by search only).

## The five you asked about

- **P1 — unforgeable in substance, with one gap in how it is wired (A2).**
  - One grant writer remains: the issuer login (`0053:21-32`).
  - `booking_apply` matches the exact command, key, principal, release, fence, operation and channel (`0126:95-98`).
  - Only the gateway can mint a reviewed grant: the marker is a private symbol (`G:485`, `G:1032-1037`).
  - Workflow is refused twice (`W:303-320`, `G:1312` with a null grant). Import passes a null grant (`record-import-rehearsal.ts:204`).
  - Replay returns A's receipt (`trust:218-253`). A deadlock retry re-runs cleanly because attest is `ON CONFLICT DO NOTHING` and the consume rolled back.
- **P2 — resolved.** A raise rolls back A's UPDATE, the occurrence, the consume and the run row.
- **P3 — resolved.** I searched all of `apps/` and `packages/` on main: no grant-minting door beyond the ones the note lists. Every one goes through `issueConfirmationGrant`. Wording fix in A6.
- **P6 — mostly resolved.** No pre-lock of B, and the move takes no lock on a plain link target. One tree is missed (A7).
- **P7 — resolved.** The witness only calls the read-only review on verifier-created records, so it cannot hand anything over. One assertion is unreadable (A9).

## Already out counts as done

As written it can hide a mismatch. A1 closes it.

- **Race.** The already-out branch does not require the review to have said `alreadyOut` (§3.4, first bullet). If someone hands over between review and confirm, A completes as "already out" although the person read "this will mark it Out".
- **Different unit.** "Same unit" has nothing to compare against: the reviewed input carries no unit and A has none. A swap keeps the booking id and bumps the revision (`0059:430,457-461`). That branch never calls the engine, so nothing checks the reviewed revision. A can complete recording "handed over by Sam at 09:12" for #12 while #14 is out.
- **Different booking.** Safe only if the booking is re-derived, and the note does not say where `bookingId` comes from in the transaction. On main it is unique: one live booking per owner and role (`0126:43-48`, `0059:140-141`).

## Amendments

1. **A1 — pin already-out to the review.**
   - In both branches, require the outcome to equal the reviewed `expect`, and the booking id and revision to equal the reviewed ones; otherwise `linkedStep.stale` and re-review.
   - Define the booking as the live one in Y's role on B, re-derived in the transaction and compared, never sourced from the review.
   - Add a §5 row for "no booking in that role", and say whether a `noShow` booking is selectable (it is outside the live index).
   - Name the history row that supplies who and when (the `start` row).
   - Point control 5 at this compare.
2. **A2 — token carrier.** The module executor gets no token today (`G:1526-1555`, `G:1637-1643`), and `G:1312` discards the grant id.
   - Add §10 rows: pass the token, and inject the verifier and issuer pool into the serving interpreter only.
   - Attest only after the interpreter's own verify returns a grant id, as `E:261-273` does, with the human derived as in `E:267-271`.
   - Use the 11-argument attest (`0053:23-29`). The 13-argument form makes the consume raise (`0105:42-45`).
   - Build the command once and pass the same bytes to both calls.
3. **A3 — insertion point.** `I:5383` runs inside the module-role scope opened at `I:1901`, and `platform.booking_apply` is granted only to the runtime login (`0050:560`).
   - The step must run after that scope closes, in the same transaction. It cannot run "right after `transitionRecordState`".
   - That function returns nothing today, so the company from `I:6094` must be surfaced.
   - The occurrence is written inside it (`I:6122-6130`), so the order is UPDATE, occurrence, steps.
4. **A4 — retry after a refusal.** The step grant id is `v5(grantId, stepId)`, so the same token with a fresh key (`surface-runtime.ts:2839-2841`) hits `booking.approvalRequired`.
   - Derive the id from the request key too.
   - §3.8's "revision has moved" holds only if A committed. After a refusal, the same token and key can succeed later; that is acceptable, but state it and pin it in T13.
5. **A5 — Q7 on already-out.** That branch never checks Hand over permission on B (`0126:82`), yet writes to B's history. Rule it either way and add a test; T14 covers only the hand-over path.
6. **A6 — doors wording.**
   - Once `requiresIssueReview` is true for the move, the page takes `surface-runtime.ts:2819-2863`, not `:2915`, and lands in `prepareIssueConfirmation`, which denies non-capability operations (`G:1005-1012`). Branch to the move review first.
   - The agent is intercepted at `session.ts:1535,1760-1770`, not `:2401`, and already has a review-then-grant path. Refuse channel AGENT in `prepareMoveReview` itself.
   - Check the other callers that flip: `board.ts:225`, `document-editor.ts:3582`, `surface-composition.ts:426`.
7. **A7 — P6 completion.** The engine locks the resource's ownership tree as well as B's (`0056:28-29`). Extend rule 5 to the resource type. T9's "never deadlock" should allow the detected-and-retried case (`request-context.ts:76-89`).
8. **A8 — sentences.**
   - `0126:81`, `:99`, `:106` and `:112` raise instead of returning `{refused}`; map those codes too.
   - Add a row for booked hours that have already ended. "Cannot be completed until they do" is false there.
9. **A9 — witness assertion.** No login can read `booking_approval_grants` (`0053:21`). Assert on booking history, or give the verifier a count.

## P and W status

| Item | Status |
| --- | --- |
| P1 | Resolved; A2, A4 |
| P2 | Resolved |
| P3 | Resolved; A6 |
| P4, P5 | Resolved (no `effectiveAt`, no `reason`; `0059:214-221`, `0126:207`) |
| P6 | Resolved except A7 |
| P7 | Resolved; A9 |
| P8 | Resolved; A8 |
| P9, P11, P12 | Resolved |
| P10 | Resolved; A5 |
| W1 | Main top is 0130 as stated; "0131–0133 taken" cannot be checked on main |
| W2, W4–W9 | Resolved |
| W3 | Partly; A3 |

## S1

S1 is minimal: confirmation moment only, unit/pool only, one step, no approval-declaring moves. It is buildable once A1–A3 are in the note. The module-write guard is measured from its own entry (`0062:422-424`), so A's earlier UPDATE does not trip it. Nothing in the amendments adds scope.
