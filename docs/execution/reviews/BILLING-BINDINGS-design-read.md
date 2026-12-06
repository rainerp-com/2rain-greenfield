# BILLING-BINDINGS design read (Mythos, 2026-12-06)

```
VERDICT: PROCEED WITH AMENDMENTS
Read: design branch 0ba467a8 (docs/design-notes/BILLING-BINDINGS.md = "DN", packet record = "PR") against origin/main 03465110 (base ec5e1a62 + CI-only PR #195). Amend the note for F1-F4 before slice 1 is chartered; F5-F12 can be fixed in the slice charter.
Good: one member feeding the existing compiler binder, no new lock/writer/migration, Generate/Issue keep their fences and receipts, stored-company scope, replay with recorded IDs. Those claims match main (compiler/billing.ts:25-294, billing-generate.ts:232-262, 349-373).

FINDING 1 (blocker, checks b/f/h) — R12 refuses every invoice an owner can build, so "Generate charges" (S22) flips for nobody.
  DN:48-50, 190 (R12), 396 (Q8) vs main: record-type.ts:74 forces the first field of every Customize type required; line-table.ts:132 forces "Line number" required; compiler/billing.ts:363-390 refuses any required field Generate does not write; no patch kind changes presence (patch.ts:639-684). The fixture only passes because it hand-relaxes them (billing-drafts-fixture.ts:128-139).
  Scenario: owner builds Invoice + lines (audit S19-S21), binds with drafts -> "Generate cannot fill Name on Invoice; make it optional first" -> there is nothing to click. A3 (byte equality) and A5 (journey) cannot pass either.
  Amendment: the member relaxes the name and line-number fields (and only those) on the drafts document type, as declareOpenItemApplication already does for its own type (open-item-role.ts:443-449); R12 stays for owner-added required fields. Line number: say who numbers supplied lines. This is a money-document rule: owner question Q-A, not "writer decides".

FINDING 2 (blocker for §5.2/A10, checks a/b) — rebinding by "a new version of the same plan id" does not compile as written, and the fix touches price history.
  DN:144-145, 209-216, 369 vs main: stems are per type (DN:131) so v2 derives the same quote/terms/Generate IDs; the compiler refuses two bound plans sharing them (compiler/billing.ts:233-235, 250-253, 266); runtime picks the plan by plans.find on the operation ID (billing-generate.ts:195-198), i.e. the OLD version; addRatePlanVersion only appends (apply/rate-plan.ts:15-21). Stripping v1's bindings changes v1's digest, because the digest covers bindings except drafts.lines (billing-normalization.ts:51-56; domain/billing/terms.ts:17-22) — orphaning v1's published prices. Also unsaid: v2 has a new digest, so prices must be published again before anything quotes.
  Scenario: owner fixes a tax code by adding v2 and binding it -> publish refused by the compiler with the generic "Billing requires distinct registered operations..." text, or Generate keeps billing v1.
  Amendment: slice 1 refuses any second binding on a bound type (R3 covers both cases; drop A10). Rebind gets its own short design: what happens to v1's bindings/digest/pins, and the "publish prices again" step. Pre-tenant, a wrong binding is a re-baseline (ADR-0066).

FINDING 3 (checks c/g) — "nobody holds the new grants until the owner ticks roles" is not what main does, and the ticking screen is in no slice.
  DN:247-252, 382-384 vs main: a staff role holds either 'all' permissions or a fixed list (schemas.ts:3601-3613; domain/app/builder.ts:443-449). 'all' roles get quote/price-publish/Generate the moment the release activates; listed roles never get them, and no Customize member or service edits applicationPermissions (only builder.ts writes it). narrowPermission can only take away (apply/permission.ts:9-60).
  Scenario: the billing clerk (listed role) can never be given "Generate charges" through Customize; the admin has it silently.
  Amendment: say this plainly in §7; either add a "who can" slice (a staff-role writer) before the walkthrough claim, or accept owner/admin-only for slice 1. Q-B.

FINDING 4 (check c) — assistant can run the generated money actions without a person confirming.
  DN:39, 45 copy the type's _update; Customize _update carries confirmation 'none' (record-type.ts:365), and the fixtures keep it (role-binding-fixture.ts:281-292; billing-drafts-fixture.ts:155-167). The assistant asks a person only for 'humanRequired' steps or by risk class (operations-agent/session.ts:1860-1867, 2400). The issue action was deliberately set to humanRequired (open-item-role.ts:173).
  Scenario: assistant publishes or overrides a rate table, or drafts invoices for 200 orders, with no approval card.
  Amendment: the member writes confirmation 'humanRequired' on publish/override/assign (prices) and states the choice for Generate (drafts only; Issue still confirms). Update the two fixtures so the oracle stays byte-equal. Q-C. The DN never mentions assistant approval at all; add a paragraph.

FINDING 5 (check f) — slice 1 is too big and its headline is not owner-reachable. DN:341, 347-349, 283-288: possession needs a tracked slot; declareBookingClass writes 'scheduled' (customization/booking-class.ts:327) and BOOKING-SLOT is not started. So S17 does not flip in the Customize-only discovery test (A13), and A4/A5 run on a hand-written slot.
  Amendment: 1a = interval source + drafts + recorder/replay (fully owner-authorable today; serves distribution/fabrication/handyman fees); 1b = possession source, chartered after BOOKING-SLOT, with A5 as its gate. PR:29 "walkthrough bills possession" should say "once BOOKING-SLOT lands".
FINDING 6 (check f) — A1's expected-red control is a no-op: a Customize-built _get already reads under _read (record-type.ts:324), so "copy from _get's permission" produces identical bytes and nothing goes red. Use "reuse _read itself as the quote grant" (compiler refuses: billing.ts:87). A8 and A13 have no control; give A8 one (accept a text customer with drafts -> compile refuses).
FINDING 7 (check a) — "timing only in the same change set" (DN:165-173, R14) is not something apply can see: applyOne gets the whole chain's `previous` and a cloned release (apply.ts:132-201), no change-set boundary. Smallest rule with the same safety: timing is allowed while that plan version has no bindings (no prices can exist before binding, since the terms actions come from the binding); refuse once bound.
FINDING 8 (check a) — layering. DN:150-152 calls draftLinesProblem and bookingServiceUseProvider "directly"; both are private (compiler/billing.ts:428; booking.ts:1015) and customization imports the compiler in exactly one place (upgrade-replay.ts:13). Amendment: move draftLinesProblem beside bindOpenItems in canonical-model; reach the provider through serviceUseProvider(binding) (service-evidence.ts). DN step 8 "return permissionBindings" is already automatic (apply.ts:220-233).
FINDING 9 (check d) — preview is missing. The DN never mentions render.ts, where every member gets its plain-language preview (render.ts:199-263 for rate plans). Amendment: slice 1a renders "Bills {type} under {plan}; adds actions Publish prices / Override / Assign / Generate charges; who can use them: ..." and A7 asserts it. Drafter: a dated exception in slice 1 (DN:320-322) contradicts audit build item 9 and leaves the agent unable to author the member until slice 2; acceptable only if slice 2 is chartered together with 1a.
FINDING 10 (check a) — A1 vs the 4000-character terms field: the role-binding fixture keeps the default length; only the drafts fixture widens (billing-drafts-fixture.ts:122-125). DN:40 "widened to 4000" makes A1 unequal, and widening a live column is a storage change the note does not show the planner accepts. Amendment: create at 4000 when absent; refuse (plain message) when an existing field is shorter; fix the fixture.
FINDING 11 (check h) — the five-business table (DN:326-332) is honest only for time and fees. Distribution's goods lines and fabrication's materials are not billed by this member (one plan drafts one document; X5/X8), so those two get a fee invoice separate from the goods invoice. R2 (tenant-built types only, DN:180) also excludes a first-party sales order (domain/sales/definition.ts exists). Handyman/logistics/fabrication-by-machine-hours all need 1b. Amendment: say so in §12; no business-named code is introduced (rule 17 holds).
FINDING 12 (check g) — no one-way-door section. Name for the owner: (1) the persisted v6 member shape and recorded stem/IDs (replayed forever); (2) one plan id per record type becomes permanent once coverage rows exist (DN:218-221; billing-generate.ts:370-373); (3) the generated permission IDs, once staff roles list them; (4) binding bytes enter the price digest (F2).
Check (e): passes. No migration; no billing rung; one surface rung "top+1, renumbered at merge" (constants.ts:230 = 84 still highest on main).

OWNER QUESTIONS (recommended answer)
Q-A May the binding itself make the invoice's name and line number optional so Generate can fill drafts? — Yes, those two only; anything else the owner made required is refused by name.
Q-B Who gets "see price / publish prices / generate charges" at activation? — Roles with all permissions only, shown in the preview; build the "who can" picker as its own slice before staff use.
Q-C Must a person confirm when the assistant publishes/overrides prices, and when it generates charges? — Prices: always. Generate: yes for now (drafts are cheap to withdraw, but volume is the risk).
Q-D Changing a live binding (new plan version): defer and refuse in slice 1? — Yes; pre-tenant a wrong binding is rebuilt.
Q-E Ship the interval path first and possession after BOOKING-SLOT? — Yes.
DN Q3, Q6, Q7 (unbind with live drafts: refuse; open draft across rebind issues as displayed; running charge before tax): agree, but Q6 only matters once Q-D is designed.

COULD NOT VERIFY
- Whether Customize approval/activation can be completed by the assistant for a change it drafted (no author-vs-approver rule found by grep in customization-service.ts:2159+ or AGENTS.md; not read end to end). The design must state it either way.
- The assistant's risk class for registered-capability operations (session.ts:1787-1867 read only in part), so F4's exact exposure.
- §8 race table and §5.3 rollback against runtime code beyond the cited fences; billing-terms-suite.ts:258-300, 476-482; billingReleaseTerms rung numbers 54/56/59/60/68/69; docs/design-notes/BILLING-1-s3b.md; ADR-0066/0087.
- The saveListView per-row quote read (§10) against the list read model; whether an architecture test forbids customization -> compiler imports.
- packet/RENTAL-INVOICE-JOURNEY-1 (absent, as the note says); the audit's discovery test was not run (no pnpm).
```

## Orchestrator rulings (owner standing rule: take the recommended answer, report at end)
- Q-A: Yes. The binding makes the invoice name and line-number fields optional on the drafts document type, those two only; other owner-required fields are refused by name. The note says who numbers supplied lines.
- Q-B: Roles with all permissions only at activation, shown in the preview. The 'who can' staff-role picker is its own later slice, before staff use.
- Q-C: A person always confirms when the assistant publishes, overrides or assigns prices, and (for now) when it generates charges.
- Q-D: Slice 1 refuses a second binding on a bound type; drop A10. Rebinding gets its own short design later.
- Q-E: Yes. Slice 1a = interval source + drafts + recorder/replay; slice 1b = possession, chartered after BOOKING-SLOT, A5 as its gate.
- DN Q3/Q6/Q7: agree as the read says.
- All findings F1-F12 are binding amendments: F1-F4 in the note before slice 1a is chartered; F5-F12 in the note's slice plan.
