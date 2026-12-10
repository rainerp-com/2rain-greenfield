# PORTAL-KIOSK · A customer portal and a shop-floor kiosk, as generic blocks

Design only, tier **Critical** (identity and permissions). Base `origin/main` `506750fd`. Every
`file:line` below was read on that commit. Owner ruling 2026-12-10: close both gaps as generic blocks
that any Customize-built business can use. This note supersedes two "not in v1" lines:
X14's "General customer portals … remain outside X14" (`docs/design-notes/X14-CUSTOMER-LINKS.md:108`)
and TIME-CLOCK door 10 / Q8, "No shared-device mode" (`docs/design-notes/TIME-CLOCK.md:619`,
`docs/design-notes/TIME-CLOCK.md:641-643`).

**Building-blocks rule.** The plan adds behaviour that nearly every module needs as a primitive in the
language, not as per-tenant bodies (`docs/greenfield-north-star-erp-platform-plan.md:849-863`,
`docs/greenfield-north-star-erp-platform-plan.md:871-892`). A portal and a kiosk are head requirements:
rental, repair, distribution, fabrication and field service all ask for them. So each is one typed
Customize member set, compiled against the released catalogs, with no first-party special case.

**The two invariants this note does not bend.**

1. **The portal is a home, not a permission model.** It shows what the company exposed and opens the
   existing X14/X15 tasks. Every disclosure is the X14 disclosure check (issuer authority, per-field
   `customer_disclose_*` permission, current release, live record company), re-run on every read.
2. **A kiosk narrows, never widens.** A kiosk turn acts as the mechanic's own principal, through the
   mechanic's own permissions, intersected with a fixed kiosk ceiling. A device, a PIN or a roster row
   grants nothing.

---

## 1. Scenario

**Portal.** Northline Rentals repairs and rents lifts. Morgan is maintenance lead at Ridgeway Builders.
Staff enrolled Morgan's contact passkey last month for a quote approval (X14). Today the owner turns on
**Customer portal** for Morgan. Morgan signs in on a phone at the contact origin with the same passkey
and lands on **Ridgeway Builders at Northline Rentals**:

- **Waiting for you (2).** "Approve quote Q-63 (CAD 480)" and "Sign rental agreement RA-77 v3". Each
  row opens the existing X14 Task for that grant. Nothing new happens on that page.
- **Repair jobs (4).** Number, unit, status, "next visit". No technician notes, no margin: the owner
  exposed four fields of Repair job and nothing else.
- **Invoices (3).** Number, date, total, balance. INV-1182 shows "CAD 168.00 due · Pay" because staff
  prepared a pay link (X15).
- **Request service.** A form the owner chose: unit (from Morgan's company's units), problem, preferred
  date, photo. Submitting creates Service request SR-310 in state **Requested**, customer and contact
  filled by the server. The dispatcher sees it on the normal list.

Morgan cannot see another customer's jobs, a hidden field, a staff-only state, the assistant, or a
generic file download. If the owner un-exposes a field or the staff member who enabled the portal loses
the authority to disclose it, Morgan's next page load omits it.

**Kiosk.** The workshop has a tablet on the wall. The owner enrolled it last week as **Shop tablet ·
Bay 2** for company Northline. Ana, Ben and Carla are on its roster. At 07:58 Ben taps his name, types
his 6-digit PIN and sees **Ben Okafor · My jobs**: RO-1042 and RO-1043 (the W5 "mine" list). He taps
**Clock in to RO-1042**. The screen says "Ben Okafor clocked in to RO-1042 at 07:58" and returns to
the name list after 5 seconds. At 12:00 he taps his name, enters the PIN and taps **Clock out**. Someone
who watched him and tries guesses at 12:05 is stopped after 5 wrong PINs for 15 minutes on that tablet.
The time entries are the same TIME-CLOCK-1 rows, with "on Shop tablet · Bay 2" in their evidence.

The kiosk cannot approve time, correct time, open a customer, show prices, run any other move, or act
for anyone not on its roster. The owner can revoke the tablet from their phone; the next tap fails.

---

## 2. What exists (verified on `origin/main` `506750fd`)

