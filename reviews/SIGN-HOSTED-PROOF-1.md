Verdict: ACCEPT
47e6a265ef6762b4b85f7315d023cd823a9a7d9a

Packet read alone: `cacd284d7..47e6a265e`, 4 commits, 14 files, 1216 added lines. Read only; nothing was run.

## Blocking defects

None. No product code, migration, database grant, role or policy in the product changes, so the diff cannot store, post or disclose anything in a real company.

## The four questions

1. **Keys and secrets: clean.** All four commits were searched, the work-in-progress one included. The TLS key, invitation key, channel key and sealer keys are made at run time in the fixture's temporary directory, and `rm(dir, { recursive: true })` deletes it. No code logs a key. The root key ID is public.
2. **Security settings, permissions, grants: none changed in the product.** The new rows in `current_policy_permission_grants` are written by a test helper into the throwaway test database, to `staff-owner` only. They are recorded as the debt `fixtureGrantsSigningPermissions`, as design P5 allows. The primary key is (tenant, environment, role, permission), so the insert does fail once P1 grants them, as the record says. The withheld-settings list only grew.
3. **It runs the hosted composition, not the demo.** ERP, identity and contact start as `staff-main.ts <mode>`, the scanner as `staff-main.ts scanner`, the sealer as `receipt-sealer.ts start`. Each is its own process. `contact`, `scanner`, `identity` and the sealer each refuse any database login but their own. The demo identity setting is withheld. The only stand-in is the ClamAV socket. The one part that is not hosted is publishing the design, which the installer's service does; it is named as the debt `servicePublishesSigningDesign`.
4. **Words in the record: true, with the limits in notes 1 to 5.**

## Non-blocking notes (1 and 2 should be fixed the next time this test is touched)

1. **The forged answer never reaches the signature check.** `test/helpers/customer-signer.ts`, `forgeNextAnswer`, leaves out `userHandle`. `contact-identity.ts` `signFinish` compares `reply.response.userHandle` with the stored handle first and throws there, before `verifyAuthenticationResponse` runs.
   - Scenario: somebody drops `proof.verified &&` from `signFinish`. An answer with the right handle and 70 made-up signature bytes would then be stored as a signature, and this test would stay green.
   - I found no other test that runs the real `signFinish` with a bad signature: `contract-signatures.test.ts` supplies the result and `contract-signing-http.test.ts` uses a stand-in.
   - The record's sentence ("an answer made up from the prompt is refused") is literally true. The control's claim ("only for an answer the customer's passkey gave") is wider than what is shown.
   - Fix: copy the real `userHandle` from the sign-in answer into the forged one, so only the signature is wrong. Add a control that ignores `proof.verified`.
2. **The changed receipt is refused by the ZIP checksum, not by the seal.** The test changes one byte inside the stored ZIP and leaves its CRC-32 alone; `stored-zip-core.ts:108` throws before any seal is checked. Exit code 1 would come back even if the seal check were gone. The seal check does have its own unit tests (`signature-receipt.test.ts`, R1 and R11). Fix: rebuild the ZIP with `writeStoredZip` after the change and expect the seal's own words.
3. "Set only by the documented settings": `RECEIPT_SEALER_OPERATOR` is read by the sealer but is in no operations document. Add it to `receipt-keys.md`.
4. The services are started one by one, not through the `staff services` supervisor. The record says so for the sealer only.
5. The database URLs carry no password, so the test shows that each service uses its own login, not that another service is kept out of it. The record admits the matching limit for operating-system accounts; add this one beside it.
6. The comment in `customer-signing-services.ts` says every other process gets the root key ID; only ERP and contact do.
7. `receipt-keys.md` states ruling O3 as settled. The record rightly lists it under "Owner may change"; if the owner changes it, this paragraph must change too.
8. On a failure the test prints the customer page's address and a Playwright error may show an enrollment or invitation link. Those links work only against the deleted test database.
9. For the customer origin the one-for-one log fails with "a request reached the ERP beside the browser". The message names the wrong service.

## Controls

Both are genuine by reading, and each `original` text occurs once.
- `sign-hosted-no-passkey-answer`: removes the refusal after the whole ceremony check; the database then sees a verified ceremony. It proves the check as a whole, not the signature part (note 1).
- `sign-hosted-request-beside-browser`: sends one more POST to `/sign/`; the comparison takes out each entry once, so the extra one remains.
- No older control or test was re-pointed, weakened or removed. The new exemption in `owner-clicks.ts` covers one request, only after it was answered 201.

## Join notes (against `packet/BATCH-252` at 322a6f4b9)

- Shard `postgres-189` is already taken there by `staff-upgrade-settles.test.ts`: renumber, then run `regen-shared.mjs`. `ci.yml`, `package.json` and `run-matrix.sh` conflict for that reason.
- `staff-deployed-processes.ts` conflicts: keep both sides. 252 adds `STAFF_TRUSTED_INGRESS_ADDRESSES` to the withheld list and the `clientAddresses` option; this packet adds the signing settings and `deployedEnvironment()`.
- `staff-browser-fixture.ts` conflicts: `afterInstall` is the same hook on both sides; keep one declaration and one call, or the design is published twice.
- When P1 (DOC-GRANTS-1) joins, remove `fixtureGrantsSigningPermissions` in the same batch, or this test fails.
- `packet/BATCH-251L` has moved past this packet's base (now b242149d0).

## Not verified

- Nothing was run: the 129 s pass, the two red controls, 52/52 unit tests, `tsc`, lint and the 10/10 `staff-signin` run are the lane's word.
- That the 3 red lock tests in the architecture suite also fail on the untouched base.
- Peak database size (the record says it was not measured) and the time on a GitHub runner.
