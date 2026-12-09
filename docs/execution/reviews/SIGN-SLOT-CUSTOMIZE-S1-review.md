VERDICT: FIX (3 small production items: F1 prove or guard a fifth activation path, F2 the C7 bypass, F3 the amend summary). No path was found that shows different words under one consent ID and revision on the three service edges; F1 is the one activation path I could not prove.

Reviewed: origin/packet/SIGN-SLOT-CUSTOMIZE-S1 at 5d68b55f4 against merge base 4ad08b8e4 (origin/packet/X14-SIGN-4A1). Read-only, from git archive. Nothing was run (no pnpm), so every finding is from reading the code. CI run 47702478761 was taken as reported, not re-checked.

1. PRODUCTION DEFECTS (FIX)

F1. A fifth path moves the live pointer without the activation guard. PROVE OR GUARD.
  Where: apps/api/src/staff-decisions.ts:60-124 (records release approvals from a staff passkey decision) and :135-152 (runDecisionVerifier calls kernel.activate directly). Entry: apps/api/src/staff-main.ts.
  What: this activation never goes through CustomizationService.activate, so it runs neither assertSignatureLineageKept (customization-service.ts:2429) nor assertOpenItemRolesKept. The design note 4.1 says the pointer takes four edges and the record's claim 1 says activation runs the guard; this path is in neither.
  What still protects it: the candidate was compiled against its own parent (candidate.ts:115), and a staff decision can only pick a preparation whose expected_fence equals the live fence (db/migrations/0092_staff_decision_kinds.sql:56-60).
  What I could not establish: that the candidate's parent is the live release on this path. If a preparation can be made for a candidate whose parent is an older release, then: live moves 2 -> 3 (words X, requested); a candidate drafted earlier at revision 2 is approved by staff decision and activated; the slot is back at revision 2; a later amend 2 -> 3 publishes words Y. Same shape as the Roll back hole this packet closes.
  Fix: either run the same two asserts on this path, or show (with a test) that parent = live is enforced there, and add the edge to the note. Pre-existing for the open-item guard too.

F2. C7 ("nothing to save") is skipped across releases, not only inside a step-up change set.
  Where: packages/customization/src/apply/document.ts:219-224 uses previous.at(-1). `previous` is the whole chain from the first-party base (apply.ts:134, :203; candidate.ts passes the full chain), not the current change set.
  Scenario: the owner publishes an amend 2 -> 3. It is now the last patch in the chain. They open Change consent wording again and save without changing anything (3 -> 4). Instead of C7, revision 4 is drafted with identical words; publishing it ends every live invitation.
  Limit of the harm: a new number with the same words, never the same number with different words. C19 always forces a higher number and a change set is one release, so K11 opens no same-revision hole.
  Why the test is green: its harness applies each attempt alone over the current package (test/unit/signature-slot-customize.test.ts:130-133), so `previous` is empty at the C7 assertion (:289-296). Production replays the chain.
  Fix: allow the continuation only when the prior member is in the same change set. Add a test that replays a two-release chain.

F3. The amend summary hides a title or locale change.
  Where: packages/customization/src/render.ts:669-675 prints the two texts only.
  Scenario: an amend changes only the title (or en-US to en-CA). The approver sees "from revision 2 to revision 3" and two identical quoted texts. The title is shown to the signer and written into the receipt, and L1 counts title and locale as wording.
  Fix: print title and locale when they differ.

2. MERGE CONDITIONS (production, not defects of this diff)

M1. S1 must not reach a tenant before S2 (stored floor + C12 for any locale).
  Scenario, S1 alone: live has the slot at revision 2. The owner activates an amend to revision 3 (words X). The swap commits, then verification fails. Staff request a signature while the pointer is on that release (the design says this is possible; I did not re-trace it), so (consentId, 3, en-CA, X) is stored. The owner reverts (unguarded, customization-service.ts:1043-1099), then publishes a new amend 2 -> 3 with words Y. Both guards pass because live is at revision 2.
  - Same locale: the insert is skipped and the request is refused with the generic refusal (0128:569-572; unique key at :50). No signer sees different words.
  - Different locale (the new amend is en-US): the unique key includes locale, so both rows are stored. That is two wordings under one consent ID and revision.
  Can an owner or the drafter reach this on purpose? No, as far as I traced. Revert needs swap.failed (customization-service.ts:1045), i.e. a SWAPPED_VERIFICATION_FAILED receipt. Verification (release-activation-service.ts:2113-2166) checks artifact readability, the compiler attestation digest, pointer/fence and storage catalog receipts; none comes from owner-authored content. The drafter never calls recover. So it needs an infrastructure failure: a condition, not a FIX. Pre-tenant today.

