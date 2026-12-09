# LINKED-STEP — design read (Mythos, read-only)

**Verdict: BUILD WITH AMENDMENTS — not buildable as written.** The block, the all-or-nothing rule and the reviewed binding hold up, but the grant mechanism in §3.4–3.5 rests on two facts that are false on main. Amendment P1 replaces it and deserves a confirm read before S1 starts.

Read-only against main `4588d4711`; nothing was run. `I`/`G`/`E` as in the note, `W` = `workflow-gateway.ts`. Not checked: the LINK-SET-LATER branch, the body of `companyScopedTargetColumn`, and the shard budget.

## Production amendments

- **P1. Do not add a second grant writer (§3.4–3.5).**
  - `0053:1-3,21` says the serving and module roles cannot create a grant; today only the separate issuer login attests (`E:266-289`).
  - §3.5(a) is false: workflow effects run the same interpreter on the same pool and role (`W:230-244`, `I:12212-12226`), so the "workflow never holds it" guard is TypeScript-only.
  - §3.5(c) is unimplementable: `withIdempotentTransaction` holds no key (`request-context.ts:71-90`), and the request key is only an advisory-lock hash (`postgres-trust-service.ts:418-431`).
  - "Approving human" is a caller argument.
  - Replacement: the reviewed array already carries Y's whole command, so attest it through the existing issuer and let `booking_apply` match it exactly (`0126:94-108`). That requires a `grantId` for moves with steps, which transitions do not get today (`G:690-696`). `linked_step_runs` then stays as an audit join only.
- **P2. A refusal of Y does not raise.** `booking_apply` returns `{refused}` (`0126:242-244`; `booking.tryAgain` at `0062:426-428`) after spending the grant (`0126:106-108`). §5 says it raises. The step must raise on `refused`, or A commits with the unit not out. Control 4 must mutate exactly this.
- **P3. The review gate does not cover moves.**
  - Both checks sit under `isRegisteredCapabilityOperation` (`G:493-508`, `G:677-684`), and `prepareIssueConfirmation` needs a capability executor (`G:1005-1021`). A move review path is new machinery, not one more disjunct.
  - Put the refusal in `issueConfirmationGrant`, the one chokepoint.
  - Unlisted doors that mint ordinary move grants and need a designed redirect: `board.ts:499`, `document-editor.ts:3094,3250`, `surface-composition.ts:3324`, `surface-runtime.ts:2915`.
  - No AGENT door exists in apps on main, so T12 tests nothing real yet.
- **P4. The back-date reason is hollowed.** §2 makes the owner's default note Y's `reason`; §6 says the move's reason argument is. The engine only needs non-blank (`0059:221`), so boilerplate satisfies it on every back-dated hand-over. The note must never be `reason`.
- **P5. Time semantics.**
  - A future time is always refused (`0059:218`), not "later without a reason".
  - A previewed "14:05" passed as `effectiveAt` is a back-date at confirm time.
  - A class hand-over refuses any `effectiveAt` (`0126:207`).
  - The default must send no `effectiveAt`, and the line must say "recorded when you confirm".
- **P6. Lock order.**
  - §3.3 locks B's row before `booking_apply`, which locks diaries first and then B and its ancestors FOR UPDATE (`0126:63-74`, `0056:21-37`). That inverts against a manual Hand over, so T9's "never deadlock" fails.
  - Do not pre-lock B; let the engine check both revisions (`0126:112,218`).
  - Refuse at admission when B's type is an ancestor of A's (`0056:1-7`) and when two types step into each other.
