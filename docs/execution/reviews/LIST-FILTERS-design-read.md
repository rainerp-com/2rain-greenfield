VERDICT: BUILD WITH AMENDMENTS (5 production, 9 wording). No path found that shows a viewer another person's or company's records, and the viewer cannot be named from the URL. The harms found are silently empty views, one broken-request case, and controls that cannot turn red.

Read of origin/packet/LIST-FILTERS-DESIGN 3b0e9d1f0 (base origin/main 79fdcdac3), docs only. Paths are repo-relative at that tip. "Note" = docs/design-notes/LIST-FILTERS.md. Nothing was run: no tests, no pnpm; every statement below is from reading code.

WHAT HOLDS (verified)
- Viewer is resolved on the server. The request carries {fieldId, operand} only; any other key is refused (packages/runtime/src/list-behavior/index.ts:971-996); an operand sent as a literal value is refused (:820-822); a literal on a bound field is refused across main filters and tab counts (:484-500).
- The person comes from the session setting and the live link inside the read transaction (packages/postgres-provider/src/module-runtime-interpreter.ts:8669-8704; db/migrations/0125_staff_record_link_reads.sql:84-99, keyed by tenant, environment, principal, re-checks eligibility on every read).
- Unlinked viewer gets `false`, not "no filter" (interpreter :9862-9864). The answer carries `linked` only (:10029).
- Page, total count, tab counts and export share one WHERE (:9903-9968). No count path skips the viewer predicate.
- Retired or renamed value: nothing in Customize removes or re-keys an option or state (addChoice and extendLifecycle only add; editing a lifecycle is refused, apply/lifecycle.ts:372-381). A lifecycle state field is an enum whose option IDs are the state IDs (packages/canonical-model/src/normalize.ts:2803-2811), so a dangling pin is refused loudly by the existing rule (surface-list.ts:320-324). A relabel keeps the ID. No silent "matches nothing" here.
- Note section 10 open item (may addLink target Party) is already answered: the discovery fixture adds Party links in its change sets (test/unit/rental-customize-discovery.test.ts:179, :205, :256). Slice 1 only needs to confirm those rows expect "accepted".
- Citations checked and correct: patch.ts:382; apply/list-view.ts:294-312; surface-presentation-schema.ts:83-100; surface-list.ts:289-324, :385-398; party/definition.ts:174; projections.ts:1902-1913, :2844-2850; constants.ts:230; documents.ts:3 (85 is the highest rung in packages); release-repository.ts:807-834; list-declaration.ts:707-717; component-registry.ts:3771-3778; render.ts:1681-1687, :1269; storage.ts:920, :593; apply/lifecycle.ts:503-516; apply/record-type.ts:231; apply/editor.ts:292; X6-W2-W5.md:19; RENTAL-CUSTOMIZE-GAPS.md:59-60; viewer-filters.test.ts:192.

PRODUCTION AMENDMENTS

P1. "Worker link" cannot be told from "Customer link"; C4 cannot turn red; S32 as pinned becomes a silently empty view.
  Where: note :39-40 (rule), :75 (sentence), :112 (C4), :101-103 (slice 3).
  Evidence: "worker" is a role on Party rows (party/definition.ts:174-187), not a property of a relation. The fixture's Customer link targets Party (rental-customize-discovery.test.ts:205) and S32 is built on exactly that relation (:306).
  Scenario: owner saves "My jobs" on Customer. The rule "target is the entity that declares the account-link target" accepts it. Every linked worker sees an empty list with no notice, because `linked` is true. The sentence "Customer is not one" can never be produced. C4's named scenario is accepted with the check in place, so removing the check changes nothing. Slice 3 flipping S32 to "accepted" pins the bad view as the success case.
  Fix (no new door): accept any link to the account-link entity and say so. Drop the Customer sentence; keep one refusal for a link to another record type (C4 fixture: the Site link, :206). Rebuild S32 on a real worker link (for example "Technician" to Party). Change summary and tab notice name the link: "Technician is the person looking". A relation-level "this is a worker link" marker would be a new one-way door; not recommended for v1.

P2. D2 breaks the gateway's four-filter limit; the note's ceiling claim is wrong.
  Where: note :15 ("Views plus List filters use at most four fields"), :47-50.
  Evidence: saved views already count as 0 in that ceiling (surface-list.ts:1063-1071). That is safe only because today's pins are a subset of declared filters. The web sends the view's pins plus every adjustable declared filter (apps/web/src/list-declaration.ts:727-740); the gateway refuses more than four (list-behavior/index.ts:807-808). Tab counts compose the same way inside a try (apps/web/src/surface-runtime.ts:1880-1887).
  Scenario: a customizable first-party list (list-view.ts:229-232 allows party, item, sales order...) with 3 declared filters gets a view pinning 2 undeclared choice fields. The user picks all three dropdowns: 5 filters, the list request is refused as malformed and the tab counts drop out quietly. Tenant lists are not affected today (they declare no filters).
  Fix: canonical rule per saved view: undeclared literal pins + declared List filters <= 4. Plain apply sentence. One test.

