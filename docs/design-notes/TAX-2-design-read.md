# TAX-2 design read (Mythos, orchestrator-run) and orchestrator rulings

## Orchestrator rulings (2026-11-28)
- E8: YES, as recommended. tax_put_code refuses tax.versionBeforeAssessed when a live assessment line of that code has tax_point >= effectiveFrom. Corrections to an already-assessed period go through a later reviewed-override packet (named follow-up; not this packet).
- E12: YES. Input tax: recoverable = 0 when the company is not registered in the component's jurisdiction on the tax point. Output tax: refuse tax.companyNotRegistered for a non-exempt component with rate > 0 (charging a tax you are not registered for is wrong; fail closed and loud).
- Operation floor: 12 belongs to LINE-ROWS-1 and 13 to BILLING-1 s3b, so TAX-2 takes operation floor 14. Reader rung 62 stands. The migration becomes 0080 once DOCUMENT-POSTING's 0079 is on main (E1).
- Build mode: controls only for the silent-harm reds the read lists; no packet-own full run.

## Design read verdict (verbatim)

```
PROCEED WITH AMENDMENTS (E1-E13). The one design read (Mythos, rule 24.3). Read-only; nothing run. No further paper round: s2 builds on this branch.
Subject: origin/packet/TAX-2 code tip 83157e087 (record 06166ad0c) vs main c682adf1e. M2 = db/migrations/0079_document_tax.sql; M1 = 0072_tax_catalog.sql as on main
(the s1 review's line numbers have moved); T2 = test/postgres/document-tax.test.ts; exec = packages/postgres-provider/src/open-item-capability-executor.ts (main).
The arithmetic, tax point, exemption fall-through and tenant/company read are sound. Missing: columns and rows that are free today and costly once three append-only
tables are on main (currency, credit sign, a row per line, the recoverable figure, a void marker). E2-E6 land first, in one commit. E8 and E12 need a ruling.
REVIEW FOCUS 1-5
1. Rate date. "declared, else document date, else refuse; never the clock" is right (M2:107-110). FOR SHARE in code-ID order (M2:113-117) closes only the CONCURRENT
   race (writer holds the row FOR UPDATE, M1:240-241; M1:172 forces READ COMMITTED). NOT closed: a version committed AFTER an assessment with effective_from <= its
   tax point (M1:252 only needs "after the latest version"): E8. And a credit note with no declared point takes ITS OWN date, so it reverses at the new rate: E11.
2. Double rounding. No line is rounded: M2:131 is an exact numeric product; jsonb keeps numeric exactly. But round() runs in two statements (M2:155, :172) and nothing
   ties tax_total to the component rows (E5). A partly recoverable input component stores no recoverable amount, so posting would round again (E4).
3. Company as an argument. Acceptable: the trust line of open_item_allocate_number (0076:178-199); the executor passes the company of the row it holds locked
   (exec:834-840). Gap: document_tax_once (M2:30) keys on a caller-supplied entity string, so one issue can be assessed twice under two entity IDs (E2).
4. Exempt line taxed. Sound: the exemption decides the product (M2:131), unmatched refuses (M2:148-152), the CHECK is a second layer. Loose ends: lineId is uuid in
   the join (M2:144) but text at M2:95, :103, :151 (E6). A line whose code version has ZERO components (T6, M1:118) leaves no row: nothing records its code (E3).
5. Seam. Right: the tax function is granted to no one; each issuing engine guards with its own grant table. A third copy of the wrapper is HARDENING-PASS debt.
6. SHAPE (rule 17). Storage is general: no column names a document type; rental invoice, distributor invoice and purchase bill differ only in arguments (with E2-E4).
- The planned key does NOT fit its neighbours. open-item-schema.ts:16-48 already declares entityId, documentDateFieldId, lines{relationId, amountFieldId}, subtotal,
  total, currency, direction, side. documentTaxes repeats five under other names; two declarations of one fact can disagree and both compile. No "credit". E10.
- taxCodeFieldId as a uuid: code_id is gen_random_uuid per tenant AND environment (M1:238), so a template, an import, a promoted record or an AI draft cannot name a
  code. Use the code's business key (text, UNIQUE per tenant, M1:104), as design note B's tax_compute took `code` (CALENDAR-TAX-design.result.txt:68). E10.
- Party exemption: counterparty fields read through G1's resolver (engine-role-source.ts on packet/G1-ENGINE-ROLE-BINDING; not on main). Line exemptions first.
- Add to 17(c): a line-less taxed item refuses (M2:86); 500 lines; no negative line; tax in document currency only; Canada only; no certificate table.
7. SILENT HARM
- Wrong rate date: sound at issue; open after issue (E8) and on a credit note (E11).   - Double rounding: none today; E4, E5 keep it so.   - Exempt line: focus 4.
- Cross-company read: sound (M2:224-227: tenant from trusted context, company from the stored row, not-found and denied answer alike; tax-catalog.ts:185 checks again).
- Re-assessment after issue: append-only plus UNIQUE hold. But VOID (exec:1140-1215) leaves the assessment unmarked, so a later sum of output tax counts it (E9).
- Credit note sign: BROKEN. A credit note is a credit-side item with POSITIVE amounts (open-item-schema.ts:21-22; exec:881 refuses negative lines); it would be
  stored as positive `output` tax, indistinguishable from an invoice (E2).
- Multi-currency: only `scale` is stored; CAD 100 and USD 100 of GST add to 200 and nothing refuses. Design note B listed currency in the evidence (:64). E2.
- Note 11: (1) registration: E12. (2) numeric: acceptable; M2:93 caps a base at 30+6 digits. (3) party exemption: declared counterparty fields (item 6).
AMENDMENTS (on this branch, before merge; the migration is unmerged, so edit it in place)
E1  Number. DOCUMENT-POSTING s1 holds 0079 (TRAIN-AD). Once it is on main (not before: the loader needs contiguous numbers): rebase, rename to 0080, and fix the
    hard-coded paths (8 control `file` entries, test/unit/tax-catalog-bindings.test.ts:11, the record-claim).
E2  document_tax_assessments adds `currency_code text NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$')`, `effect text NOT NULL CHECK (effect IN ('charge', 'credit'))`,
    `CONSTRAINT document_tax_once_per_issue UNIQUE (tenant_id, environment_id, invocation_id)`. Amounts stay positive; `effect` is the sign. The executor fills both
    from the STORED currency and the declaration's side (debit = charge, credit = credit); direction: receivable = output, payable = input.