- **P7. Release verification is missing from §10.** It invokes moves with ordinary grants (`release-verification-service.ts:3565-3576`, `:2608-2646`). A move with a step and Stop-on-empty will either throw or always refuse, which may block activation. Specify the witness, and that it never performs a real hand-over.
- **P8. Three causes share one code.** Already out, not confirmed and outside agreed hours all return `booking.invalidStart` (`0059:435`). §5's sentences need a state read. An early delivery (before booked hours) blocks Complete; the owner should be told.
- **P9. §7's `cause` has no home.** `booking_record_change` takes no such parameter (call at `0126:240`). Without it "recorded on both records" is untrue on B. Add it to §10 or drop the claim.
- **P10. Missed consumers and tests.**
  - `booking_apply_class` also consumes grants (`0090:727-740`). Restrict S1 admission to unit/pool `booking.fulfilment/v1`.
  - Add a test and control for a person lacking Hand over permission on B (`0126:82-84` enforces it; T1–T14 do not cover it).
  - Add a control that B's company equals the company A's UPDATE returned (`I:6093`).
- **P11. Token cap.** `reviewedInput` rides inside a grant token capped at 4096 (`G:769`). Keep `sentence` and labels out of it.
- **P12. Moves that also declare approval** (`I:4245-4268`) are not addressed. Refuse the combination in S1.

## Wording amendments

- **W1.** Base SHA is `4ad2a121a`, not `4ad2a12ee`. Main has `0130_contract_signatures.sql`, so the migration is 0131.
- **W2.** The live grant lookup is `0126:94-108`, not `0059:921-935`. The grant lookup precedes the receipt replay.
- **W3.** `I:4240-4262` is approval consumption before the UPDATE. The insertion point is after `transitionRecordState` (`I:6065-6131`).
- **W4.** `surface-runtime.ts:2507-2511` is label code. `previewLineFill` is at `:2493-2502`, and it mints a non-reviewed grant, so it is not a precedent.
- **W5.** PARTS-FROM-STOCK reviews the slip post and then performs the move (§4.4); no move carries a reviewed grant today. Drop "the review shows both lists".
- **W6.** §2 "no input can name B" contradicts §3.1: `linkedSteps` carries B's id and `closedArgumentKeys` must admit it (`G:1752`). Say "checked, never used as a source" and reword control 9.
- **W7.** "Refusal before any write" (§5) should read "rolls back"; A's UPDATE runs first.
- **W8.** Preview sentence: replace "a reason is needed for anything more than now".
- **W9.** Control 1 mutates a comparison the definer never had. Re-point it at the grant-input match.

## Silent-harm hunt

| Risk | Result |
| --- | --- |
| Hand-over without a person | Workflow is blocked at the gateway (`W:304-308,365`; `E:258-273`). The DB-level claim is false (P1). |
| Wrong record or company | The engine checks owner and resource company and permission (`0126:75-84`) but knows nothing of A; the A-to-B check is all new code (P10). |
| A completes, B fails | Yes, as written (P2). |
| Double-run on retry | Safe: A's receipt returns before any work (`postgres-trust-service.ts:218-253`), the booking receipt replays (`0126:101-105`), and a new key meets `invalidStart`. |
| Back-date bounds | The day bound holds; the reason does not (P4, P5). |
| Billing double-count | None: one leg per booking, and a second start is refused. `bookingPossession` binding is still owed (BOOKING-SLOT-2 Owed), so Q9 is premature. |
| Preview vs behaviour | Mismatches at P5, P9 and W8. |

## Slices and plan

- **S1 is not the smallest.** Drop the date-field time and the note-as-reason. BOOKING-SLOT-2 lists the earlier-time page field as owed and the route untested. S1 should be confirmation moment only, unit/pool only, no approval-declaring moves.
- **Tests and controls.** The plan is sound once P2, P7, P10 and W9 are folded in. Control 6 should target the grant door, since no definer remains.

## Owner questions

- **Q1, Q2, Q4, Q7, Q10:** the recommendations are right.
- **Q3 and Q6 are jointly wrong.** Keeping B's button and stopping on "already out" leaves a work order that can never complete once someone hands over manually. Give an escape: either "already out counts as done, shown and recorded" or a named way to unlink.
- **Q5:** confirmation moment only in S1.
- **Q8:** omit the quantity by default rather than sending the booked quantity (`0059:446` bounds it by what is out).
- **Q9:** defer until billing is bound to possession.
