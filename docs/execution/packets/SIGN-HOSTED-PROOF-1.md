# SIGN-HOSTED-PROOF-1 — A customer signs a contract in their own browser on the hosted pages

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730

**Known now (review round 1):** until this round no test in the repository would have noticed the passkey signature check being removed from `signFinish` (`contact-identity.ts`). The check was and is there. `contract-sign-browser` is now the only test that does; keep it in the full run.

Tests and test helpers only (RENTAL-JOURNEY-1, P5). Base `origin/packet/BATCH-251L` (`cacd284d7`). No product code, migration, permission, role or grant; no Critical path; no workflow dispatched.

**Start.** Exists: the signature engine (0130, 0138), the customer pages (`contact-http.ts`), the sealer, the offline verifier, and the deployed staff ERP and identity processes (`staff-deployed-processes.ts`). Missing: nobody had driven the customer's Sign page in a browser (X14-SIGN-4A1 lists it under "Owed"; its database test supplies the passkey result), and no test started `staff contact`, `staff scanner` or the sealer beside the staff pages. Slice: start all of them as a deployment does, and let an owner and a customer do the whole signature in two browsers. Follow-ups: under Filed.

## Claims (`test/postgres/contract-sign-browser.test.ts`)

1. Five services run, each its own process on its own database login, set only by the documented settings: ERP, identity, customer origin (`contact`), scanner, sealer; the hosting steps `contact-provision` and `sealer:init-root` run first. The only stand-in is the virus scanner behind the ClamAV socket.
2. The signed-in owner clicks in a customer and an agreement and presses Generate PDF on the staff ERP; the file the virus-scanner stand-in was shown, the file the customer reads and the file in the receipt have the same SHA-256. (This answers the design's open question 4: Generate PDF works with the real scanner process.)
3. The owner hands over an enrollment link and a signature request, each confirmed with the owner's passkey.
4. The customer uses a second Chromium that reaches and trusts only the customer origin, with their own virtual passkey: enroll, open, read, see the consent words, type the name, sign. The page says "Signed v1" with a sealed receipt.
5. With no passkey answer nothing is signed: a dismissed prompt sends nothing to sign; an answer with everything right (credential, user handle, challenge, origin, flags, counter) except the signature, which the same passkey gave for the sign-in, is refused and stores nothing. The test runs the service's own library on the stored answer: the reason is the signature.
6. The downloaded receipt passes `scripts/verify-signature-receipt.mjs` with the hosting company's root key ID (`valid`, `kind: signed`), and fails with another root key ("does not chain from a trusted root") or one changed letter in the signer's name in a bundle rebuilt as a valid ZIP ("the seal signature does not verify").
7. The owner's record then reads "Signed v1 by Morgan Ellison" and names the root key.
8. Every request the ERP and the customer origin received came from the owner's or the customer's page, one for one.

## Debts, by name (in `from-blank-debts.ts`, counted exactly, 1 each)

- `fixtureGrantsSigningPermissions`: the fixture writes to the owner's seat document view, download, upload and attach, contact issue and enroll, and disclosure of the three printed values. Goes with P1 (DOC-GRANTS-1); the insert then conflicts and the test fails until the debt is removed.
- `servicePublishesSigningDesign`: the record type, PDF template, signature slot and sign link are published by the installer's Customize service before the owner is invited; the signed-in pages have no form for them (P3).

## Owner may change

- O3 (ruling taken by the orchestrator, as recommended): the hosting company runs the sealer as its own account and gives the business the root key ID in writing. Stated as a hosting step in `docs/operations/receipt-keys.md`. In the test only the sealer process is given the key directory and the signer login. All processes run under one operating-system user there, so account separation itself is not proven. If the owner changes O3, the paragraph in `receipt-keys.md` changes too.

## Decisions

- Keys are made in the fixture's temporary directory and deleted with it; none is printed or committed. The root key ID is public.
- The customer origin has its own certificate, so the customer's browser cannot open a staff page.
- `afterInstall` in `staff-browser-fixture.ts` has the same name and place as on `packet/BATCH-252` (STORAGE-ON-1): keep one copy at the join.
- `owner-clicks.ts` (journeys' file, minimal edit): a `generate` step. The page never reads the body of the Generate answer, so Chromium keeps that request open; the step stops waiting for that one request once it was answered 201.
- Shard `postgres-189` is provisional; `package.json`, `ci.yml` and `run-matrix.sh` come from `regen-shared.mjs`.

## Controls (`test/evidence/SIGN-HOSTED-PROOF-1.expected-red.json`)

- `sign-hosted-no-passkey-answer`: skip the whole ceremony check -> "a signature was stored with no passkey answer".
- `sign-hosted-signature-checked` (new): ignore only the library's verdict on the signature -> the same words.
- `sign-hosted-altered-receipt-seal` (new): do not check the seal's signature -> "an altered receipt was accepted".
- `sign-hosted-request-beside-browser`: one signing request beside the browser -> "a request reached the customer origin beside the browser".

## Review round 1 (`reviews/SIGN-HOSTED-PROOF-1.md`, ACCEPT)

- Note 1 (made-up answer stopped at the user handle) and note 2 (changed receipt stopped at the ZIP checksum): fixed as claims 5 and 6 say.
- Note 3: `RECEIPT_SEALER_OPERATOR` is in `receipt-keys.md`. Notes 6 and 9: comment and message corrected. Note 7: said under "Owner may change".
- Note 8: a failure names the customer's page by kind only, never its address or a one-time link.
- Limits that stay (4, 5): the services are started one by one, not through the `staff services` supervisor. The database URLs carry no password, so the test shows each service uses its own login, not that another is kept out of it.

## Gates

Sandbox: PostgreSQL 16, Node 22.22.2, Chromium already on the machine; run again after the review, code at `88d4e39d3`.

- PostgreSQL: `contract-sign-browser` 1/1 (147 s, peak data directory 319 MB; `LINEAGE_INSTALL_VOLUME` is used); files sharing the edited helper: `owner-clicks-second-approver` 1/1, `owner-clicks-purchase` 1/1, `owner-clicks-sale` 1/1. `staff-signin` 10/10 before the review, not run again.
- Controls: all four red as declared and restored green, each in its own worktree. `expected-red validate` OK.
- Unit (from-blank-debts, signature-receipt, contract-signing-http, staff-services): 52/52. `tsc` 0 errors; ESLint and Prettier clean on touched files; `regen-shared --check` current.
- Architecture (hygiene, expected-red target, reachability, lock, egress): 70/73. The 3 reds are lock tests that fail the same way on the untouched base here ("matrix lock and legacy-process waits", two "cannot record its lease").
- Not run: full CI, hosted runners, the from-blank journeys and other files on the staff fixture.

## Test it yourself

1. Install PostgreSQL as the lane brief says, then `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/contract-sign-browser.test.ts` (a little over two minutes): `ok 1` and the phases.
2. To watch the customer: add `headless: false, slowMo: 300` to `launchCustomerBrowser` in `test/helpers/customer-signer.ts`.

## Filed

- The passkey checks at customer enrollment and sign-in (`contact-identity.ts`) have no named control for the signature either; not looked into here.
- Voiding a signature, recovering a contact and rotating the sealer's key are not driven in a browser here.
- After Generate PDF the record offers the signature request only once the page is loaded again.
- The sealer is not in the `staff services` list (design O3); it is started on its own, as `receipt-keys.md` says.
- P6 can reuse `customer-signing-services.ts`, `customer-signer.ts` and the `signing` option as they are; `contract-design.ts` goes when P3 lands.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "SIGN-HOSTED-PROOF-1", "base": "cacd284d75e0714d6a2b90c84a9d6dff62f288b3", "head": "88d4e39d31ba8b33b5ba3f9fe0810ce2f20fc3d6", "changedPaths": [".github/workflows/ci.yml", "package.json", "scripts/run-matrix.sh", "test/evidence/SIGN-HOSTED-PROOF-1.expected-red.json", "test/helpers/contract-design.ts", "test/helpers/customer-signer.ts", "test/helpers/customer-signing-services.ts", "test/helpers/from-blank-debts.ts", "test/helpers/owner-clicks-journey.ts", "test/helpers/owner-clicks.ts", "test/helpers/staff-browser-fixture.ts", "test/helpers/staff-deployed-processes.ts", "test/postgres/contract-sign-browser.test.ts"], "symbols": []}
```
