# X38-STATEMENTS-S2 · Issue and retrieve a customer statement

Status: BUILT

CI tier: pending full

PR: none opened. A review follows.

Built on the design in `docs/design-notes/X38-STATEMENTS.md` and the binding design read (PROCEED WITH AMENDMENTS). Slice 1 (PR #182) supplies the live account reader this slice freezes.

## Claims

A clerk opens one customer's balances, previews the statement, issues it, and later downloads exactly the PDF that was issued, even after a payment has changed what the customer owes. If something changed, the clerk reviews and issues a corrected edition that links back to the one it replaces. Nothing is sent to the customer. Issuing means the PDF is published and stored; delivery needs its own receipt in a later slice.

- **Frozen capture.** Issuing takes the account's whole open-item set in one database snapshot, compares it with the digest the clerk reviewed, and writes the header, every line (with its ordinal and source), the edition claim and the issuer together. A payment, credit or void that commits first makes the issue refuse and ask for a new preview.
- **One edition per business key.** Uniqueness is on company, customer, currency, date and edition across every issuing definition, which is kept as evidence only. A correction names its predecessor, and one predecessor has one successor.
- **Published through DOCS.** The existing renderer, scan, SHA-256, version handle and publication receipt produce the PDF. A statement kind and its reader are admitted explicitly, with no by-name code. Money format is checked against the edition currency. Absent dates print as "No document date" and "No due date". Lines print in ordinal order.
- **Interrupted publication.** A capture whose publication did not finish stays pending and is resumed by its ID. Two clerks who both resume get the same version, reviewed template revision and printed company identity. An issued copy shows only after clean publication.
- **Retained authority.** The release, template, branding and every source dependency are stored with the capture, so a retired or rolled-back template does not hide an issued copy. Reading the header, the lines or the PDF re-checks the clerk's current right to each originating amount. A revoked amount blocks all three.
- **Limits.** 100 lines print. 101 gives a named refusal and never a shortened PDF. A population still targeted by the legacy receivables capability is refused at compile until it is reconciled.

## Evidence

- Local: TypeScript, ESLint on every touched file, and `test/unit/open-item-detail.test.ts` (9 pass).
- PostgreSQL and Chromium, `test/postgres/customer-statements.test.ts` (identical captures and two recovering clerks, reprint plus linked correction in a phone-width browser, two definitions competing for one edition, issue and void against capture, company scope and hidden credit, 100 and 101 rows, rollback and source-right revocation): earlier failing runs are why the packet has two fixes. The earlier runs found the zero-width link, which the browser step reported; after the fix the final [PostgreSQL and script-free Chromium run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47007102444) passes all seven subtests on `91f1545aa`.
- Architecture: `test/architecture/module-press-law.test.ts` passes with the one routed identity for the legacy refusal ([run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46990439836) for the press-law file, which passed on `7dcb3f150`).
- Expected-red controls (nine, each with a named kill): [all nine reproduce and restore on `d8002872d`](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47011461784). Two earlier control runs failed for test-side reasons that this finish fixed: a doubled dollar sign in a SQL replacement that String.replace collapsed (the migration then failed to parse), and a calendar-day read that the company-predicate mutation turned into a refusal before any subtest ran.
- Fix rounds in this finish: the compiler's legacy-receivables identity is registered as routed press debt; the statement action links collapsed to zero width on a phone (`overflow-wrap:anywhere` inside a shrink-to-fit grid track), which hid the review link from the browser, so the section now spans the grid row.

## Test it yourself

You need the repository with its PostgreSQL and Chromium test prerequisites, or ask the person who maintains the test server.

1. Open the app as the manager. Choose North, then All balances, then Aspen. You see 590 net, 450 overdue and 100 of unapplied credit, and a "Customer statements" panel.
2. Choose "Review statement". Check the totals (690 charges, 100 credit, 590 net) and the line count, then open the preview PDF. Check the lines run in order and the receipt with no date says "No document date" and "No due date".
3. Choose "Issue statement". The panel now lists "Edition 1 · Issued" with "Download original PDF". Download it and keep the file.
4. Apply the 100 credit to the overdue charge in the receivables screens. Refresh the account: net stays 590 and the live overdue is now 350.
5. Download the original PDF again. It still shows the 450 line and is byte for byte the same file.
6. Choose "Review corrected edition", open its preview (it shows the 350 line), then "Issue corrected edition". The panel lists Edition 2, marked as a corrected edition, and Edition 1 remains available.
7. Remove the clerk's right to see one source amount and retry the download, the header and the lines. Each is refused.

Automated: `node --import tsx test/postgres/customer-statements.test.ts` walks steps 1 to 7.

## Owed and review focus

- Reminders, collections and sending (slices 3 and 4) and the Customize authoring flow (slice 5) are not in this slice. Publication is not delivery.
- The legacy receivables refusal names `northstar.sales:capability.receivables` and is routed press debt; it disappears when that adapter reads declared open items (X35 and X37 cutover). Until then a company on that adapter cannot issue statements.
- Certification of a company's population is a definition-time declaration. Reconciling X35 cutover and X37 opening items for first-party coverage remains an owner step.
- Migration `0118` and surface reader 82 are provisional at main's top plus one and renumber at integration. The test volume may need the bigger DB setting as lineage grows.
- Review focus: the capture transaction (lock order, digest comparison, epoch and fence), the retained source-right check on header, children and PDF reads, the edition uniqueness and successor claims, and the resume path when two clerks recover after publication.
- The test file keeps a diagnostic that prints the page around a missing review link.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"X38-STATEMENTS-S2","base":"d98405be1437cf0f49f70a5a8602a705088d1318","head":"69a8d526fd533d17274ba54f3a9f370e4b823711","changedPaths":[".github/workflows/ci.yml","apps/web/src/component-registry.ts","apps/web/src/document-http.ts","apps/web/src/ledger-styles.ts","apps/web/src/surface-runtime.ts","db/migrations/0118_customer_statement_editions.sql","db/schema.snapshot.json","docs/design-notes/X38-STATEMENTS.md","docs/execution/packets/X38-STATEMENTS-S2.md","package.json","packages/canonical-model/src/customer-statement.ts","packages/canonical-model/src/document-template-schema.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/document-templates.ts","packages/compiler/src/documents.ts","packages/compiler/src/projections.ts","packages/customization/src/apply/document.ts","packages/postgres-provider/src/customer-statements.ts","packages/postgres-provider/src/document-attachments.ts","packages/postgres-provider/src/document-scan-stage.ts","packages/postgres-provider/src/document-template-sources.ts","packages/postgres-provider/src/serving-gateways.ts","packages/runtime/src/document-gateway.ts","packages/runtime/src/semantic-query-gateway.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/module-press-law.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/X38-STATEMENTS-S2.expected-red.json","test/fixtures/g2/language-conformance/decisions/X38-STATEMENTS-S2.json","test/fixtures/section-blocks-s1/golden-renders.json","test/helpers/customer-statement-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/customer-statements.test.ts","test/unit/open-item-detail.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/customer-statements.ts","name":"PostgresCustomerStatements"},{"path":"packages/canonical-model/src/customer-statement.ts","name":"statementField"},{"path":"packages/canonical-model/src/customer-statement.ts","name":"statementIssuePermission"},{"path":"packages/compiler/src/document-templates.ts","name":"compileDocumentTemplates"},{"path":"apps/web/src/component-registry.ts","name":"statementAccountActionsHtml"}]}
```