P3. The gateway check is missing from the widenings.
  Where: note :54-60, :91 ("the same list read with one more admissible field ID"), slice 1 :95-97.
  Evidence: list-behavior/index.ts:606-625 refuses any viewer filter field that is not a selected field (LIST_FIELD_NOT_AUTHORIZED) before the provider is reached.
  Scenario: slice 1 built as written; every "My jobs" request on a link is refused. Loud, but slice 1's own "test it yourself" fails.
  Fix: name this check in slice 1 and state which relation IDs are admissible: a to-one relation whose source is this list's record type and whose target is the account-link entity. Also state that the filter does not need read permission on the target list (a technician with no access to People must still get "My jobs"; the comparison reads only the job's own column). Add that case to the PostgreSQL test.

P4. The silent-harm path ships in slice 1; its proofs are in slice 3.
  Where: note :95-103.
  Scenario: slice 1 merges the relation predicate, the count path and the unlinked branch on CI green; C1, C2, C3, C5 are PostgreSQL cases that only exist two slices later.
  Fix: move the PostgreSQL cases for C1, C2, C3, C5 and C7 into slice 1. Slice 3 keeps the Customize end-to-end and the S32/S33 rows.

P5. Undeclared pins print raw IDs and the tab does not say what it filters.
  Where: note :118-119 (only the viewer wording is tested).
  Evidence: the change summary falls back to the raw field ID and raw value when no declared filter exists (render.ts:1261-1270). The list shows "X is Y" only for declared filters (component-registry.ts:3757-3768).
  Scenario: owner approves "On rent" and reads "Filter: <namespace>:derived_state_field.... is <namespace>:state...."; staff open the tab and nothing says it is narrowed to Out.
  Fix: slice 2 resolves field and option/state labels in both places; test both.

WORDING AMENDMENTS

W1. Two viewer entries are AND-ed (note :35-36). "Technician is me" and "Driver is me" together is almost always empty, while a business means "either". Allow one viewer entry in v1, or state "both must be you" in the form and summary.

W2. Floor half (b) has no control (note :85-91, :115). C7 covers only the relation case. Add: lower the floor for an undeclared pin -> refusal test red.

W3. C8 (note :116). The canonical rule already refuses a foreign state (surface-list.ts:320-324), so removing the apply check still refuses. The test must assert the plain sentence, not just "refused". Same question for every apply-level control: say which layer the control removes.

W4. Eligibility by "column" (note :39, :80). A filter field need not be shown. Hiding the Worker column later is guarded only for a view's shown columns (list-view.ts:196-208). Define eligibility on the relation, not the column, or add a plain refusal to the hide path.

W5. Owed item only half closed (note :6, packet :6). X6-W2-W5.md:19 (a) also owes the drafter refusing "only let techs see their own". D5 says it is not a permission, but section 5 has no sentence and no test for that request. Add both.

W6. Two spellings of one thing. `value` is any string today (patch.ts:397-401) and the S32 fixture puts the operand ID in it (:306). State that the apply step refuses a reserved ID in `value` with a plain sentence, so history and drafts hold only `viewer: 'linkedRecord'` (door D1).

W7. Say what `value` holds: the option/state ID or the label. Note :78 refuses 'Out' while listing Out as a valid choice. S33's fixture uses a column ID and the label 'Out' (:309), so "flipped" means a rebuilt patch; say so in slice 3.

W8. "A worker linked in two companies" (note :101-102) cannot be built: one live link per sign-in per tenant and environment (db/migrations/0123_staff_record_links.sql:15-16). Replace with what is meant (two tenants, or one worker with jobs in two companies of one tenant).

W9. Wrong line: X17-DISPATCH.md:50 is "Assigning the set under contention"; "My jobs" is :46 (note :5, :137). Also link.ts:130-135 should be :125-130.

ONE-WAY DOORS
- D1 patch shape: fine once W6 and W7 are fixed.
- D2: fine with P2. It is reversible pre-tenant as the note says.
- No migration, no storage change. Rung 94 is provisional and renumbered at merge.

FIT WITH LIST-SEARCH (origin/packet/LIST-SEARCH-DESIGN c0586fef6, docs/design-notes/LIST-SEARCH.md)
- Rungs do not collide: 94 is a surface reader, 97 a query reader (LIST-SEARCH.md:98-100).
- Normal search composes: its match runs "under the same ... filters" in one statement (:168-171).
- Gap, belongs in both notes: the "Close matches" block is outside paging (:175-177) and the AI shortlist is built from a body of {surfaceId, page, text} with no view (:267-278). Neither note says they carry the active view's pins and viewer filter. On "My jobs", close matches and AI picks would then show other workers' jobs under a tab that says "Filtered to you". Not a rights leak (the view is not a permission), but the tab would be untrue. Add one invariant to this note: every statement derived from a list request (page, count, tab counts, export, close matches, AI shortlist) carries the same pins and viewer predicate; one test when both have landed.
- Order: both edit the same predicate assembly (interpreter ~:9780-9903, list-behavior/index.ts, list-declaration.ts). Build one after the other, not in parallel. LIST-FILTERS slice 1 first is the smaller change.

GENERIC?
Yes in mechanism: nothing names rental; any tenant list, any record type, and the customizable first-party lists. Two limits to state plainly: "mine" works only through a link to Party (the one account-link entity, P1), and only tenant-added choice fields and tenant lifecycles are reachable in practice.

MINOR
- Compare the uuid link column as uuid, not `column::text` (note :58): the cast defeats the column's index; the parent-scope predicate already does it right (interpreter :9801-9804).