| Fact | Where |
| --- | --- |
| Contact accounts are per tenant/environment/**company**/contact record, one per contact | `db/migrations/0116_customer_link_views.sql:15-23` |
| Contact credentials (passkey) per account generation and restore generation | `db/migrations/0116_customer_link_views.sql:24-30` |
| Grants: one record, one definition, issuer, release/fence, **≤ 24 h** | `db/migrations/0116_customer_link_views.sql:41-56` |
| Ceremony is for exactly one enrollment or one grant | `db/migrations/0116_customer_link_views.sql:57-67` (`num_nonnulls(...)=1` at :64) |
| A contact session is bound to one grant; one redemption per grant | `db/migrations/0116_customer_link_views.sql:68-76` |
| Append-only contact audit, immutable trigger, forced RLS, identity-only grants | `db/migrations/0116_customer_link_views.sql:77-103` |
| Recipient resolved in SQL from the stored relation under live issuer authority | `db/migrations/0116_customer_link_views.sql:107-140` |
| Per-field external disclosure: `…:permission.customer_disclose_<field>` | `db/migrations/0116_customer_link_views.sql:157-159` |
| Ceremony purposes `redeem`/`sign`; redeem consumes a grant-bound ceremony | `db/migrations/0130_contract_signatures.sql:22-29`, `:293-319` |
| Decide, Submit files, Sign stores | `db/migrations/0127_customer_link_decisions.sql:9`, `db/migrations/0128_customer_link_uploads.sql:17-46`, `db/migrations/0130_contract_signatures.sql:60` |
| Definition schema: purposes `view`, `decide`, `submitFiles`, `sign`; per-field `disclosedFieldIds` | `packages/canonical-model/src/document-template-schema.ts:104-148` |
| Customize member `declareCustomerLink` | `packages/customization/src/patch.ts:578-581` |
| Contact origin cookies and Task read | `apps/api/src/contact-http.ts:44-45`, `:397` |
| Card collection: staff-proofed, `proof` → `staff_decision_receipts` | `db/migrations/0117_hosted_card_collection.sql:47-70` (`:56`) |
| Staff accounts (`pending/active/inactive`), sessions ≤ 12 h | `db/migrations/0045_staff_signin.sql:21-30`, `:63-73` |
| Attempt buckets and the 15-minute window spender | `db/migrations/0045_staff_signin.sql:76-81`, `db/migrations/0049_staff_login_creation.sql:3-15`, `apps/api/src/staff-identity.ts:439-450` |
| Proof-consumed staff decision pattern (memberships) | `db/migrations/0118_staff_company_memberships.sql:153`, `:227` |
| Account-to-worker link, two live-unique indexes, history kept, resolver | `db/migrations/0123_staff_record_links.sql:3-18`, `:97-110` |
| "Mine" operands `currentUser`, `currentRecord` | `packages/canonical-model/src/surface-presentation-schema.ts:89-91` |
| Time writer reads the principal from the trusted context, HUMAN only, one lock per person | `db/migrations/0133_time_entries.sql:207`, `:215-220`, `:296` |
| Own clock-out authorised by principal alone; own open entries | `db/migrations/0133_time_entries.sql:361-372` |
| Trusted request context carries tenant, environment, principal, request ID — **no audience, assurance or ceiling** | `packages/runtime/src/request-context.ts:16-18`, `:73-78` |
| Caller-supplied identity names are refused at entry | `packages/runtime/src/request-context.ts:39-58` |
| A create takes its company from input (`legalEntityId`) | `packages/runtime/src/semantic-operation-gateway.ts:1796-1805` |

**What is missing.** (1) A contact session that is not bound to one grant. (2) A standing,
release-declared exposure of record types and fields to a contact. (3) A contact create path. (4) A
device principal and a low-assurance per-person factor. (5) A ceiling in the trusted request context.
Gaps 1–3 are the portal; 4–5 the kiosk. Gap 5 is shared.

---

## 3. Member shapes (Customize)

All members are add-only, strict, compiled against released IDs, offered by visual Customize and the
two-stage drafter in the same slice, and refused on unknown or wildcard targets.

### 3.1 `exposeToCustomerPortal` (one per record type)

```json
{
  "kind": "exposeToCustomerPortal",
  "schemaVersion": "northstar.portal-exposure/v1",
  "exposureId": "acme.ops:portal.repair_jobs",
  "label": "Repair jobs",
  "entityId": "acme.ops:entity.repair_job",
  "audience": { "kind": "contact", "relationId": "acme.ops:relation.job_contact" },
  "disclosedFieldIds": ["acme.ops:field.number", "acme.ops:field.unit", "acme.ops:field.status",
                        "acme.ops:field.next_visit"],
  "hiddenStates": ["acme.ops:state.draft"],
  "links": ["acme.ops:link.quote_approval", "acme.ops:link.agreement_sign"]
}
```