E3  New `platform.document_tax_lines` (tenant_id, environment_id, assessment_id, line_id, code_id, code_version, base; PK to line_id; FKs to the assessment and to
    tax_catalog_versions): one row for EVERY line, components or none. Move code_id, code_version and base there; line_components keeps the rates and FKs to it.
E4  document_tax_component_totals adds `recoverable numeric NOT NULL` = round(sum(unrounded * recoverable_percent * 0.01), scale), CHECK (recoverable BETWEEN 0 AND
    tax), and nullable `registration_id uuid` (E12). Posting uses recoverable and (tax - recoverable) and never rounds. (Design note B stored both amounts, :64.)
E5  Compute the per-component figures once into one value; tax_total and the component rows both read it. Red: tax_total = sum of component tax.
E6  Line IDs as uuid: `count(DISTINCT (x->>'lineId')::uuid)` at M2:95, the same cast at M2:103, `(d->>'lineId')::uuid = (x->>'lineId')::uuid` at M2:151. Drop `-?`
    from the base pattern at M2:93: the issue refuses negative lines (exec:881), E4's CHECK assumes it, and a discount line is a later, stated widening.
E7  Split: `north_star_internal.tax_compute_document(...)` is STABLE and lock-free and returns the figures. tax_assess_document keeps tax_require_writer and the
    FOR SHARE loop, calls compute, stores what it returns. A runtime-granted preview calls compute alone, so the rounding rule exists once. The issue input's `total`
    (exec:301, :885-886) is the grand total; issue refuses openItem.totalChanged when the assessed one differs (a rate change after the preview lands here).
E8  RECOMMENDED; needs the delegate's ruling (it refines T4's "no future-only rule", which was about the calendar). tax_put_code refuses `tax.versionBeforeAssessed`
    when a live (not withdrawn) assessment line of that code has tax_point >= effectiveFrom; the code row lock makes it exact. Known dead end: an advance-dated
    invoice with a payment applied cannot be voided (exec:1135-1137). Alternative: a reviewed override whose review shows the affected count. Red: 08-01, then 07-15.
E9  New append-only `platform.document_tax_withdrawals` (assessment PK, invocation_id), written by an open-item-owned guard bound to a VOID grant consumed in this
    transaction for this record. document_tax_read returns `withdrawn`. A void keeps its number and is not reissued, so UNIQUE per record stays.
