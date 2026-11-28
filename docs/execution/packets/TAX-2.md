# TAX-2 — document tax (skeleton: the thin path, then a design read)

## Status
**SKELETON**, as the charter asks: built through build-order step 2, then stopped for the orchestrator's design read. Critical (money, migration, grant SQL). Branch `packet/TAX-2` from main c682adf1e. No STOP-list condition hit.
CI tier: pending full

## Tip SHA
Code tip 83157e087475d8cc460a8a92aa03649132798f48. This record is the last commit on the branch.

## Evidence
- Controls: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46193682141 (8 entries, on 07191cb36). Result: RESULT_PENDING.
- Schema snapshot: run 46192888210 (on dde61c249) succeeded, but its artifact host is blocked by this lane's egress proxy. So `db/schema.snapshot.json` was regenerated locally with the same generator (`regenerate-schema-snapshot.ts`, PostgreSQL 16 in the scratchpad) after it reproduced main's committed snapshot with no diff. The replay snapshot is unchanged. The merge train's full run checks both.
- Local smoke runs, for the lane only (scratch PostgreSQL 16 behind a docker shim; not acceptance): `document-tax.test.ts` 7/7. Each of the 8 controls was also killed locally, with exactly the kills it declares.
- Preflight: 13/14. `lock-observability` fails only because the lane runs as root (its test removes write permission with chmod 0500, and root ignores that); this packet does not touch those files. Typecheck, lint, format, language coverage, expected-red, hygiene and reachability all pass. Architecture suite: ARCH_PENDING.

## What was built
1. `docs/design-notes/TAX-2.md` (128 lines): the shape, storage, rounding rule, tax point, exemptions, how tax meets open items and line totals, rung and migration impact, silent-harm risks, and questions for the design read.
2. Migration `0079_document_tax.sql` (reserved 0080; the loader needs contiguous numbers and main ends at 0078, so the integrator renumbers). It adds three append-only, forced-RLS tables (assessment, line-component, component total) and `north_star_internal.tax_assess_document`, granted to no one.
   - The tax point is the declared date, falling back to the document date. A document with neither is refused; the clock is never used.
   - Each code row is held FOR SHARE in code-ID order. Each line takes the code version in force on the tax point.
   - Each component is rounded once per document, half away from zero, over the exact (unrounded) line products. Grand total = subtotal + tax.
   - Exemptions are per component and keep their reason. An exemption that matches nothing is refused.
3. `platform.open_item_assess_tax`, the open-item side's guard: it runs only for an issue grant for THIS record consumed in THIS transaction (the number allocator's rule). `platform.document_tax_read` answers only a membership that covers the assessment's company and holds the read grant.
4. `packages/postgres-provider/src/tax-catalog.ts`: `TAX_CATALOG_BINDINGS` (s1's four permissions plus `document_tax_read`) and the `PostgresTaxCatalog` caller (review, confirm, the three catalog reads, the document-tax read). Each call checks the policy binding, then the SQL checks the live grant again. The bindings are wired into the serving policy and the local demo's full role, so s1 is no longer fail-closed for a tenant role.

## Thin path (test/postgres/document-tax.test.ts)
- One declared document type, two lines of 10.10, GST 5% + PST 7%: subtotal 20.20, GST 1.01, PST 1.41, grand total 22.62. Rounding per line would give 1.02 + 1.42.
- Rate change: PST becomes 8% on 2026-07-01. A declared tax point of 06-30 takes 7% even with a document date of 07-05. A document date of 07-01 with no declared point takes 8% (1.62).
- Exempt line: PST 0.71, reason kept. Exempt party: PST 0.00. A typo'd component and a line not on the document are refused.
- Two companies: a reader scoped to company A cannot read B; a tenant-wide reader reads both; tenant B reads nothing.
- Guards: no grant, a grant from another transaction, a grant for another record, an assessment repeated, an inactive code and another tenant's code are each refused.
- Lock: a back-dated version of a code waits while an assessment holds it.
- Privileges: no runtime role holds a table privilege on the new tables.

## Rule 17
(a) A per-document tax assessment for ANY declared document type: per-component totals plus a grand total from the lines' amounts and catalog codes, at the tax point, kept as evidence; direction `output` or `input`. (b) It serves these unchanged: a rental invoice, a distributor invoice, a purchase bill (input tax; recoverable share kept for posting), a clinic invoice with an exempt party. (c) Narrower, below.

## What stays narrow
- Tax-exclusive only. No compounding, no determination rules (the line names its code), no PST self-assessment (deferred by ruling), no re-assessment after issue.
- Not wired yet, waiting on the design read: the `documentTaxes` v6 key (rung 62 reserved), its compile refusals, the open-item issue executor's call, header total fields, a Customize member with AI drafting support and eval cases (rule 12). No operation or query floor was taken.
- Recoverable amounts are not computed (the posting rule's job), and registrations are not consulted (design-note question).
- Ride-alongs b-h: the s1 record names them, but their text is in the orchestrator's mission files (`/home/rvham/2rain-missions`), which this cloud lane cannot read. NOT DONE; please send their text.

## Review focus
1. Rate date: is "declared, else document date, else refuse" the right tax point? Does FOR SHARE on each code row close the back-dated-version race (s1 has no future-only rule)?
2. Double rounding: exactly one `round` per component over `base × rate × 0.01` (multiplication, so no division scale loss). Does any path round a line?
3. Cross-company: the company is whatever the issue executor passes (the stored company under its header lock); the SQL cannot check it against the module row. Is that acceptable, as it is for `open_item_allocate_number`?
4. Exempt line taxed: an unmatched exemption is refused, and the CHECK `document_tax_exempt_zero` is a second layer (so it has no single-layer control).
5. Forgery: is the open-item-owned guard over a tax-owned, ungranted function the right seam for other issuing engines?

## Controls (test/evidence/TAX-2.expected-red.json)
`tax2-round-once`, `tax2-declared-first`, `tax2-rate-at-point`, `tax2-exemption-unmatched`, `tax2-read-company`, `tax2-grant-this-xact`, `tax2-grant-record`, `tax2-code-share-lock`.

## Owed before first tenant
- Rule 21(c): the preceding-binary proof is not built (no compiled key yet; owed once rung 62 lands).
- The starter rates stay `pendingOwner`; the owner verifies them.
- Wire `tax_provision_starter` into tenant provisioning (s1 gap, still open).

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "TAX-2", "base": "c682adf1ee99a1ef838e6b64ed0d97ee77578d2b", "head": "83157e087475d8cc460a8a92aa03649132798f48", "changedPaths": ["db/migrations/0079_document_tax.sql", "db/schema.snapshot.json", "docs/design-notes/TAX-2.md", "package.json", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/postgres-provider/src/tax-catalog.ts", "test/architecture/repository-hygiene.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/evidence/TAX-2.expected-red.json", "test/helpers/postgres-shard-estimates.json", "test/helpers/reachability-producers.ts", "test/postgres/document-tax.test.ts", "test/unit/tax-catalog-bindings.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/tax-catalog.ts", "name": "TAX_CATALOG_BINDINGS"}, {"path": "packages/postgres-provider/src/tax-catalog.ts", "name": "PostgresTaxCatalog"}]}
```
