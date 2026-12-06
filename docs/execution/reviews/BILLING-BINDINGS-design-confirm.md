# BILLING-BINDINGS design confirm (Mythos, 2026-12-06)

```
VERDICT: BUILD
Confirming read of ba2a980d7 (amendment round 1) against c29c81b78 and origin/main 034651109. DN = docs/design-notes/BILLING-BINDINGS.md. Slice 1a can be chartered; three small charter notes at the end, none blocking.

FINDINGS
F1  CLOSED — DN §1.1 (two fields only; who numbers lines: nobody in 1a), §1.2 item 2, §3.1 step 6, R12, §16.8. Checked on main that two fields are enough: besides Name and Line number, the only required things on a Customize-built invoice are ones Generate writes (currency, state, customer link, line-to-invoice link, and "Tax code" on a taxed type: apply/document-tax.ts:107, compiler/billing.ts:515-520). Tax total, exemption fields and the posting role field are optional.
F2  CLOSED — §3.1 step 2, R3, §5.2 (rebind questions listed), A10 dropped in §14, §16.11.
F3  CLOSED — §7 (all-permission roles hold the actions at activation; listed roles never), §3.2 preview names them, slice 2b in §13.
F4  CLOSED — §1 table, §1.2 item 1, §7.1, A14.
F5  CLOSED — §9 dependency, §13 (1a / 1b, A5 gates 1b); packet record says "once BOOKING-SLOT lands".
F6  CLOSED — §14 A1 (reuse _read as the quote grant) and A8 (text customer with drafts). A13 stays without a control, reason stated.
F7  CLOSED — §3.3, R14.
F8  CLOSED — §3.1 steps 4-5, §3.4; automatic permission bindings noted under the §1 table.
F9  CLOSED — §3.2 preview, A7 asserts it; §11 and §13 tie the drafter exception to slice 2 being chartered with 1a.
F10 CLOSED — §1 terms-field row, §1.2 item 3, R17, §16.9.
F11 CLOSED — §12 (fees vs goods, separate invoices, R2 excludes the first-party sales order, what waits for 1b).
F12 CLOSED — §15, the four doors the read listed.

RULINGS
Q-A HONOURED — §0, §1.1, R12.
Q-B HONOURED — §0, §7, §3.2, slice 2b "before staff use".
Q-C HONOURED — §7.1: publish, override, assign and Generate all need a person.
Q-D HONOURED — R3, §5.2, A10 dropped, "rebind design" row in §13.
Q-E HONOURED — §13, §9.
DN Q3/Q6/Q7 — §16 items 3, 6, 7 as ruled.

CITATIONS THE LANE SAYS I GOT WRONG (checked on main; the lane is right each time)
- F10 premise: I was wrong. role-binding-fixture.ts:175-178 also widens the proposal field to 4000, so A1 was not unequal for my reason. The fix still stands.
- F8 premise: I was wrong to say "exactly one place": candidate.ts:23 imports the compiler package. (I did not open release-envelope.ts or sandbox-worker.ts.) The move still stands.
- F4 exposure: smaller than I said. risk.ts:66-71 already makes every tier-o1 action ask for a person's OK. humanRequired still adds the runtime's own grant (session.ts:2398-2403), so Q-C is correctly applied.
- Assistant approval ("could not verify" before): as the lane says (tools.ts:144; customize-screen.ts:546-559).
- Line drift in the drafts fixture: confirmed (widening 131-133, relaxation loop about 135-146).

NEW BLOCKERS FOR SLICE 1a: none. I checked the likeliest one: moving the fixtures to humanRequired does not break existing billing tests, because the test world issues the grant itself (test/agent/agent-world.ts:207-214), and screens already show a confirm step for such actions (apps/web/src/surface-runtime.ts:2901-2902).

CHARTER NOTES (small; for the 1a charter, no new design round)
1. A7 says "one case per row R1-R18", but three rows cannot be reached in 1a: R6 and R7 belong to 1b, and R14 never fires because R3 (step 2) refuses a bound plan first. Fix: A7 covers the reachable rows; R6/R7 move to 1b; R14 gets a case only if its check runs before R3.
2. The preview's "who can use them" list needs staff roles; render.ts does not read them today and the role-binding fixture deletes staffRoles. Fix: the charter names passing the roles to the renderer, and A7 uses a release that has roles.
3. §1.1 relaxes two fields on an invoice type that may already be live. Fix: one 1a test binds onto an already-activated invoice type and activates, so "the planner accepts it" is shown, not assumed.

COULD NOT VERIFY
- Whether the storage planner accepts required -> optional on a live field (note 3); found no rule either way; nothing was run (no pnpm).
- §8 races, §5.3 rollback, §10 running-charge read and the rung numbers: unchanged from the first read, still not checked against runtime code.
- render.ts:199-263 and module-runtime-interpreter.ts:2073 line numbers; ADR-0066/0087; the audit branches; whether the renderer's input type carries staff roles (searched render.ts only).
```

Orchestrator: VERDICT BUILD accepted. Charter notes 1-3 are binding on the slice 1a build.
