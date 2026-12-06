# BILLING-BINDINGS-DESIGN — the G2 Customize member that wires a rate plan is designed

Status: AMENDED
Design only, no product code · tier: none (docs) · Critical paths touched: none · stops: none.
Base `origin/main` `ec5e1a62`; amendment round 1 verified against `origin/main` `034651109`.
Design note: `docs/design-notes/BILLING-BINDINGS.md`. Read: `docs/execution/reviews/BILLING-BINDINGS-design-read.md`.

## Summary
One closed member, `bindRatePlan` (plan, billed type, customer/currency/start/end roles, source
`agreedInterval` in 1a, `bookingPossession` in 1b, optional `timing`, optional `drafts{documentType, lines}`),
with every query/operation/permission ID derived and recorded once (`ids`). It writes what `bindPlan` and the
Generate block write once the three fixture edits of note §1.2 land; byte equality is the oracle. The compiler
binder stays the authority. No new billing reader rung; the running-charge column (slice 3) takes one surface rung.

## Claims
1. S17, S18 and S22 are one member: the compiler refuses a quote or Generate without the full binding (§2.2).
2. A member-built plan compiles to the edited fixtures' bytes (§1, §1.2; A1, A3).
3. One binding per record type and per plan id; a second is refused; rebinding is its own later design (§5.2).
4. At activation only all-permission roles can use the new actions, and the preview says so (§7, §3.2).
5. A person confirms publish/override/assign prices and Generate, also when the assistant proposes them (§7.1).
6. The member adds no lock and no write path; races resolve in existing Generate/Issue fences (§8).

## Slices
1a interval + drafts + recorder/replay (now, with 2) · 1b possession (after BOOKING-SLOT; A5 gate) ·
2 drafter + catalog · 2b "who can" picker (before staff use) · 3 running charge · 4 line plans/meters ·
5 unbind · rebind design. Acceptance A1-A14 (A10 dropped): §14.

## Amendment round 1 (read F1-F12, rulings Q-A..Q-E)
- F1 / Q-A: name + line number relaxed on the drafts document type only; who numbers supplied lines; R12 for
  the rest → note §1.1, §1.2 item 2, §3.1 step 6, R12, §16.8.
- F2 / Q-D: second binding refused (R3, §3.1 step 2); A10 dropped; rebind design's questions → §5.2, §14, §16.11.
- F3 / Q-B: plain grant truth (all-permission vs listed roles); "who can" picker = slice 2b → §7, §3.2, §13.
- F4 / Q-C: `humanRequired` on publish/override/assign/Generate; assistant-approval paragraph; fixtures →
  §1 table, §1.2 item 1, §7.1, A14.
- F5 / Q-E: slice 1a / 1b split; A5 gates 1b; walkthrough bills possession once BOOKING-SLOT lands → §9, §13.
- F6: A1 control = reuse `_read` as quote grant (compiler refuses); A8 control = text customer with drafts → §14.
- F7: timing allowed only while the plan version is unbound → §3.3, R14.
- F8: `draftLinesProblem` moves to canonical-model beside `bindOpenItems`; provider via `serviceUseProvider`;
  `permissionBindings` step removed (automatic) → §1, §3.1 steps 4-5, §3.4.
- F9: preview text in `render.ts` + A7 check; drafter exception only with slice 2 chartered with 1a → §3.2, §11, §13.
- F10: terms field created at 4000, shorter existing field refused (R17); fixtures stop hand-widening → §1, §1.2 item 3.
- F11: honest five-business table (fees vs goods, R2 excludes first-party sales order, 1b needs) → §12.
- F12: One-way doors section → §15. DN Q3/Q6/Q7 agreed → §16.

## Citation check (origin/main 034651109)
- Verified as cited: compiler/billing.ts:87, 233-235, 250-253, 266, 363-390, 428; billing-generate.ts:195-198,
  370-373; apply/rate-plan.ts:15-21; billing-normalization.ts:51-56; terms.ts:17-22; schemas.ts:3601-3613;
  builder.ts:443-449; open-item-role.ts:173, 443-449; apply.ts:220-233; constants.ts:230 (= 84).
- Path shorthand: `record-type.ts:74` and `line-table.ts:132` are `packages/customization/src/apply/…`;
  `booking.ts:1015` is `packages/canonical-model/src/booking.ts`.
- Line drift: the drafts fixture relaxes at `billing-drafts-fixture.ts:134-147` and widens at `:131-133`
  (read: 128-139 and 122-125).
- F10 premise wrong: the role-binding fixture also widens to 4000 (`role-binding-fixture.ts:175-178`), so A1
  is not unequal for the stated reason. The real gap: both fixtures author a default-length field and widen
  by hand, which no member can do. The ruling's fix (create at 4000, refuse shorter, edit fixtures) still applies.
- F8 premise partly wrong: customization imports `@north-star/compiler` in candidate.ts, release-envelope.ts and
  sandbox-worker.ts; upgrade-replay.ts:13 is the only relative import into `compiler/src`. The move still applies.
- F4 exposure smaller than stated: `operations-agent/src/risk.ts:66-71` classes every tier-o1 operation as
  "needs your OK", so the assistant already asks. Q-C applied anyway: `humanRequired` adds the runtime's
  confirmation grant (`session.ts:2398-2403`) so the rule does not rest on the risk classifier.
- Read's "could not verify" closed: the assistant cannot approve or activate a Customize change
  (`tools.ts:144`; approve/activate called only from customize-screen.ts:547-559, the CLI and boot seed).

## Decisions
- One member, not four (§2.2). - IDs recorded at save, never authored (§2.3). - Running charge is a
  `saveListView` column kind (§10). - Line numbers on supplied lines: Generate writes none; not changed here (§1.1).

## Dependencies
- 1b needs a TRACKED slot from BOOKING-SLOT (`booking-class.ts:327` writes `scheduled`).
- `packet/RENTAL-INVOICE-JOURNEY-1` is not on the remote; A5 is the composition proof; a Generate defect is STOP (c).

## Gates
Docs-only: `scripts/check-records.sh` (build mode; pre-existing X42-S2 reports are not this packet's).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47622448008

## Test it yourself
Read note §0, §12 and §15: what the owner can bill today, what waits for 1b, and the one-way doors.