M2. Rung 98 must be renumbered or the gap filled at merge.
  The runtime's maximumSupportedVersion is the highest rung in the table (reader-rungs.ts:323-327), so it becomes 98 while 89-97 belong to unmerged work. A runtime built from this branch would admit a surface needing, say, rung 91 that it cannot read. Make scripts/renumber-rungs.mjs a hard merge step.

3. WHAT HOLDS (checked)

- Service edges. Publish (candidate.ts:115), activation (customization-service.ts:2429) and Roll back (:2562) call signatureLineageRefusal. L4, L2, L3 are checked per slot of "from", L1 across all slots of "to". Each rule is transitive.
- Upgrade / base change. The upgraded candidate is compiled with parent = the reproduced source release (customization-service.ts:2842-2846), so live -> upgraded is checked at compile and again at activation.
- Release replay. #reproduce (:2814-2898) re-runs the candidate rules on every recorded step. Rollback edges are not replayed (patches only), as the note says.
- Import. The only import code is record data (CSV); I found no path that imports a package definition around apply + candidate.
- Roll back cannot be chained after a Roll back (#rollbackEdge, :2624-2628), and it refuses on an unverified pointer. After a revert I expect the same refusal but did not trace it.
- Boot (edge 4) cannot touch a tenant slot. When the live release is a tenant customization the forward loop does nothing (activeLineageIndex is the tip) and boot rollback is refused ("roll it back with ... customize rollback"), composed-application-runtime.ts:736-760. Tenant slots live only in tenant-authored releases, and no first-party app ships a slot. The setting is operator-only (apps/api/src/main.ts:73-74).
- Drafter. Both new kinds are only in DRAFTER_EXCEPTIONS (ai-draft-kinds.ts:407-418), not in DRAFTER_KINDS, and nothing in ai-draft.ts builds them. The add arm omits lifecycle (patch.ts:537).
- No other writer in packages/customization/src edits or removes a documentFields entry.
- Retired slot, new signatures (S1 level). Request signature needs a sign link in the live release (0128:493-497); C9 (compiler/src/documents.ts:591) refuses one on a retired slot; targets.ts:1105 stops offering it; every activation moves the fence so earlier invitations die (0128:279-282). Void needs neither the link nor an active slot (0128:455-476). The record section still lists a type with any slot (document-attachments.ts:254-259).
- Upgrade replay. A retired slot does not block later upgrades: no valid later patch can name a retired slot's fieldId, so bindings() (upgrade-replay.ts:103-145) never reports it.
- Rung 98 bytes. With no retired slot the added term is 0 inside Math.max (compiler/src/projections.ts:877-882), lifecycle is absent, and the extracted title/locale/revision schemas are the same rules. The reader maximum is read by the runtime only (packages/runtime/src/request-runtime-view.ts:212), not written into a release.
- PG test placement: acceptable, hides no gate. postgres-composed-relation-install is an existing job, required by check-ci-results.mjs (:31-37) and in the CI needs (ci.yml:1360). Its condition (ci.yml:165) is the same as the sharded postgres job (ci.yml:430): tier full only.

4. NITS

N1. No expected-red control for L1/C1 (a published revision keeps its words), here or in X14-SIGN-4A1's evidence file. It is the core rule and this diff rewrote it (upgrade-diagnostics.ts:205-226). Only an ordinary assertion covers it (test/unit/signature-slot-admission.test.ts:508).
N2. No control for: the activation guard (:2429, declared), the targets filter (targets.ts:1105), C8, C11, and the two rung 98 gates (projections.ts:877, request-runtime-view-service.ts:1140). C8 and the rung have ordinary tests.
N3. sign-slot-rollback dies at the first R1 assertion, so R2 is never its red reason. Same guard line, so the control is valid; R2 is not separately proven.
N4. Rung 98 is described as "the reader that knows a slot is retired", but nothing at runtime reads lifecycle yet (platform.signature_slot 0128:212-215, document-attachments.ts, surface-runtime.ts unchanged). In S1 the only fence is C9 at compile. S2 adds the SQL fence.
N5. Record inaccuracy: it says the PG test sits outside the shard budget "like open-item-role-kept". That test's header is postgres-commercial; the only other member of this suite is composed-application-relation-install.test.ts.
N6. The local `test:postgres` chain does not include the composed suites, so the Roll back test runs only in CI or by its own script.

5. NOT CHECKED

- The unit controls were not re-run; I relied on the record's CI evidence runs.
- Whether older evidence files (DOCS-1, X14-CUSTOMER-LINKS-S1/S3) aimed at compiler/src/documents.ts still match after the consent block moved. Full CI green suggests yes.
- apps/api/scripts/customize-cli.ts recover (operator script) beyond that it calls service.recover.
- F1's open question (is parent = live enforced when a preparation is made for a staff decision).
