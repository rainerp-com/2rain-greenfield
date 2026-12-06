# X14-SIGN-4A1 — A named contact signs the exact rental agreement version; a sealed receipt verifies offline
Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47637141329

Tier Critical (legal signature, keys, decision authority): `db/migrations/0128_contract_signatures.sql`. No stop taken; no product decision needed beyond O1-O9.
Stacked on `packet/X14-CUSTOMER-LINKS-S3` at `5f723d6d` (design brought in from `packet/X14-SIGN-DESIGN`). Tip `3dbb5d290` (last executable). No PR.

## Claims
1. A sign grant is live only while its pointer equals the obligation's; a same-bytes re-request kills earlier challenges (R2).
2. contact_sign binds the challenge's version, digest and consent to the obligation's under the header and obligation locks (R3); one signed outcome per pointer/position even past the writer (R4).
3. Only a ceremony the identity service verified signs (R5); the record's terms are rechecked with revision verification (R6).
4. A sign link discloses under View's terms (R13); a challenge opens only after this session read this version (R14).
5. Only the sealer login stores a seal (R8); the sealer login executes exactly its five functions and holds no table grant.
6. A void adds its own outcome embedding the original's SHA-256; both stay (R9). Re-request after a void is a new point.
7. The offline verifier: Ed25519 over the framed seal (R1), forward-only walk from a pinned root (R7), PDF hash (R11), revoked kid invalid with the key set (R12); anchor (b) alone prints the revocation-not-checked words.
8. The office Record verifies every seal before showing Signed or offering the bundle; a junk seal reads "cannot be verified" and is flagged (R15).

## Decisions
- Migration named 0128 on the branch: loadMigrations refuses a gap, so the reserved 0131 cannot run here; renumber-migrations.mjs sets the number at merge. Rung 88, shard 62 as reserved (RESERVED_POSTGRES_SHARDS lists 55, 57-61; drop 57 at merge, S3 now holds it).
- Slot schemaVersion stays 'v6' (a 'v7' literal would be a new canonical language version: one-way door).
- Consent digest: the API canonicalizes the released consent; SQL compares jsonb and hashes the bytes (consent_text_revisions.canonical_bytes).
- Receipt draft comes from SQL (signature_sign_body); the API canonicalizes it with receiptId and the DB-proposed occurredAt; contact_sign compares semantically.
- Ceremony reply, verification mark and counter go through identity-only SECURITY DEFINER functions, not column grants (no new table privilege).
- Sealer work: no live seal or a flagged seal; reseal mode takes a revoked kid. Rotation does not re-seal (automatic re-seal is 4b).
- Key events add 'root' and 'retire' kinds; signature_proposed_time is also granted to the identity login (staff void runs inside the staff passkey confirmation there).
- Staff void lower time bound is the database clock minus 5 s inside the passkey transaction (no staff ceremony id reaches the void writer).
- signer.displayName and onBehalfOf are both the contact's stored Party caption (design §1b); the typed name is the capture.
- Sealer history file is hash-chained JSON lines (not separately signed); a broken chain refuses start.
- document_module_fields returns files fields only, so a slot never reaches the upload limit path.
- Receipt library and ZIP writer live in packages/postgres-provider (shared by API, office gateway, sealer, verifier script).

## Controls (test/evidence/X14-SIGN-4A1.expected-red.json, 14)
x14-sign-pointer R2 · -digest-bound R3 · -one-outcome R4 · -ceremony-verified R5 · -source-current R6 · -seal-grant R8 · -void-preserve R9 · -disclosure R13 · -served R14 · -seal-checked R15 (PG, test/postgres/contract-signatures.test.ts); -seal-verify R1 · -anchor-forward R7 · -pdf-hash R11 · -revoked-kid R12 (unit, test/unit/signature-receipt.test.ts). x14-sign-seal-grant is pinned unclassified (GRANT). The ten S1 controls on the redefined contact_live_grant/contact_staff_terms/contact_staff_commit now target 0128. CLASSIFIED recounted by the test: 597.
Run https://github.com/rainerp-com/2rain-greenfield/actions/runs/47636612393 (evidence.yml, head 3dbb5d29077e): all 24 (14 new, 10 repointed S1) "killed with the declared reason ... and restored green"; R15 restored green with 23 passing.

## Gates
- Full CI green at 3dbb5d290: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47637141329 (85 jobs).
- Evidence files (PG journey + three unit files, green at 76d8d615a): https://github.com/rainerp-com/2rain-greenfield/actions/runs/47632571641; schema snapshots IDENTICAL (db and fresh-tenant replay) at 0b7fc1213, migration unchanged since: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47627248687.
- Local: tsc, eslint, prettier clean; preflight 13/14 and architecture 366/368 (the two lock-lease cases, root sandbox, as on main); PG journey 23/23.
- check-records (report-only in build mode) flags RECORD_CLAIM_RANGE_UNOWNED only if the head lacks `Packet:`; 3dbb5d290 carries it.

