# BOOKING-SLOT design confirm (Mythos, 2026-12-06)

```
VERDICT: BUILD
Confirming read of origin/packet/BOOKING-SLOT-DESIGN 561cb7594 (its diff from a803d7112; "DN" = docs/design-notes/BOOKING-SLOT.md) against origin/main 034651109. Slice 1 may start. One text fix to DN §11.3 is owed (Q2 below); it does not block slice 1 and can ride in its first commit.

FINDINGS
 F1 CLOSED  §3.1 (resource member writes nothing), §3.2 (first slot mints permission and query), §6 last paragraph, C15. Checked: booking.ts:773-800.
 F2 CLOSED  §9 slices 1 and 3 freeze goldens in their first commit; §10 ID maps; §9 fixture users. Checked against booking-rule-fixture.ts:122-203: the map is complete and `label` is the only added key.
 F3 CLOSED  §3.2 ("never writes resourceBlocks"), §3.3 item 1, C4, C14. Checked: booking-rules.ts:349-361, 499-505.
 F4 CLOSED  §5 "One retirement rule"; view-source refusal in §3.5 and §4; C6 control, C18.
 F5 CLOSED  §3 "ID stem"; §3.6 says plainly it cannot limit booking to Workers; C16.
 F6 CLOSED  §5 Rollback, C1, C7. Checked: 0126_booking_exact_sets.sql:242.
 F7 CLOSED  §4 (one sentence per cause, three registrations), §7.1 (preview sentences, named test), E3.
 F8 CLOSED  §8 both paragraphs; E1, E2. Checked: risk.ts:66-71, session.ts:2398-2405.
 F9 CLOSED  §11 items 1-5.
 F10 CLOSED §10 C17 and the C3 slice-1 control; §9 "test D merges first"; §6 constant names, numbers provisional.

RULINGS
 Q1 HONOURED §7, C2.  Q3 HONOURED §7, §7.1.  Q4 HONOURED §11.1, C9.  Q5 HONOURED §11.2.
 Q6 HONOURED §8, E2.  Q7 HONOURED §3.6, C16.  Q2 HONOURED §11.3, with the gap below.

Q2 CAVEAT (§11.3): sound for keeping the unit, incomplete for the lapse.
 - Sound: a confirmed booking has no deadline; only a hold expires. The sweeper touches a confirmed booking only once its booked period has ended (current definition 0088_booking_class_reservation.sql:395-419; DN cites the older 0059:98-99, same rule).
 - Who cancels a quote that simply lapses: today a person must remember. I found no path that does it without one.
   * Booking refuses every workflow-channel command that carries no verified person's grant (booking-capability-executor.ts:257-273). A workflow can only put the Cancel in front of a person (workflow-sdk.ts requestApproval, :98-100, :244-260).
   * The sweeper only expires holds and closes confirmed bookings at period end; it never cancels (0059:391-400).
   * Nothing fires when a quote's date passes: per X42-RUNNER-ON.md:8-27, date triggers are unmerged (branch packet/X4-DATE-TRIGGERS) and the workflow scheduler starts only in the local demo. I took this from that note, not from code.
   * The customer-link decision is no help: its design bars a decision move bound to a workflow or other downstream action (X14-CUSTOMER-LINKS.md:27), and I found no decision code in customer-link.ts on main.
 - If nobody cancels: the unit stays unavailable for the whole quoted period, then the sweeper records the booking as completed (scheduled) or no-show (tracked). That is a wrong history line for a rental that never happened.
 - Owed: (1) two sentences in §11.3 saying exactly that, so the owner accepts it knowingly; (2) a follow-on packet, after X4 date triggers and the runner are on: when the quote's valid-until date passes, a workflow asks a person to approve the Cancel. That keeps Q6 (Cancel always needs a person's yes) and removes the remembering.

CITATIONS THE LANE CORRECTED: all are right.
 - 0090:492 is superseded; booking_apply is last defined in 0126 (:2) with the same mapping at :242. dispatch-definition.ts has the pool slot at :26 and the pool operation at :245-256; my :25 and :251-261 were off.
 - dispatch-exact-set-serving.test.ts:93 is a local set-hold ID, so my read wrongly listed it as a fixture user; build-eval-booking-rules.test.ts and booking-rule-eval.ts:60 were missing from my read. A block is written on one anchor (booking-rules.ts:355), so "do not copy" is sufficient.

NEW BLOCKERS: none. The removed lines in the diff drop nothing that a finding or ruling did not ask to drop.

CHARTER NOTES FOR SLICE 1
 1. Test D is still only on origin/audit/rental-customize. Merge it first, as §9 says.
 2. The golden freeze is its own first commit, taken from unmodified main. A1 compares with the golden only.
 3. Before the screen walkthrough, prove an administrator can grant the minted "See Equipment availability" permission. If no grant path exists, stop and report; do not write a new grant writer inside this slice.
 4. Say whether slot retirement ships in slice 1 (C6 and C9 carry no slice tag). If it does, write C6 early: it is the first proof that the compiler admits one slot with Hold and Confirm retired and Cancel active.
 5. Renaming holdId changes the eligibility targets in RE01/RE02, so stored revisions in customization-upgrade.test.ts and build-eval-booking-rules.test.ts will move. Expected; update them in the same commit.

COULD NOT VERIFY
 - That the compiler admits a retired slot with mixed lifecycles (note 4). Nothing was run: no tests, no compile, no pnpm.
 - The grant path for minted permissions, and that party is offered as a resource (both still open, as the packet record says).
 - catalog.ts:353-356, X17-DISPATCH.md:56 and the apply/shared.ts, apply.ts and authoring-rules.ts line ranges in §3-§4 were not re-read. Slices 2-5 were not re-read in depth.
 - Whether a scheduled booking the sweeper marks completed bills anything, and whether the unmerged X4/X42 branches would deliver the lapse workflow as described.
```

Orchestrator: VERDICT BUILD accepted. Charter notes 1-5 are binding on slice 1. Q2 lapse gap: slice 1 adds the two §11.3 sentences (until date triggers land, a person must cancel a lapsed quote's booking; otherwise the unit stays unavailable and the sweeper records completed/no-show). Owed follow-on packet QUOTE-LAPSE-CANCEL after X4 date triggers and the runner: on valid-until, a workflow asks a person to approve the Cancel.

## Owner ruling 2026-12-06 (after the confirm) — quotes never touch inventory
"Quotes should not impact inventory at all, or place holds; only once a contract is made should inventory be booked to go out or come back in." §11.3 is rewritten accordingly: a quote may read availability only; Hold/Confirm happen at the contract state; QUOTE-LAPSE-CANCEL is dropped. Every slice (and any walkthrough script, test or preview text) must follow this: no quote-state booking operation, no stock movement before the contracted state.

## Owner clarification 2026-12-06 — each business decides
"As long as each business can decide for itself, that's it." The quote rule above is the rental walkthrough's configuration, not a platform guardrail. The members must let an owner put booking actions on whichever lifecycle states they choose (quote-stage tentative holds stay possible for businesses that want them), and support both named-unit slots and type/class reservation. No compiler refusal of quote-state booking.