- `audience` is one of: `contact` (a to-one stored relation from the record to the contact type, as
  X14 requires) or `party` (`relationId` record → party **and** `contactPartyRelationId` contact →
  party; both to-one, both stored). No other path, no depth beyond 2 (plan F4 bound).
- `disclosedFieldIds` ≤ 32; each must be readable on the type and **not** internal; at read time each
  is re-checked against the live `customer_disclose_*` permission of the portal issuer (§5).
- `hiddenStates`: records in these lifecycle states are absent. Archived records are always absent.
- `links`: released `declareCustomerLink` definitions on the same type. The portal shows their open
  grants for this contact; it never issues one.

### 3.2 `addCustomerPortalForm` (create)

```json
{
  "kind": "addCustomerPortalForm",
  "schemaVersion": "northstar.portal-form/v1",
  "formId": "acme.ops:portal.request_service",
  "label": "Request service",
  "entityId": "acme.ops:entity.service_request",
  "createOperationId": "acme.ops:operation.service_request.create",
  "inputFieldIds": ["acme.ops:field.unit", "acme.ops:field.problem", "acme.ops:field.preferred_date",
                    "acme.ops:field.photos"],
  "serverFilled": { "contactRelationId": "acme.ops:relation.request_contact",
                    "partyRelationId": "acme.ops:relation.request_customer" },
  "linkChoices": { "acme.ops:field.unit": "acme.ops:portal.units" },
  "landingState": "acme.ops:state.requested"
}
```

- The create operation must be an ordinary `createRecordEffect` with no posting, stock, ledger or
  workflow effect and no confirmation; its initial state must equal `landingState`.
- `inputFieldIds` ⊆ the operation's writable inputs. Server-filled relations, company, numbers and any
  move-assigned (X6 W3) field are refused as input.
- A link field offers only records the contact can see through another exposure (`linkChoices` names
  it). No free search.
- A files field uses the FILES-STAGING staging route with the X14 scanner rule (pilot: no scanner, no
  publish).

### 3.3 `showPayOnCustomerPortal`

```json
{ "kind": "showPayOnCustomerPortal", "schemaVersion": "northstar.portal-pay/v1",
  "exposureId": "acme.ops:portal.invoices", "cardCollectionBinding": "acme.ops:entity.custom_card_receipt" }
```

The exposure's type must be the debit type of a released X15 card collection binding. v1 shows the
open balance and the hosted pay link of an existing **staff-confirmed** collection (status `awaiting`).
Starting a collection from the portal is P6 and an owner question (Q4).

### 3.4 `enableShopKiosk` (one per tenant release)

```json
{
  "kind": "enableShopKiosk",
  "schemaVersion": "northstar.kiosk/v1",
  "jobsViewId": "acme.ops:view.my_repair_jobs",
  "timeBlockIds": ["acme.ops:block.repair_time"],
  "jobFieldIds": ["acme.ops:field.number", "acme.ops:field.unit", "acme.ops:field.status"],
  "pinLength": 6
}
```

- `jobsViewId` must be a saved list view filtered by the W5 `currentRecord` operand
  (`packages/canonical-model/src/surface-presentation-schema.ts:91`).
- `timeBlockIds` must be released TIME-CLOCK blocks on the view's type.
- `jobFieldIds` ≤ 6, from the view's selected fields. Money-typed fields are refused.
- `pinLength` ∈ {6, 8}. 4 is refused (Q7).

Devices, roster and PINs are **not** release members: they are identity facts written only by the
identity process (§4.2). The release only declares what a kiosk turn may touch.

---

## 4. Storage and migration

One migration per slice, numbered at integration. Every table: tenant/environment (and company where
stated) composite keys, forced RLS on `north_star.tenant_id`/`environment_id`, `REVOKE ALL FROM PUBLIC`,
fixed `search_path`, purpose-specific `SECURITY DEFINER` functions, identity-only writers. Audit tables
use the existing immutable trigger (`refuse_staff_audit_change`). Tenant-completeness classification and
schema snapshots with each migration. Pre-tenant: a refused transition is a re-baseline (ADR-0066).

### 4.1 Portal

