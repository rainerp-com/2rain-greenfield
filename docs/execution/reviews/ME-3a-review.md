VERDICT: FIX

ME-3a Critical code read. origin/packet/ME-3a @ 13d379d5b (record claims head fb400e234; the only later commit is the record) against base 5ea65f0fd (origin/packet/TRAIN-3 has since moved to ecbee4cc0, a docs-only commit).
Method: git archive into scratch; read AGENTS.md, the record, MULTI-ENTITY note 3.3, design read amendments 1/8/9/10 and the ruling; function-by-function diff of 0141 against the live 0102/0103 text; every control aimed at 0141 checked for a single match; two compile probes run with node directly (no pnpm). Only what is marked "Probed" was executed; everything else, including every SQL consequence, is by reading ("static"). PostgreSQL suite NOT run here (a container was already up on this laptop; one-container rule). The packet's own unit file was not re-run either (it would not load against the stale node_modules available in scratch); the probes used the same fixture and compile helper.

FINDINGS

1. [High - money attribution / permission check] Two kinds may share one dimension ID; the target check then reads the wrong table.
   packages/canonical-model/src/schemas.ts:3376-3388 (no uniqueness on dimensionId); packages/compiler/src/document-posting-admission.ts:233 (dedups on entityId only); db/migrations/0141_ledger_dimensions.sql:72 (ledger_dimension_target_sql selects by dimensionId alone) versus :199-200 (writer admits the member on dimensionId AND entityId).
   Probed: `ledgerDimensions: [{class -> custom_unit}, {class -> custom_class}, {department -> ...}]` compiles (status "compiled").
   Failing example (static): with that release, a line tagged {dimensionId:"class", entityId:custom_class, recordId:X} passes the kind check at :199, but the liveness/permission/company read at :202-207 is built for whichever "class" row the SQL function returns first, which nothing orders. When that is the other type (say Unit), the normal result is: every valid Class tag is refused (ledger.dimensionUnavailable). Worse result: record IDs are caller-supplied on create, so if a Unit with ID X exists in the company, the post is admitted and the set stores "class = Class X" although Class X was never checked - it may be archived, in another company, or unreadable by the poster. The same wrong-table read feeds the review label at :398-403 (a Unit's name shown under "Class").
   Fix: refuse duplicate dimensionId in the schema (refine) or in admission (unique on dimensionId as well as entityId), with a unit test; make ledger_dimension_target_sql take and match the member's entityId too (WHERE d.dimensionId = $ AND d.entityId = $), so the kernel does not depend on the compiler for this; add a control.

2. [High - missing red, amendment 9] Nothing proves the void's legs and digest carry every member; the void test passes if they carry none.
   db/migrations/0141_ledger_dimensions.sql:99 and :243; test/postgres/ledger-dimensions.test.ts:477-527; test/evidence/ME-3a.expected-red.json (me3a-void-members).
   The mirror's stored sets are copied by line number from original_sets (:243) regardless of what ledger_dimension_split returns, and the test only checks set IDs and bucket sums. So the bucket assertion cannot fail because of :99. The declared control reds only by accident of the chosen mutation: `members->0` is a class member, which trips ledger_cost_member_valid (the kill text is "ledger.costObjectUnavailable", not a lost bucket).
   Failing example (static): replace :99's ELSE branch with `'{}'::jsonb`. The void is admitted, set IDs match, all four buckets are zero, the suite is green - yet the mirror's inputs_digest no longer covers any dimension member, which is exactly what amendment 9 said must be carried ("the mirrored legs, the digest ... carry the whole member list").
   Fix: in the void subtest assert the mirror's inputs_digest against an independently computed digest over legs that include costObject and dimensions (or assert it differs from the digest of the same void with members stripped), and add a control that drops the `dimensions` half of the split and must red on that assertion.

3. [Medium - invariants with no expected-red control] Claims 2, 6 and 7 have no control; parts have no test.
   test/evidence/ME-3a.expected-red.json covers claims 3, 4, 5, 8 only.
   a. Claim 2 (sorted, one per kind, 1-4; CHECK ledger_dimension_sets_members; ledger.dimensionKind / ledger.dimensionRole): tested at test:616-669, no control. Example mutation that should red and is not declared: drop the order clause at 0141:22, or the role refusal at 0141:170-171.
   b. Claim 6 (lock/intern order, no deadlock): one unforced Promise.all at test:747-750 with no barrier and no repetition; removing `ORDER BY m::text COLLATE "C"` at 0141:210 would usually stay green. No control. Amendment 9 asked for it raced in both input orders. Fix: hold the first transaction inside the intern loop (advisory lock or a held target row) so the overlap is certain, and declare the control.
   c. Claim 7 (posting digest covers every member): no test at all. Nothing changes a class/department on a line between review and post and expects ledger.previewChanged. Add that test and a control on 0141:414 or on the member build at :393-394.
   d. Writer check that the member's entityId is the declared kind's entity (0141:199-200): the only "undeclared" case tested is an undeclared dimensionId (test:627). Add {class, DEPARTMENT entity, id}.
   e. Amendment 10 asks for a tested "live, unarchived target" on the shared branch: no archived Department or archived Class case exists. Add one for each branch (0141:63 and :67).

4. [Medium - admission gap, fails closed] A v3 binding compiles without a `ledgerDimensions` member, then can never be reviewed or posted.
   packages/canonical-model/src/ledger-dimension.ts:27-28 (catalog undefined when the release declares no kinds, so no `sources`); packages/canonical-model/src/document-posting.ts:371-375 (a costObject entry is accepted from `costObjects` alone); db/migrations/0141_ledger_dimensions.sql:331-336 (v3 reads its sources only from ledgerDimensions.sources).
   Probed: delete `ledgerDimensions` and leave `dimensions: [{costObject, line, UNIT_LINK}]` with bindingVersion v3 - compiles.
   Failing example (static): that release's journal answers ledger.costObjectUnavailable on every review (source_read is NULL, ledger_may(company,NULL,NULL) is false), for a user who holds every permission. Wrong reason, found only at runtime.
   Fix: emit the v3 `sources` whenever a v3 binding exists (catalog present with empty kinds), or refuse a v3 binding at compile when `ledgerDimensions` is absent; unit test either way.

5. [Low - record] Record does not meet amendment 1 and overstates two claims.
   docs/execution/packets/ME-3a.md
   a. Amendment 1 requires before/after discovery timings for steps 48/49/50; the record gives one "97.8 s file total" figure and no before.
   b. Claim 4 "returns all four buckets to zero" is true but is not what the void control measures (finding 2); the Controls line maps me3a-void-members to "multi-tag cancellation".
   c. Claim 5 lists "unknown" under ledger.dimensionUnavailable; an unknown kind answers ledger.dimensionKind (0141:199-201, test:627). Only an unknown record answers dimensionUnavailable. Say which.
   d. The kernel note row changed in 0e821b954, not in the commit that changed the guarantee (f98afe4bf); the note's own header asks for the same commit. No action beyond noting it.
   e. Gates "5/5 MUTATION_RED" and "28/28 red" are plausible by reading: all 33 controls aimed at 0141 match exactly once and keep their meaning; $3 stays referenced in me3a-owned-company. Not re-run here. No control still aimed at 0071-0103 sits inside a replaced function body (three near-hits are a REVOKE and table DDL, still live).

CHECKED AND FOUND TRUE (no action)
- Money arithmetic: no new arithmetic. Amounts stay bigint minor units through ledger_minor_units and (amount)::bigint; no float; no rounding or remainder placement is introduced (none is designed for this packet).
- Untagged and cost-object-only paths: the full writer diff against 0103 is confined to the dimension sites (declare, void split, allow-list, the two new refusals, accepted leg, target loop, set intern, line set mapping); a one-member set is the same jsonb (jsonb_agg of one = jsonb_build_array), same unique key, same digest input. v2 manual plan yields the same lines, rows and posting digest (static).
- 0141's new CHECK admits every row the 0102 CHECK admitted ('costObject' matches the kind-ID pattern).
- v3 is routed through the reviewed post: platform.ledger_apply_document_post (0102:399-401) requires the digest whenever ledger_manual_plan returns one, and it does for any bound kind; gateway/executor use declaresJournalCostObject, widened to `dimensions`.
- No other reader of `members->0` remains in SQL or TypeScript; ledger_read_cost_object_pl groups by the costObject member; a dimension-only line lands in Unassigned.
- Tenant-shared branch: needs shared storage (no legalEntity) AND shared=true in the catalog AND ledger_may on the type; company-owned branch keeps legal_entity_id=$3. costObject never reaches it (0141:72, :195).
- Scope: nothing outside the packet; open_item_post(_plan) and ledger_cost_target_sql untouched as stated. TRAIN-3 base is covered by the orchestrator ruling ("Wave 1 launched now from origin/packet/TRAIN-3").

FOR THE OWNER
A setup mistake (two tag types given the same name, e.g. two "class" lists) is accepted today and would make the books check the wrong list when someone tags a journal line - the tag could then point at a record nobody verified. It must be refused at setup and in the database before this lands.
The "cancel an entry" test would still pass if the cancellation stopped recording its department/class tags in its fingerprint, and three of the promised safety checks have no tripwire yet; these are test additions, not changes to how money is calculated.

KERNEL FUNCTIONS TOUCHED
Replaced (CREATE OR REPLACE in 0141): north_star_internal.ledger_write_entry, north_star_internal.ledger_manual_plan, north_star_internal.ledger_document_binding, platform.ledger_read_cost_object_pl.
New: north_star_internal.ledger_dimension_member_valid, ledger_dimension_set_valid, ledger_dimension_list_valid, ledger_dimension_join, ledger_dimension_split, ledger_dimension_target_sql.
Constraint: platform.ledger_dimension_sets CHECK ledger_dimension_sets_members_check dropped, ledger_dimension_sets_members added.
Not touched (verified): open_item_post, open_item_post_plan, ledger_cost_target_sql, ledger_cost_member_valid, ledger_dimension_role_guard, platform.ledger_apply_document_post.

## Orchestrator ruling (2026-12-11)
FIX: all five findings. (1) Blocking: refuse two kinds sharing one dimension ID at compile, and key the writer's target check on (kind, dimension ID); test and control. (2) Amendment 9 stands: a void re-signs every member; drop-members controls must red. (3) Controls for claims 2, 6, 7; a test that the digest covers every member; a forced deadlock race; archived-target and wrong-entity member cases. (4) A v3 binding without ledgerDimensions is a compile refusal, never a runtime refusal on every review. (5) Record the discovery timings and correct the claims. ME-3a is first in the writer order; REVERSE-1 will merge onto ME-3a's ledger_write_entry and ledger_manual_plan bodies. Reviewer: Fable 5.2 (Mythos unavailable until Dec 15).