E10 `documentTaxes: [{schemaVersion:'v6', entityId, lineTaxCodeFieldId, lineExemptionReasonFieldId?, lineExemptComponentsFieldId?, taxPointFieldId?,
    taxTotalFieldId, partyExemption?}]`. The entity MUST carry an issuing role (today: openItems with lines); line relation, line amount, document date, currency,
    subtotal, total, direction and side are read from it, never repeated. lineTaxCodeFieldId is a required text field holding the catalog CODE; the SQL resolves
    code_id under the share lock (replaces M1:441's "by ID"). taxTotalFieldId is core-written; totalFieldId becomes subtotal + tax. Compile refusals: no issuing
    role, no declared document date, a second entry for one entity, a tax total any input can write.
E11 A credit-side type that declares tax must declare taxPointFieldId; assessment refuses tax.taxPointMissing when effect = 'credit' and none is given (the person
    enters the original's tax point). 17(c): copying the original's code versions through a link is a later packet.
E12 Registration (note 11.1). Input: recoverable = 0 when the company has no registration in the component's jurisdiction on the tax point; that is design note B's
    standing rule (:88, :98): build it. Output: I recommend refusing `tax.companyNotRegistered` for a non-exempt component with rate > 0; NEW, needs a ruling.
E13 Record text. "s1 is no longer fail-closed" overstates: the bindings are in the serving policy (serving-gateways.ts:174), but PostgresTaxCatalog is constructed
    nowhere, so no request reaches the catalog. Say "a role can hold the grants; no route yet". Add item 6's 17(c) lines. Refresh the record-claim head.
8. SLICE 2, IN ORDER. 1. E2-E6 in one commit, T2 adjusted, schema snapshot regenerated. 2. E7. 3. E9, E11, E12 (and E8 as ruled) with their reds. 4. The s2
 ride-alongs, as CREATE OR REPLACE in this migration (0072 is on main and is not edited). Main's s1 controls that mutate the replaced bodies are RE-POINTED at the
 new file (the LEDGER-CAL-CONTROL precedent) and tax-catalog.test.ts follows. 5. canonical-model document-tax-schema.ts + document-tax.ts (E10 binder and refusals),
 normalize, rung 62. 6. Compiler: the tax block on the issue binding. That changes what the operation reader reads: take operation floor 13 (11 is
 DOCUMENT-POSTING's, 12 BILLING s3b's) and add it to NUMBER-RESERVATIONS.md. 7. exec #issue: after the line-set check and before the counter, build the lines from
 stored rows, call open_item_assess_tax, write subtotal, tax total, total = balance = grand; void calls the E9 guard. 8. Two-company PostgreSQL suite through the
 real executor: rental invoice, distributor invoice, purchase bill (input, recoverable), credit note, void. 9. A route or factory that constructs PostgresTaxCatalog;
 wire tax_provision_starter into provisioning. 10. Party exemption (after G1). 11. Customize member, drafter, evals (rule 12). 12. E1, then FIRST-TENANT-OWED rows.
 Not TAX-2: posting legs (after DOCUMENT-POSTING s1; the component ID is the ledger qualifier), the return, determination, self-assessment, currency conversion.
 New reds (silent harm only): credit effect stored; currency required; a zero-component line has its row; a second assessment of one invocation refuses; a void is
 marked; unregistered recovers 0; recoverable rounded once; mixed-case line ID; tax.noVersionInForce at M2:125 (T2:378 asserts it, no control); E8's as ruled.
S1 RIDE-ALONGS
a. DO IN S2 (half done: bindings exist, no caller is constructed; E13, step 9). Rung question re-asked: NO rung. The bindings are TS, not compiled content; an older
   binary has no binding for a tax permission, so authorize denies (current-policy.ts:226, `!binding`), and it never calls the SQL. `{legalEntityId}` is read (:625).
b. DO IN S2. Main has one control (tax-version-append-only) for four triggers: add version components, components, receipts; and one each for the new tables.
c. DO IN S2, re-aimed. Assessment does not resolve through tax_read_code, so the noVersionInForce control goes on M2:125 and one stays on M1:460. Add controls for
   tax_read_code across tenants (M1:449-450), tax.componentJurisdiction (M1:269), the review-step fence and grant (M1:372-376).
d. DO IN S2. tax_put_code refuses `tax.componentLabel` when the stored label differs from the reviewed one (M1:266), and `tax.componentJurisdiction` when the ID is
   in tax_starter_components under another jurisdiction. It matters more now: component_id keys every stored total.
e. SPLIT. Statute and verification in the starter receipt details: DO IN S2. Atomicity (M1:325 then :337): DROP (provisioning precedes users). Owner-verification
   migration: DEFER to FIRST-TENANT-OWED. "A later starter rate change never reaches a tenant that has the code": add that sentence to the record now.
f. DO IN S2, small. Allow `effective_to >= effective_from` (an empty range is never in force and overlaps nothing): a wrong number is closed on its start day and
   re-opened that day; rewrite control tax-registration-range, which asserts the opposite. Refuse an end before the latest tax point that stored it. No edit in place.
g. DO IN S2, text only: 17(c) says the ID holds a country and one subdivision, not a county or city. h. DROP for s1; this record's claim head is refreshed by E13.
NOT BLOCKING, both DO IN S2: a. controls on the create-branch date regexes (M1:299-302) and a "today" red. b. reds for an INACTIVE and an other-tenant company (M1:212-215).
SOUND: forced RLS, no table grant, pinned search_path, EXECUTE only on guard and read (M2:230-243); no lock cycle with tax_confirm. OWED AT MERGE: run 46193682141, architecture.
```