| Table | Rows and constraints |
| --- | --- |
| `contact_portal_access` | (tenant, env, company, account_id, access_id) · `issuer_id` → staff_accounts · `granted_at`, `revoked_at`, `revoked_by` · partial unique live row per account · no delete. The issuer's live authority is the disclosure authority (§5). |
| `contact_portal_sessions` | `handle_digest` PK (32 bytes) · account FK + `generation` · `access_id` FK · `authentication_id` UNIQUE → contact_ceremonies · `credential_id` · `authenticated_at`, `last_activity`, `absolute_deadline ≤ authenticated_at + 12 h`, idle 30 min · `restore_generation` · `revoked_at`. |
| `contact_ceremonies` (alter) | `purpose` adds `'portal'`; the `num_nonnulls(enrollment_digest,grant_id)=1` check becomes purpose-aware: `portal` has neither and requires `account_id`. |
| `contact_portal_requests` | submission_id · account, access, form_id, entity_id, created record_id · `request_key` unique per account · digest of input · receipt JSON · created_at. Append-only. |
| `contact_access_events` (alter) | event types `portal-signin`, `portal-signout`, `portal-grant`, `portal-revoke`, `portal-list`, `portal-view`, `portal-create`, `portal-refuse`. `grant_id` stays null for portal rows; `issuer_id` = portal issuer. |

Grants are **not** changed: no portal-scope grant exists. `contact_sessions` stays one-per-grant
(`0116:76`).

### 4.2 Kiosk

| Table | Rows and constraints |
| --- | --- |
| `kiosk_devices` | (tenant, env, company, device_id) · `label` 1–60 · `public_key` (P-256 SPKI, non-extractable WebCrypto key made on the device) · `enrolled_by`, `enrolled_proof` → staff_decision_receipts · `revoked_at/by` · `generation`. |
| `kiosk_device_sessions` | `handle_digest` PK · device FK + generation · `issued_at`, `expires_at ≤ issued_at + 24 h` · renewed only by a device-key signature over a server challenge · `revoked_at`. |
| `kiosk_roster` | (tenant, env, company, principal_id) live-unique · `added_by/at` (proof), `removed_by/at` · principal must be an active staff account **with a live W1 worker link**. History kept. |
| `kiosk_pins` | (tenant, env, principal_id, generation) · `pin_hash` (scrypt, per-row salt, identity-held pepper; never in runtime) · `set_by`, `method` (`self` / `attended`) · `disabled_at`, `disabled_reason`. One live row per principal. |
| `kiosk_turns` | `turn_digest` PK · device, principal · `started_at`, `expires_at ≤ started_at + 90 s` · `ended_at` · `actions ≤ 3`. |
| `kiosk_events` | append-only: `enroll`, `revoke`, `roster-add`, `roster-remove`, `pin-set`, `pin-reset`, `pin-fail`, `pin-lock`, `turn`, `turn-end`, `refuse`. No PIN, digest or handle in any column. |
| `staff_accounts` (alter) | `kiosk_only boolean NOT NULL DEFAULT false`: an account with no passkey that can act only through a kiosk turn (Q2). |

Attempts reuse `staff_attempts` buckets through `staff_spend_attempt`
(`db/migrations/0049_staff_login_creation.sql:3-15`), keyed by HMAC of category + identifier
(`apps/api/src/staff-identity.ts:439-450`). New categories in §6.3.

### 4.3 Request context ceiling (shared)

`TrustedRequestContext` gains a frozen, optional `ceiling` (`{ audience: 'kiosk', deviceId, turnId,
operationIds, queryIds }` or `{ audience: 'portal', accessId }`) set only by the entry adapter from a
server-resolved session (`packages/runtime/src/request-context.ts:73-78`). The trust service writes
`north_star.audience` and `north_star.ceiling_digest` beside `north_star.principal_id`. Every SQL entry
that accepts a kiosk or portal audience checks them; every other entry refuses a non-staff audience.
The gateway refuses any operation or query not in the ceiling **before** `authorizeOperation`, then runs
`authorizeOperation` as today (`packages/runtime/src/semantic-operation-gateway.ts:1802`).

---

## 5. Scoping

### 5.1 Portal — every read and every write, inside one PostgreSQL function

Session handle → live `contact_portal_sessions` (deadline, idle, restore generation) → account at its
current `generation` → live `contact_portal_access` → issuer is an active staff account with
`northstar.contacts:permission.issue` in this company (as `0116:121-124`) → current release pointer and
policy epoch `FOR SHARE` → exposure from the **active** release → record rows of that type **in the
session's company**, not archived, not in `hiddenStates`, whose audience path resolves to this
account's contact (`contact`) or to the contact's party (`party`) → fields = `disclosedFieldIds` ∩
{fields with live `customer_disclose_*` for the issuer} (`0116:157-159`).

