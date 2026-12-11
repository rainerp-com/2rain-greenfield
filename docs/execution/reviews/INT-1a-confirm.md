VERDICT: FIX

Confirming read of origin/packet/INT-1a @ 818a38036 against f42b3d239 (fix round only). Read-only: git archive into a scratch dir, no checkout, no pnpm, no Docker. "Observed" = run on a private socket-only PostgreSQL 16 cluster with migrations 0001-0142 applied by psql, as the runtime and worker logins with the suite's context settings (connections made active by a superuser shortcut, not through the proof flow). "By reading" = not run. One required item (1); everything else holds.

1. REQUIRED — the finding-7 fix went wider than the ruling and now drops a newer revision silently — db/migrations/0141_connection_core.sql:498
   The new clause answers 'unchanged' when the rank OR the digest is NULL. Observed: object linked at rank 1; an item arrives at rank 2 with no digest -> state skipped, reason link.alreadyImported. Before the fix the same item was queued as pending (old 0141:402-406), and at equal rank it was held as a conflict; either way a person or a loud error saw it. Now a real update is filed as "already imported" and never reaches Needs attention.
   The ruling said NULL rank only. Nothing guarantees a digest: connection_items.source_digest is nullable (0141:114) and the design names no rule. No connector exists yet, which was also true of finding 7 itself.
   Fix: skip only when the rank is NULL; for a rank with no digest refuse the item (22023) or hold it with a reason. One subtest (linked object, higher rank, NULL digest is not skipped) and one control; int1a-link-null-rank covers only the both-NULL case. Cheap now, a new migration after merge.

2. All ten original findings are fixed — observed (1-7, 10), by reading (8, 9)
   F1 same object, same revision, second record: link.duplicateExternal, also with no rank (0141:545-548); record to a second external id: refused (0141:90).
   F2 the five suite cases plus NULL rules, NULL field list, a null rule, null options: mapping.expressionRefused (0142:49-59, :70).
   F3 empty principal: connection.denied on an existing link, a lower rank and a fresh id, before any row is read (0141:529-541). Reader, company B's manager, T2's manager, worker with no tenant: denied or notFound. The service principal now needs a membership (narrower), still needs an invocation, and is denied on a connection it does not serve.
   F4 item into a complete run, a held run, another connection's run, and a pair into a finished run: run.finished; the run stays complete. Money run with no pair: held (0141:650, :674-678).
   F5 other letter case in the tenant: accountTaken. Another tenant's draft no longer blocks; activating it while the account is live elsewhere hits the platform index. Made-up company: companyUnknown (0141:45-48, :328).
   F6 confirm r2 then r1 of one mapping: mapping.olderThanHead, head stays r2 (0142:98-102); revoked connection by reading (0142:69, :93).
   F7 linked object with no rank: skipped (the intended half of :498).
   F10 set_status draft->active: activationNeedsProof; a live row with no decision is refused by the table; a link to company B's record or a missing record is refused at commit (0141:34, :353, :576-582). Proof flow by reading: terms re-read and digest-compared at consume, authority re-checked, demo-only (0092:218-221; 0141:382).

3. No guard skipped, no grant widened, no tenant or company crossed (apart from item 1)
   The 14 internal functions hold no execute grant for runtime, worker, identity or PUBLIC (observed); the only grant change is run_open's new signature (0141:884). The authority predicate is true only for a manager covering that company in that tenant (observed: reader, other company, other tenant, no company all false).

4. Low, not blocking — the head-forward rule is per mapping id — 0142:98-101 vs :118-121
   Observed: with M2 r1 as head, confirming M3 r1 (never confirmed before) makes it the head. A revision that was once head cannot return (re-confirm is a no-op, observed), so finding 6's harm is closed; INT-3 should decide whether one target may have two mapping ids.

5. Low, not blocking — company binding skips record types that are not company-owned — 0141:581
   Observed: company A's manager hand-linked company B's company-master record. As designed; say so in the record.

6. Controls: mechanics sound — test/evidence/INT-1a.expected-red.json
   48 unique names, every original occurs exactly once at the tip, every kill names a real subtest, CLASSIFIED 724 -> 741 = +17. The 17 new mutations were traced by hand to their declared assertions. int1a-activation-proof: under the mutation the enabled_by CHECK still stops activation, so the assertion fires on a different error text (two layers; fine). No subtest or control for the authority predicate's refusals (connection-core.test.ts:1721-1725 passes on any error); add with the item-1 fix or INT-5.

7. Record: three stale lines — docs/execution/packets/INT-1a.md
   Real: 15 tables, 42 functions (28 granted, 14 internal), 48 controls. :41 and :46 still say 44 subtests; by static count the suite has 55 (as :37 says). :42 says the snapshot "has exactly CI's +20719 -13866": that was 9719fcfed; the tip adds +258 -43 (connection objects only), regenerated locally with no CI evidence. Correct these with the item-1 fix.

NOT VERIFIED
- The suite and the 48 controls were not replayed; "kills exactly its declared assertion" is a hand-trace.
- db/schema.snapshot.json not regenerated or compared; the train's schema step must match it.
- Activation end to end through a signed-in decider was read, not run. Concurrency (item_put FOR SHARE vs run_finish, the confirm advisory lock) by reading.
- typecheck, eslint, architecture tests, CI; OWNER-DECISIONS-2026-12-11 must be on the train before 0142 merges.

## Orchestrator ruling (2026-12-11)
FIX round 2 (small).
(1) Required: skip only an inbound item whose revision rank is NULL on an already-linked object. A higher rank with no digest is never skipped; it is queued or held as before. Add a test and a control for both sides.
(6) Add controls for the new authority predicate's refusals.
(7) Correct the three stale record lines and regenerate the schema snapshot.
(4) and (5) are filed for INT-2: head-forward per connection and type, and company binding for record types that are not company-owned.
Reviewer: Fable 5.2 (Critical; Mythos unavailable until Dec 15).
