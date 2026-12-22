# PORTAL-S1 — One record for one outside person: the link is built, but no owner can hold the right to use it

Status: STOP (the sharing link already exists; the owner cannot hold the right to share, and giving it is a new grant the brief does not allow)

Branch `packet/PORTAL-S1` from `packet/BATCH-251L` `cacd284d7`. Tier: Critical topic (outside access). No product code, migration, grant, permission or dependency changed. Tests, controls and this record only.

## What exists, what is missing
- **Exists (X14, SIGN-SLOT; on main).** Customize's `declareCustomerLink` (`packages/customization/src/customer-link.ts`) shares one record with one named person: look, approve or decline, send files, or sign. It is off until a design with a link is reviewed and goes live. Form and AI drafter both draft it.
- The person signs in with their own passkey on a separate web address. The link lasts at most 24 hours, opens once, and can be withdrawn on the record. Look means a dated PDF of the fields its template prints.
- **How a signer reaches a document today:** the same link with purpose `sign`; the record's button is "Request signature". Nothing to build.
- **Missing 1, the blocker.** Every step checks `northstar.contacts:permission.issue` or `.enroll` and one `customer_disclose_<field>` per printed field (`0116:123`, `:158`, `:344`; later copies in 0127, 0128, 0130). These are policy bindings only (`serving-gateways.ts:1143-1172`). No design declares them as permissions, and roles and the owner's seat are filled only from declared permissions (`staff_selected_grants`, 0216; `staff_owner_seat_sync`, 0192). So nobody receives them. All existing tests insert them with SQL (`test/helpers/customer-link-fixture.ts:459-481`).
- **Missing 2.** The same holds for `northstar.documents:permission.view`, `.download` and `.upload` (read in code, not run), which look and sign links also need. OWNER-PRINT-1 will meet the same gap.
- **Missing 3.** A link that shows chosen fields without a PDF template. The PORTAL-KIOSK design does this by showing live values, which is its door D1, not ruled.
- **From the quarry, nothing ported.** Its slices need new database roles (G0), a standing sign-in (door D2) and live values (D1). Its section 11 asks for owner rulings; none was found on main or in the 2026-12-11 decisions.

## Questions for the owner
1. **May approving a design with an outside link give the owner the right to use that link?** Recommended: yes. The design would declare the issue, enroll and per-field disclose permissions as "by name only" (`byNameOnly`, 0216). The owner's seat then holds them once the design is live. Admin's "all" does not include them; a colleague gets them only through a role that names them. The outside person gets nothing new.
2. **The same for seeing, downloading and adding files on records?** Recommended: yes, decided once for this and OWNER-PRINT-1. Without it the owner cannot make the PDF a link shares.
3. **Should the outside person see a dated copy or live values?** Recommended: keep the dated copy (X14's answer today). A page of chosen fields without a PDF can freeze the values when the link is issued. Live values mean any staff edit is visible outside at once.
4. **Keep the passkey and the 24-hour limit?** Recommended: yes. A plain link that opens for whoever holds it is easier, but a forwarded message would then expose the record.

After a yes to 1 and 2: declare the permissions when a link is added, remove the SQL grants from one journey, and have an owner share by clicking. After 3: the page without a PDF, as a follow-up.

## Claims
1. In a real verified design that contains a customer link, no staff role and not the owner's seat receives an issue, enroll or disclose right. New check in `test/postgres/customer-link-views.test.ts`. When question 1 is answered yes, this check must change on purpose.
2. Over the real contact web handler, a withdrawn link, an expired link and the real address of another link each answer exactly like an invented address (status, headers, body; page and document). New checks in the same test. Not covered: answer time.
3. The brief's four dangers on the existing link:

| Danger | Check |
| --- | --- |
| Withdrawn or expired link opens | `x14-revocation`, `x14-expiry`; new `portal-withdrawn-says-nothing` |
| Another record or company by changed address | `x14-task-address`, `x14-read-address`, `x14-reader-scope`, `x14-same-id-company` |
| A field not chosen is shown | `x14-field-disclosure` |
| The link reveals that a record exists | new `portal-withdrawn-says-nothing` |

## Controls (`test/evidence/PORTAL-S1.expected-red.json`)
- `portal-withdrawn-says-nothing`: skip the live check on the page; the withdrawn link names its purpose again.
- `portal-share-right-not-automatic`: add the issue right to every role; the grant check fails.

## Gates (cloud sandbox, Node 22.22.2, PostgreSQL 16)
- `customer-link-views` 1/1 on the unchanged base (201 s) and 1/1 with the new checks (186 s). `expected-red-live-target` 13/13.
- Typecheck, eslint and prettier clean on the touched files. `regen-shared --check` current. Expected-red validation OK (4877 entries).
- Controls run red and restored: both new ones, and `x14-expiry` because its assertion sits beside a new check.
- Not run: full CI (no dispatch), the other X14 controls in the table (their code and assertions are unchanged), the browser, upload, decision and signing link tests, and any owner journey by clicking.
- `BATCH-251L` had no new commits at the final fetch.

## Test it yourself (about five minutes, command line; no screen changed)
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/customer-link-views.test.ts` should end with 1 passed.
2. To see the gap, search `packages` and `db/migrations` for `northstar.contacts:permission`. Every hit checks the right or lists it; none gives it to anyone.

## Decisions
- No link code was changed: without question 1 an owner could not use it.
- The new checks sit in an existing test, so no new test file or shard.
- Installing the contact web address, its keys and the file scanner stays a hosting step (`docs/operations/staff-signin.md`, "Customer updates").