- Nothing the caller sends selects a company, contact, party, entity, field or record set. A record ID
  in a detail URL is a lookup inside the resolved set; outside it the answer is the not-found sentence.
- A field that fails the disclosure check is omitted from list and detail (it is not an error), and the
  page says "Some details are not shared."
- A contact with accounts in two companies signs in per company (accounts are per company,
  `0116:15-23`); the sign-in page lists companies only after the passkey assertion.
- Waiting-for-you rows: open, unexpired, unrevoked `contact_grants` for this account whose definition is
  in the exposure's `links`. Opening one runs the existing redeem ceremony for that grant (Q1) and lands
  on the existing Task. Decide, upload, sign and receipt checks are unchanged.
- Create: the portal function sets the record's company = session company, contact relation = account
  contact, party relation = contact's party, then calls the released create operation through the
  gateway with the portal ceiling. The executing principal is the **contact's** principal (`HUMAN`,
  audience `portal`); the issuer is recorded as the authority. Staff permissions are never borrowed.

### 5.2 Kiosk — every request

Device cookie → live `kiosk_device_sessions` → live device at its generation → device company. A turn
adds: live roster row for that company → active staff account with a live W1 link
(`db/migrations/0123_staff_record_links.sql:97-110`) → live PIN row → unexpired, unended turn, action
count < 3. The trusted context then carries `principal_id` = the mechanic, `audience = kiosk`, and the
ceiling from the release's `enableShopKiosk`: the jobs view's query, the clock-in/clock-out operations
of `timeBlockIds`, and own clock-out (`0133:361-367`).

- The mechanic's own permissions still apply: clock-in still needs the operation and record-read
  permissions in the record's company (`0133` claim 2); a kiosk cannot make them true.
- The jobs list is the W5 list resolved for the mechanic, intersected with the device's company.
- The kiosk renders only `jobFieldIds`. A field the mechanic cannot read is omitted.
- No action without a turn. The name list itself is the roster's display names and nothing else.

---

## 6. Races, replay and limits

### 6.1 Portal

- **Sign-in vs. access revoke / account recovery.** Sign-in takes the account row and access row
  `FOR SHARE`; revoke and recovery take them `FOR UPDATE` and set `revoked_at` on all live portal
  sessions in the same transaction. A read that already holds the share lock finishes; the next is
  refused. Recovery bumps `generation` (`0116:19`), which kills every portal session.
- **Read vs. exposure change.** Each read pins the release pointer `FOR SHARE`; an activation waits or
  the read sees the new release. A→B→A needs no reissue: exposure is evaluated live, not stored.
- **Create retry.** `request_key` lock first, then receipt lookup, then the create (the TIME-CLOCK A2
  order). An identical retry returns the stored receipt only after the session, access and release
  checks pass (`authorizeBeforeReplay` rule). Same key, different digest: conflict. Two different keys:
  two requests (that is what the customer did).
- **Pay.** Two "Pay" taps open the same hosted link; the X15 `card_unresolved_invoice` index
  (`0117:69-70`) keeps one live collection per invoice.

### 6.2 Kiosk

- **Two turns for one person on two tablets.** Allowed; the time writer's per-person `FOR UPDATE`
  (`0133:296`) serialises the clock events, and the overlap rule decides.
- **Turn vs. device revoke / roster remove / PIN reset / W1 unlink.** Each writer locks the device or
  roster or PIN row `FOR UPDATE` and ends live turns; every action re-reads them `FOR SHARE` inside the
  time writer's transaction. A tap that resolved first completes; the next is refused.
- **Replay.** Each tap carries a fresh request key bound to the turn. An exact retry after a lost
  response returns the time receipt only while the device session and turn are live. A retry after the
  turn ended shows "Done. Tap your name to check." and the name list; the receipt is not shown to the
  next person at the tablet.
- **Device session theft.** The cookie alone is not enough to renew: renewal needs the device key
  signature. A copied cookie dies within 24 h; the owner's revoke kills it at once.

### 6.3 PIN brute-force limits (named constants; values for Q7)