## Owed
- Browser spec for the contact Sign page on a virtual authenticator (the PG suite supplies the verifier result, as S3/S1).
- Operator doc page for receipt keys (the Record points at it); "Awaiting" line shows no recipient name.
- S3 advanced to `31af6118` (main merged; shards 56 and 57): merging it is mechanical (shard-list conflicts only).
- Tests-only rows not yet written: activation-vs-sign and revoke-vs-sign races, restore replay of the sealer file against a real DB (unit-covered with a fake DB), break-glass root end to end, tenant export of the key chain.

## Test it yourself (about ten minutes)
1. In Customize add a record type with Name, Currency, a Lines table (Description, Rate money) and a Customer link to Party; add a PDF template with the lines; add a signature slot (addDocumentField type signature with inline consent "revision 2"); under Documents and reports pick **Ask the recipient to sign**.
2. Create an agreement at CAD 480, generate the PDF; on the staff identity page choose **Request signature** with that version and confirm with passkey; hand the invitation to the enrolled contact.
3. On the phone: Read agreement, type the name, **Sign**, confirm with the passkey. The page shows the receipt; **Download signed receipt**.
4. Run `pnpm sealer` (RECEIPT_SIGNER_DATABASE_URL, RECEIPT_SEALER_DIR; first `pnpm sealer:init-root`), set NORTHSTAR_RECEIPT_ROOT_KIDS. The Record's Signatures section reads "Signed v1 by …" and lists the root key.
5. `node scripts/verify-signature-receipt.mjs bundle.zip --root <kid>` → valid — revocation not checked (no current key set supplied). Edit occurredAt in receipt.json → invalid. `pnpm sealer:rotate`, verify the original again → valid.
6. Change the rate: the line adds "record changed since". **Void signature** from the Record with a reason: both receipts show.

The claim covers the last executable commit; later commits are this record only.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"X14-SIGN-4A1","base":"5f723d6d7544fd5ec5744a4ca373d21b5d85e3a7","head":"3dbb5d29077e550347085c1f2792404e3cc0bb4b","changedPaths":[".github/workflows/ci.yml", "apps/api/src/contact-http.ts", "apps/api/src/contact-identity.ts", "apps/api/src/pilot-composition-root.ts", "apps/api/src/receipt-sealer.ts", "apps/api/src/staff-identity-http.ts", "apps/api/src/staff-main.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/customize-screen.ts", "apps/web/src/document-http.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0128_contract_signatures.sql", "db/schema.snapshot.json", "docs/design-notes/X14-CONTRACT-SIGNING.md", "docs/execution/packets/X14-SIGN-DESIGN.md", "docs/execution/reviews/X14-CONTRACT-SIGNING-design-confirm.md", "docs/execution/reviews/X14-CONTRACT-SIGNING-design-confirm2.md", "docs/execution/reviews/X14-CONTRACT-SIGNING-design-read.md", "package.json", "packages/canonical-model/src/document-template-schema.ts", "packages/canonical-model/src/documents.ts", "packages/canonical-model/src/formula-validation-bindings.ts", "packages/canonical-model/src/normalize.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/schemas.ts", "packages/compiler/src/documents.ts", "packages/compiler/src/projections.ts", "packages/customization/src/candidate.ts", "packages/customization/src/customer-link.ts", "packages/customization/src/patch.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/customization/src/upgrade-diagnostics.ts", "packages/dev-tooling/src/tenant-completeness.ts", "packages/postgres-provider/src/document-attachments.ts", "packages/postgres-provider/src/request-runtime-view-service.ts", "packages/postgres-provider/src/signature-receipt.ts", "packages/postgres-provider/src/stored-zip.ts", "packages/runtime/src/document-gateway.ts", "scripts/run-matrix.sh", "scripts/verify-signature-receipt.mjs", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/architecture/tenant-completeness.test.ts", "test/architecture/test-lock-observability.test.ts", "test/architecture/test-reachability.test.ts", "test/evidence/X14-CUSTOMER-LINKS-S1.expected-red.json", "test/evidence/X14-SIGN-4A1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/X14-SIGN-4A1.json", "test/helpers/reachability-producers.ts", "test/postgres/contract-signatures.test.ts", "test/unit/contract-signing-http.test.ts", "test/unit/customization-upgrade.test.ts", "test/unit/customization.test.ts", "test/unit/signature-receipt.test.ts", "test/unit/signature-slot-admission.test.ts", "docs/execution/packets/X14-SIGN-4A1.md"],"symbols":[{"path":"packages/postgres-provider/src/signature-receipt.ts","name":"verifyReceiptBundle"},{"path":"apps/api/src/receipt-sealer.ts","name":"sealBatch"},{"path":"packages/postgres-provider/src/document-attachments.ts","name":"PostgresDocumentGateway"},{"path":"apps/api/src/contact-http.ts","name":"contactHandler"}]}
```