| Constant | Bucket | Limit | Effect |
| --- | --- | --- | --- |
| `KIOSK_PIN_PERSON_DEVICE` | person × device | 5 failures / 15 min | That name is locked on that tablet for the rest of the window. |
| `KIOSK_PIN_PERSON` | person, all devices | 10 failures / 24 h | PIN disabled (`disabled_reason = 'attempts'`); owner reset or the person's own passkey reset. |
| `KIOSK_PIN_DEVICE` | device | 20 failures / 15 min | Tablet shows the locked screen until the window ends; owner notified on the Record of the device. |
| `KIOSK_TURN` | turn | 90 s, 3 actions | Turn ends; back to names. |

A success does not reset the person × device bucket's count of failures in the window (no
"guess-guess-login-guess" cycling). The PIN check runs in the identity process only; the hash and pepper
never reach the runtime role. Constant-time compare; a locked person still costs one hash so timing does
not reveal the lock. Every failure writes `pin-fail`; reaching a limit writes `pin-lock`.

---

## 7. Refusal sentences

| Case | Sentence (exact) |
| --- | --- |
| Portal: unknown, foreign, revoked, expired, wrong contact | "This page is not available. Contact the company that invited you." |
| Portal: record outside the set | "This item is not available to you." |
| Portal: field withheld | "Some details are not shared." |
| Portal: create refused by the form's rules | "{label} could not be sent: {field label} {reason}." |
| Portal: access revoked mid-session | "Your access to {company} has ended. Contact {company}." |
| Portal: pay not offered | "Payment for this invoice is not available here. Contact {company}." |
| Kiosk: wrong PIN | "That PIN did not match. Try again." |
| Kiosk: person × device locked | "{name} is locked on this tablet for 15 minutes. Use your phone or ask a lead." |
| Kiosk: person PIN disabled | "{name}'s PIN is turned off. Ask the owner to reset it." |
| Kiosk: device locked | "This tablet is paused for 15 minutes after too many wrong PINs." |
| Kiosk: device revoked or unknown | "This tablet is no longer set up. Ask the owner to set it up again." |
| Kiosk: not linked to a worker | "{name} is not linked to a worker. Ask the owner." (W1's `worker.notLinked`) |
| Kiosk: outside ceiling | "This can't be done on the shop tablet. Use your own sign-in." |
| Kiosk: time rule refusals | TIME-CLOCK's sentences, unchanged. |
| Customize: exposure of an internal field | "{field} is internal and cannot be shown to customers." |
| Customize: audience path not a stored to-one relation | "Customers can only see {type} through a saved link to their contact or company." |
| Customize: form operation with side effects | "{operation} does more than create a {type}, so customers cannot use it." |
| Customize: kiosk view not "mine" | "The shop tablet list must show the signed-in worker's own jobs." |

---

## 8. Tests and expected-red controls

Two tenants; two companies in one tenant; two contacts of two parties in one company; two mechanics;
two tablets. PostgreSQL races over independent connections with the real process roles. Each control
names the one check removed and the observation that must fail (ADR-0058).

| ID | Claim (silent harm if false) | Expected red: remove … → observe |
| --- | --- | --- |
| P-C1 | A contact sees only records whose audience path resolves to them | the audience join → Morgan's list contains Pat's job |
| P-C2 | A field without live `customer_disclose_*` is never disclosed | the per-field permission filter → margin appears in the detail JSON |
| P-C3 | Records of another company never appear | the session-company predicate → company B job listed |
| P-C4 | Revoked access stops the next read | the access-row liveness check → read after revoke returns rows |
| P-C5 | Recovery kills portal sessions | the generation match → old session reads after recovery |
| P-C6 | Portal create cannot set server-filled relations or company | the input allowlist → submitted `customer` of another party stored |
| P-C7 | Portal create cannot reach a posting/workflow operation | the compiler side-effect check → form bound to Issue compiles |
| P-C8 | Every portal read is audited before bytes leave | the event insert → `portal-view` count 0 after a read |
| P-C9 | Waiting rows only list this account's grants | the account predicate → Pat's grant in Morgan's list |
| P-C10 | The portal never issues a grant | (structural) the portal role has no EXECUTE on `contact_staff_commit` — grant inventory test |
| K-C1 | A kiosk turn acts only as the turn's principal | turn → principal binding → Ana's tap clocks Ben in |
| K-C2 | Outside-ceiling operations are refused | the ceiling check → a record update runs from a kiosk turn |
| K-C3 | A wrong PIN never opens a turn | the hash compare → turn row after wrong PIN |
| K-C4 | Brute force stops at 5 per person × device | the bucket spend → 6th guess evaluated |
| K-C5 | 10 failures across tablets disable the PIN | the person bucket → 11th guess on tablet 2 evaluated |
| K-C6 | A revoked device cannot act | device liveness in the time path → clock-in after revoke |
| K-C7 | Roster removal and W1 unlink stop the next tap | roster `FOR SHARE` recheck → removed mechanic clocks in |
| K-C8 | A copied device cookie cannot renew | the device-signature verify → renewal with cookie only |
| K-C9 | Kiosk-only accounts cannot sign in on the staff origin | the `kiosk_only` check in staff sign-in → passkey-less account gets a staff session |
| K-C10 | Time evidence names the device | the actor-envelope device field → receipt without device |
| S-C1 | Non-staff audiences are refused at every staff entry | the audience guard → portal session reaches `/api` staff route |

Ordinary tests (no control owed): refusal sentence snapshots, phone layout of portal home and kiosk
grid, idle timeout with an injected clock, drafter held-out cases with unfamiliar labels for each
member across rental, distribution, fabrication, logistics and field service.

---

## 9. Slices (each ends with "Test it yourself", under 10 minutes)

| Slice | Tier | Deliverable | Depends on |
| --- | --- | --- | --- |
| **G0** | Critical | Context ceiling + audience setting + guard on every non-staff SQL entry (§4.3), S-C1 | — |
| **P1** | Critical | Portal access grant/revoke (staff), portal sign-in/out on the contact RP, sessions, home with company name only | G0 |
| **P2** | Critical | `exposeToCustomerPortal`: list + detail, `contact` and `party` audiences, audit | P1 |
| **P3** | Critical | Waiting-for-you rows opening existing X14 Tasks | P2 |
| **P4** | Critical | `addCustomerPortalForm`: create with server-filled relations, files via staging + scanner | P2, FILES-STAGING-1 |
| **P5** | Standard | `showPayOnCustomerPortal` over staff-confirmed X15 collections | P2, X15-S1 |
| **P6** | Critical | Customer-started pay (only if Q4 says yes) | P5 |
| **K1** | Critical | Device enroll/revoke (owner proof), device key + 24 h renewing session, locked screen | G0 |
| **K2** | Critical | Roster, PIN set/reset, attempt limits, turns, name grid | K1, X6-W1 |
| **K3** | Critical | `enableShopKiosk`: My jobs + clock in/out through `time_apply` with device evidence | K2, TIME-CLOCK-1, X6-W5 |
| **K4** | Critical | `kiosk_only` accounts + attended first PIN | K2 |

P-slices and K-slices share only G0 and run in parallel after it (no shared mount chain beyond the
migration number).

**Test it yourself.**

- **G0.** `node --import tsx --test --test-name-pattern="non-staff audience" test/postgres/request-ceiling.test.ts`
  — a contact session hitting a staff route gets the staff sign-in page; the test lists each entry it
  probed.
- **P1.** On a Record with an enrolled contact choose **Customer portal → Turn on**, confirm with your
  passkey. On the phone open the contact origin, **Sign in**, use the contact passkey: you see the
  company name. Turn it off on the Record; reload the phone: "Your access to … has ended."
- **P2.** In Customize say "Let customers see their repair jobs: number, unit, status, next visit."
  Approve. Phone: the list shows only that contact's jobs and four columns. In Customize remove the
  disclosure permission for **unit**; reload: the column is gone, "Some details are not shared."
- **P3.** Issue a quote approval to the same contact. Phone home: "Waiting for you (1)". Tap it,
  passkey, approve. Office Record shows the decision as today.
- **P4.** "Let customers request service with unit, problem and a photo." Phone: submit. Office list:
  SR-… in **Requested**, customer and contact filled, photo clean. Submit twice with the same tap
  (airplane mode, retry): one record.
- **P5.** Prepare a pay link on an invoice (X15). Phone: invoice row shows **Pay**; pay in the
  provider's test page; reload: balance zero.
- **K1.** On the tablet open `/kiosk`, owner signs in with passkey on their phone and confirms
  **Set up this tablet**. Tablet shows the empty name grid. Revoke on the phone; tablet: "This tablet is
  no longer set up."
- **K2.** Add Ben to the roster; Ben sets a PIN on his phone. Tablet: Ben, PIN, turn opens. Enter 5
  wrong PINs: locked message; Ana can still use the tablet.
- **K3.** "Let mechanics clock in on the shop tablet from My repair jobs." Tablet: Ben → PIN → clock in
  to RO-1042. Office: RO-1042 Time list shows Ben, "on Shop tablet · Bay 2". Try any other action:
  there is no button; the API refuses with the ceiling sentence.
- **K4.** Owner creates **Dev Patel (shop tablet only)**, presses **Start first PIN**; Dev types the
  one-time code shown on the owner's phone into the tablet and picks a PIN. Dev cannot sign in at the
  staff origin.

---

## 10. Critical paths

`db/migrations/**` (every slice except P5), identity process files under `apps/api/src/` that write
contact or staff identity, `packages/runtime/src/request-context.ts`, the gateway's ceiling check,
`packages/platform-runtime/src/trust/**` (actor envelope gains audience, device, turn). A read of the
trunk is owed after G0+P1+K1 (identity surface) and before the first tenant.

---

## 11. One-way doors (owner rulings; recommended answers given)

1. **Audiences are closed:** `staff`, `contact` (grant), `portal`, `kiosk`. A fifth needs a ruling.
   Recommend accept.
2. **The portal's disclosure authority is the issuing staff member's live authority**, exactly as a
   grant's issuer. If that person loses it, portals they enabled show less or close. Recommend accept,
   with a staff **Transfer portal access** action (Q3).
3. **A kiosk turn executes as the mechanic's principal, with method `kiosk-pin` and assurance `low`,
   and the device ID in the evidence.** Time receipts made on a kiosk say so forever. Recommend accept.
4. **A PIN can never authorise a proof decision, a money movement, an approval, a correction, a
   signature or anything outside the kiosk ceiling.** Recommend accept.
5. **Portal records are customer-visible only by a stored to-one path (≤ 2 hops) to the contact or
   their party**; no rule-based or search-based exposure. Recommend accept.
6. **Exposure IDs, form IDs and the `northstar.portal-*/v1`, `northstar.kiosk/v1` schema versions are
   permanent.** Recommend accept.

## 12. Owner questions (each with the recommended answer; nothing waits)

- **Q1.** Opening a waiting task from the portal: one extra passkey tap (reuse the grant's redeem
  ceremony) or redeem from the portal session silently? **Recommend the extra tap in v1**: zero change
  to the grant model. A silent portal redemption can follow as its own small packet.
- **Q2.** May a mechanic exist with no phone and no passkey (kiosk-only)? **Recommend yes (K4)**: an
  owner-created `kiosk_only` staff account, linked to a worker by W1, first PIN set attended with a
  one-time code shown on the owner's screen. It can never sign in elsewhere.
- **Q3.** When the portal issuer leaves: close the portals or keep them? **Recommend they close at the
  next read** (door 2) and the staff Record shows "Portal for Morgan depends on Ana" with **Transfer**.
- **Q4.** May a customer start a card payment on their own? **Recommend not in v1 (P5 shows staff-
  prepared links only)**. Customer-started pay replaces the staff proof on `card_collections.proof`
  (`0117:56`) with a contact passkey assertion over company, invoice and amount: that is a money ruling
  and P6's own door.
- **Q5.** Portal visibility per contact or per customer company (`party` audience)? **Recommend both,
  chosen per record type** (§3.1): invoices usually per company, jobs often per contact.
- **Q6.** Should a portal form create land in a staff-review state? **Recommend required**: the form's
  operation must land in a declared non-final state; the compiler refuses a create whose initial state
  has outgoing posting moves without staff action.
- **Q7.** PIN length and limits. **Recommend 6 digits minimum, 5/15 min per person × tablet, 10/24 h per
  person, 20/15 min per tablet** (§6.3). 4-digit PINs refused.
- **Q8.** What may a kiosk show beyond My jobs? **Recommend only `jobFieldIds` of the jobs view and the
  person's own open clock.** No customer contact data, money, notes or files in v1.
- **Q9.** May a lead use the kiosk to clock someone else? **Recommend no** (TIME-CLOCK Q5 stands): each
  turn is one person's own PIN.
- **Q10.** Kiosk turn and device session lengths. **Recommend 90 s / 3 actions per turn, 24 h
  renewing device session, owner revoke at any time.**

## 13. Not verified (cloud lane)

No product code ran. Line citations were read on `506750fd`; behaviour claims about landed slices come
from their packet records and the SQL text, not from a live database. The plan's §5.11/§5.12 is read
as the building-blocks rule; no separately named rule was found.
