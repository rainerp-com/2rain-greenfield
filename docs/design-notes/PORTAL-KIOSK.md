# PORTAL-KIOSK · A customer portal and a shop-floor kiosk, as generic blocks

> **Historical; no record replaced it and its slices are not built.** The owner has not decided whether this continues; nothing here is a promise. One-record outside links exist separately (`packages/customization/src/customer-link.ts`).**
>
> Carried by NOTES-CARRY-1 from `packet/PORTAL-KIOSK-DESIGN` `aa427e11f`. The text below is as written then: its status,
> line numbers and plans are not current. Records and reviews it names may exist only on that branch.

Design only, tier **Critical** (identity and permissions). Base `origin/main` `506750fd`. Every
`file:line` below was read on that commit with `git show origin/main:<path>`. Owner ruling 2026-12-10:
close both gaps as generic blocks that any Customize-built business can use. **Amended 2026-12-10**
with all 28 amendments and nine false-claim corrections of the design read
(`docs/execution/reviews/PORTAL-KIOSK-design-read.md`); the mapping is §14. Each amendment is
marked in place as **[A*n* · slice]**: the slice it gates. **Round 2 (2026-12-10)** folds the 11 items of
the confirm read (`docs/execution/reviews/PORTAL-KIOSK-confirm.md`) and its orchestrator ruling, marked
**[R*n* · slice]**; the mapping is §15. No further confirm read; the G0 build gets a Critical code read
that checks R1-R3 in code and controls. Round-2 citations were re-read with `git show origin/main:<path>`
on `1875077f`; every range cited in the note still matches there.

This note supersedes these "not in v1" lines:
X14's "General customer portals … payment links … remain outside X14"
(`docs/design-notes/X14-CUSTOMER-LINKS.md:108`, both halves: portals and payment links **[A19 · P5]**),
X14 open question 2's reviewed-snapshot boundary for the portal only
(`docs/design-notes/X14-CUSTOMER-LINKS.md:103`, door D1 **[A10 · P2]**), X14 open question 4's
reservation of new-record intake (`docs/design-notes/X14-CUSTOMER-LINKS.md:105`, door D3 **[A18 · P4]**),
and TIME-CLOCK door 10 / Q8, both halves: "No shared-device mode **and no worker without a sign-in**"
(`docs/design-notes/TIME-CLOCK.md:619-620`, `docs/design-notes/TIME-CLOCK.md:641-643`; door D5
**[A28 · K4]**).

**Building-blocks rule.** The plan adds behaviour that nearly every module needs as a primitive in the
language, not as per-tenant bodies (`docs/greenfield-north-star-erp-platform-plan.md:849-863`,
`docs/greenfield-north-star-erp-platform-plan.md:871-892`). A portal and a kiosk are head requirements:
rental, repair, distribution, fabrication and field service all ask for them. So each is one typed
Customize member set, compiled against the released catalogs, with no first-party special case.

**The two invariants this note does not bend.**

1. **The portal is a home, not a permission model.** It shows what the company exposed and opens the
   existing X14/X15 tasks. Every disclosure goes through **a new portal reader that applies X14's
   issuer authority and the same per-field `customer_disclose_*` permission IDs**, live on every read
   (§5.1). It is a new disclosure path with its own checks, tests and controls, not "the X14 check
   re-run" **[A10 · P2]**.
2. **A kiosk narrows, never widens.** A kiosk turn acts as the mechanic's own principal, through the
   mechanic's own permissions, inside a fixed kiosk ceiling. A device, a PIN or a roster row grants
   nothing.

**The ceiling fails closed [A1 · G0].** Neither audience is staff authority narrowed by a guard list.
Each runs on **its own database role** (`north_star_portal`, `north_star_kiosk`), shaped like
`north_star_contact` (`db/migrations/0116_customer_link_views.sql:3`): `LOGIN NOINHERIT`, no table
privileges, `EXECUTE` only on that audience's purpose-built `SECURITY DEFINER` wrappers. Every write is
a purpose-built SQL writer in the 0127 shape (`db/migrations/0127_customer_link_decisions.sql:175`,
trust rows `HUMAN` at `:274-286`). A staff entry someone forgets to guard is simply not granted to these
roles, so it is unreachable; nothing depends on a list being complete.

**"Not granted" means effective privilege, PUBLIC included [R1 · G0].** Main revokes `EXECUTE` from
`PUBLIC` function by function (`db/migrations/0116_customer_link_views.sql:246`, `:460`, `:477`;
`db/migrations/0048_document_attachment_authority.sql:219`) and sets no `ALTER DEFAULT PRIVILEGES`
in the files read (0001, 0002, 0007, 0008, 0048, 0116, the migration runner). The new roles hold `USAGE`
on schema `platform`, so a later function whose author forgets the `REVOKE` is callable by them. The
ceiling is therefore proved by effective-privilege tests (S-C1), not by the roles' own ACL entries and
not by each migration remembering a line.

---

## 1. Scenario

**Portal.** Northline Rentals repairs and rents lifts. Morgan is maintenance lead at Ridgeway Builders.
Staff enrolled Morgan's contact passkey last month for a quote approval (X14). Today the owner turns on
**Customer portal** for Morgan and confirms with their passkey; the confirmation names Northline,
Morgan, Ridgeway Builders and "passkey enrolled 2026-11-12 by Ana" **[A7 · P1]**. Morgan signs in on a
phone at the contact origin with the same passkey and lands on **Ridgeway Builders at Northline
Rentals**. There is no company chooser: the passkey belongs to one account in one company
**[A5 · P1]**.

- **Waiting for you (2).** "Approve quote Q-63" and "Sign rental agreement RA-77 v3". Each row shows the
  link label and only fields the exposure discloses (no amount unless the quote's total is a disclosed
  field) **[A13 · P3]**. Each opens the existing X14 Task for that grant. Grants live at most 24 hours and
  redeem once (`db/migrations/0116_customer_link_views.sql:55`, `:76`): a row disappears within a day of
  issue, and a row already opened on another device shows "Opened on another device. Ask Northline to
  send it again." **[A14 · P3]**.
- **Repair jobs (4).** Number, unit, status, "next visit". No technician notes, no margin: the owner
  exposed four fields of Repair job and nothing else. "Unit" shows the unit's title only because the
  unit type's title field is itself disclosed **[A11 · P2]**.
- **Invoices (3).** Number, date, total, balance. INV-1182 shows "CAD 168.00 due · Pay" because staff
  prepared a pay link (X15) for Ridgeway's own collection; it expires 23 hours after staff prepared it
  (`db/migrations/0117_hosted_card_collection.sql:58`) **[A19 · P5]**.
- **Request service.** A form the owner chose: unit (from Ridgeway's units), problem, preferred date,
  photo. Submitting creates Service request SR-310 in state **Requested**, customer and contact filled by
  the server, created by Morgan's contact account. The dispatcher sees it on the normal list, problem text
  shown as plain text **[A15–A18 · P4]**.

Morgan cannot see another customer's jobs, a hidden field, a state the owner did not list as visible,
the assistant, or any file. If the owner un-exposes a field or the staff member who enabled the portal
loses the authority to disclose it, Morgan's next page load omits it. If a clerk moves Morgan's contact
record to Summit, Morgan's portal closes until the issuer confirms again **[A9 · P2]**.

**Kiosk.** The workshop has a tablet on the wall. The owner enrolled it last week as **Shop tablet ·
Bay 2** for company Northline: the tablet showed the code `K7-4Q`, the owner typed it on their phone and
confirmed **[A20 · K1]**. Ana, Ben and Carla are on its roster. At 07:58 Ben taps his name, types his
6-digit PIN and sees **Ben Okafor · My jobs**: RO-1042 and RO-1043 (the W5 "mine" list, Northline only).
He taps **Clock in to RO-1042**. The screen says "Ben Okafor clocked in to RO-1042 at 07:58"; the turn is
over at that moment and the screen returns to the name list **[A24 · K2]**. At 12:00 he taps his name,
enters the PIN and taps **Clock out**. Someone who watched him and tries guesses at 12:05 is stopped
after 5 wrong PINs in any 15 minutes on that tablet; Ben's next good turn says "2 wrong PIN attempts
since your last sign-in" and the owner is told **[A21 · K2]**. The time entries are the same
TIME-CLOCK-1 rows, with "on Shop tablet · Bay 2" and method `kiosk-pin` in their evidence.

The kiosk cannot approve time, correct time, open a customer, show prices, run any other move, or act
for anyone not on its roster. The owner can revoke the tablet from their phone; the next tap fails.

---

## 2. What exists (verified on `origin/main` `506750fd`)

| Fact | Where |
| --- | --- |
| Separate contact database role, `LOGIN NOINHERIT`, EXECUTE only on named readers | `db/migrations/0116_customer_link_views.sql:3`, `:248`, `:478` |
| Contact accounts are per tenant/environment/**company**/contact record, one per contact | `db/migrations/0116_customer_link_views.sql:15-23` |
| Contact credentials (passkey) per account generation and restore generation; `credential_id` globally unique | `db/migrations/0116_customer_link_views.sql:24-30` |
| Grants: one record, one definition, issuer, release/fence, **≤ 24 h** | `db/migrations/0116_customer_link_views.sql:41-56` (`:55`) |
| Ceremony is for exactly one enrollment or one grant | `db/migrations/0116_customer_link_views.sql:57-67` (`num_nonnulls(...)=1` at :64) |
| Ceremony purposes `redeem`/`sign`, and `contact_ceremony_sign_terms`: non-redeem rows need grant, account and credential | `db/migrations/0130_contract_signatures.sql:22-29` (`:27`) |
| Redeem refuses a non-`redeem` ceremony | `db/migrations/0130_contract_signatures.sql:293-319` (`:312`) |
| A contact session is bound to one grant; one redemption per grant | `db/migrations/0116_customer_link_views.sql:68-76` |
| Append-only contact audit; `entity_id`, `record_id`, `definition_id`, `release_id` NOT NULL; immutable trigger | `db/migrations/0116_customer_link_views.sql:77-103` (`:82`, `:89-90`) |
| Recipient resolved in SQL under live issuer authority: issuer installed as principal, `issue` permission, `document_fields(...,'view')` on the type, contact record not archived | `db/migrations/0116_customer_link_views.sql:107-140` (`:119-124`, `:136-139`) |
| Live-grant test: account `FOR UPDATE`, generation, revoke, realm, recipient binding, version, expiry | `db/migrations/0116_customer_link_views.sql:172-193` (`:187-190`) |
| Per-field external disclosure: `…:permission.customer_disclose_<field>` | `db/migrations/0116_customer_link_views.sql:157-159` |
| Recover needs `issue` and `enroll`, bumps the account generation | `db/migrations/0116_customer_link_views.sql:123`, `:338`, `:343-344`, `:379` |
| Record activity reader granted to the runtime role, keyed on the principal setting | `db/migrations/0116_customer_link_views.sql:445-461` |
| Usernameless contact sign-in: resident key required, no `allowCredentials`; credential lookup by ID | `apps/api/src/contact-identity.ts:367`, `:372-376`, `:481-490` |
| Decide: purpose-built SQL writer, refuses moves that fire workflow triggers, records `HUMAN` / `account_id` | `db/migrations/0127_customer_link_decisions.sql:9`, `:121-123`, `:175`, `:274-286` |
| Customer uploads keyed by grant | `db/migrations/0128_customer_link_uploads.sql:17-20` |
| Sign store | `db/migrations/0130_contract_signatures.sql:60` |
| FILES-STAGING: staged by the staff principal from `document_identity()`, granted to the runtime role | `db/migrations/0136_files_form_staging.sql:14`, `:124`, `:175-188`, `:214` |
| Definition schema: purposes `view`, `decide`, `submitFiles`, `sign`; per-field `disclosedFieldIds` | `packages/canonical-model/src/document-template-schema.ts:104-148` |
| Customize member `declareCustomerLink` | `packages/customization/src/patch.ts:578-581` |
| Contact origin cookies `__Host-contact-flow`, `__Host-contact-session`; Task read | `apps/api/src/contact-http.ts:44-45`, `:397` |
| Card collection: staff-proofed, `party` column, 23-hour expiry | `db/migrations/0117_hosted_card_collection.sql:47-70` (`:54`, `:56`, `:58`) |
| Checkout session revealed only to the staff actor who confirmed it | `db/migrations/0117_hosted_card_collection.sql:610` |
| Staff accounts (`pending/active/inactive`), sessions ≤ 12 h | `db/migrations/0045_staff_signin.sql:21-30`, `:63-73` |
| Staff invitation kinds `bootstrap`, `invite`, `recover`, `spare` | `db/migrations/0045_staff_signin.sql:46` |
| `staff_attempts`: one fixed window per bucket; the spender counts **every call** in a hard-coded 15-minute window | `db/migrations/0045_staff_signin.sql:76-81`, `db/migrations/0049_staff_login_creation.sql:3-15` (`:9-13`), `apps/api/src/staff-identity.ts:439-450` |
| Non-regressing observed clock (refuses a backward step) | `db/migrations/0047_staff_session_integrity.sql:30-49` |
| Authority is the principal setting alone: `document_identity()`, `document_granted` joins memberships on it | `db/migrations/0048_document_attachment_authority.sql:37-42`, `:44-51` |
| RLS keys on the principal setting | `db/migrations/0002_trusted_request_context.sql:33`, `db/migrations/0025_current_authorization.sql:113-150` |
| Memberships are per staff principal; a contact account has none | `db/migrations/0025_current_authorization.sql:51` |
| The serving process sets the principal setting per transaction | `packages/postgres-provider/src/request-context.ts:972`, `:995` |
| Proof-consumed staff decision pattern (memberships) | `db/migrations/0118_staff_company_memberships.sql:153`, `:227` |
| Account-to-worker link, two live-unique indexes, history kept, resolver | `db/migrations/0123_staff_record_links.sql:3-18`, `:97-110` |
| "Mine" operands `currentUser`, `currentRecord`; executor resolves `currentRecord` through a to-one relation to the account-link entity | `packages/canonical-model/src/surface-presentation-schema.ts:89-91`, `packages/runtime/src/list-behavior/index.ts:580-587` |
| Time writer reads the principal from the setting, HUMAN only, one lock per person | `db/migrations/0133_time_entries.sql:207`, `:215-220`, `:296` |
| Clock-in takes the company from the record | `db/migrations/0133_time_entries.sql:265-273` |
| Own clock-out authorised by principal alone; own open entries | `db/migrations/0133_time_entries.sql:223-232`, `:361-363`, `:375` |
| Trusted request context carries tenant, environment, principal, request ID — no audience, assurance or ceiling | `packages/runtime/src/request-context.ts:16-18`, `:73-78` |
| Caller-supplied identity names are refused at entry | `packages/runtime/src/request-context.ts:39-58` |
| A create takes its company from input (`legalEntityId`) | `packages/runtime/src/semantic-operation-gateway.ts:1796-1805` |
| X6: row access "comes later" | `docs/design-notes/X6-WORKERS.md:3` |

**What is missing.** (1) A contact session that is not bound to one grant. (2) A standing,
release-declared exposure of record types and fields to a contact. (3) A contact create path. (4) A
device principal and a low-assurance per-person factor with a failure-counting limiter. (5) Database
roles, origins and cookies for two non-staff audiences. Gaps 1–3 are the portal; 4 the kiosk; 5 is
shared (G0).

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
  "audience": { "kind": "contact", "relationId": "acme.ops:relation.job_contact",
                "partyRelationId": "acme.ops:relation.job_customer" },
  "disclosedFieldIds": ["acme.ops:field.number", "acme.ops:field.unit", "acme.ops:field.status",
                        "acme.ops:field.next_visit"],
  "visibleStates": ["acme.ops:state.scheduled", "acme.ops:state.in_progress", "acme.ops:state.done"],
  "sortFieldIds": ["acme.ops:field.number", "acme.ops:field.next_visit"],
  "links": ["acme.ops:link.quote_approval", "acme.ops:link.agreement_sign"]
}
```

- `audience` is one of: `contact` (a to-one stored relation from the record to the contact type, as
  X14 requires) or `party` (`relationId` record → party; the contact → party step is the release-level
  relation of §3.5, never named per exposure **[R4 · P1]**). No other path, no depth beyond 2 (plan F4
  bound). An exposure that names its own `contactPartyRelationId` is refused. For `contact`,
  when the type has a stored to-one relation to the contact's party type, `partyRelationId` is
  **required** and the record's party must equal the access row's pinned party **[A9 · P2]**.
- `disclosedFieldIds` ≤ 32; each must be readable on the type and **not** internal; at read time each
  is re-checked against the live `customer_disclose_*` permission of the portal issuer (§5.1). The
  compiler refuses **[A11 · P2]**:
  - file, signature and generated-document field types (no file leaves through the portal in v1);
  - a relation field unless the target type's title field passes its own disclosure check at read time
    (the reader omits the caption otherwise; it never prints an undisclosed title).
- `visibleStates` is an **allow-list** **[A11 · P2]** (replaces `hiddenStates`). A state added later is
  invisible until the owner lists it. The compiler refuses a release in which any state of an exposed
  type is neither in `visibleStates` nor in the exposure's generated `notShownStates` list, so every
  new state is a visible decision in the Customize preview. Archived records are always absent.
- `sortFieldIds` ⊆ `disclosedFieldIds`; filters and counts likewise only on disclosed fields. Sort,
  filter and count are resolved by the server from IDs; any other ID is refused **[A11 · P2]**.
- `links`: released `declareCustomerLink` definitions on the same type. The portal shows their open,
  live grants for this contact (§5.1); it never issues one.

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
  "landingState": "acme.ops:state.requested",
  "files": { "fieldId": "acme.ops:field.photos", "maxFiles": 4, "maxBytesEach": 10485760,
             "contentTypes": ["image/jpeg", "image/png", "application/pdf"] }
}
```

- The create operation must be an ordinary `createRecordEffect` with no posting, stock, ledger or
  workflow effect and no confirmation; its initial state must equal `landingState`; the landing state
  has no outgoing posting move without staff action (Q6).
- **The compiler refuses a form whose created record matches any workflow trigger** on the type, with the
  same tests X14 Decide applies to moves (`recordTransitioned` into the landing state, and any
  `conditionOnRecord` on the type; `db/migrations/0127_customer_link_decisions.sql:121-123`)
  **[A18 · P4]**.
- `inputFieldIds` ⊆ the operation's writable inputs. Server-filled relations, company, numbers and any
  move-assigned (X6 W3) field are refused as input. A field with a uniqueness rule is refused as input
  **[A18 · P4]** (an "already used" answer would confirm another customer's value).
- A link field offers only records the contact can see through another exposure (`linkChoices` names
  it). No free search. **The writer re-checks the chosen ID against that exposure** (§5.1, create); the
  UI offer is not the check **[A18 · P4]**.
- Files go to the portal's **own** staging store (§4.1 `contact_portal_upload_stages`), never the
  FILES-STAGING staff route, with the X14 scanner rule (pilot: no scanner, no publish) and the per-form
  count, size and type limits above **[A17 · P4]**.
- Customer-entered text is rendered as text only in the staff app (no markdown, no HTML, no link
  auto-expansion) **[A18 · P4]**.

### 3.3 `showPayOnCustomerPortal`

```json
{ "kind": "showPayOnCustomerPortal", "schemaVersion": "northstar.portal-pay/v1",
  "exposureId": "acme.ops:portal.invoices", "cardCollectionBinding": "acme.ops:entity.custom_card_receipt" }
```

The exposure's type must be the debit type of a released X15 card collection binding, and the exposure's
audience must be `party` or carry `partyRelationId`. v1 shows the open balance and the hosted pay link of
an existing **staff-confirmed** collection (status `awaiting`). **This is a new reveal path**
**[A19 · P5]**: on main the checkout session is revealed only to the staff actor who confirmed it
(`db/migrations/0117_hosted_card_collection.sql:610`, `col.actor = address_principal() AND
card_can_reveal`). Its own reader is in §5.1 (Pay). Starting a collection from the portal is P6 and an
owner question (Q4).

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

- `jobsViewId` must be a saved list view whose only viewer filter is the W5 `currentRecord` operand
  over a stored to-one relation to the account-link entity
  (`packages/canonical-model/src/surface-presentation-schema.ts:91`,
  `packages/runtime/src/list-behavior/index.ts:580-587`), plus fixed saved state filters. The kiosk
  reader (§5.2) evaluates exactly this compiled shape; it takes no filter, sort or operand from the
  caller **[A27 · K3]**.
- `timeBlockIds` must be released TIME-CLOCK blocks on the view's type.
- `jobFieldIds` ≤ 6, from the view's selected fields. Money-typed fields are refused. The reader
  projects exactly these fields server-side; the response body carries no other field **[A27 · K3]**.
- `pinLength` ∈ {6, 8}. 4 is refused (Q7).

Devices, roster and PINs are **not** release members: they are identity facts written only by the
identity process (§4.2). The release only declares what a kiosk turn may touch.

### 3.5 `declarePortalContactParty` (release-level, one per contact type) **[R4 · P1]**

```json
{ "kind": "declarePortalContactParty", "schemaVersion": "northstar.portal-contact-party/v1",
  "contactEntityId": "acme.ops:entity.customer_contact",
  "contactPartyRelationId": "acme.ops:relation.contact_customer" }
```

Exactly one declaration per contact type per release, compiled against released IDs (a to-one stored
relation from the contact type to a party type). It is the single source of **`pinned_party`** (§4.1):
the portal's party for a contact is the target of this relation, at turn-on and on every read. Before
this note two exposures could name different relations, and a contact-audience exposure named none.
Decisions, one line each:

- **A contact with no party gets no portal.** Turn-on is refused when the relation resolves to nothing
  ("{contact} has no customer company, so a portal cannot be turned on.").
- **A release that changes the declared relation** (different relation, or the declaration removed)
  revokes the live access rows of every affected contact (`revoked_reason = 'relation-changed'`), until
  the issuer re-confirms by proof. The access row stores `party_relation_id`; every read compares it with
  the active release's declaration and closes on mismatch, in the `party-changed` pattern of §6.1.
- Declared in slice P1 (turn-on needs it); the exposures of P2 use it. A tenant that exposes only
  `contact` audiences with no party still declares it, because pinning is not optional.

---

## 4. Storage and migration

One migration per slice, numbered at integration. Every table: tenant/environment (and company where
stated) composite keys, forced RLS on `north_star.tenant_id`/`environment_id`, `REVOKE ALL FROM PUBLIC`,
fixed `search_path`, purpose-specific `SECURITY DEFINER` functions, identity-only writers. Audit tables
use the existing immutable trigger (`refuse_staff_audit_change`, as at
`db/migrations/0116_customer_link_views.sql:89-90`). Tenant-completeness classification and schema
snapshots with each migration. Pre-tenant: a refused transition is a re-baseline (ADR-0066).
Elapsed-time checks read `platform.staff_observed_time()`
(`db/migrations/0047_staff_session_integrity.sql:30-49`); timing tests inject the clock.

### 4.0 Roles, origins and cookies (shared, G0) **[A1 · G0] [A3 · G0]**

| Audience | Origin | Cookie / token | Database role | May EXECUTE |
| --- | --- | --- | --- | --- |
| staff | staff application origin (unchanged) | staff session (unchanged) | `north_star_runtime`, `north_star_identity` (unchanged) | unchanged; **no** portal or kiosk wrapper |
| contact (X14 grant) | contact origin (unchanged) | `__Host-contact-flow`, `__Host-contact-session` (`apps/api/src/contact-http.ts:44-45`) | `north_star_contact` (unchanged) | unchanged |
| portal | contact origin, path `/portal` (same RP ID, so the X14 passkey works) | `__Host-contact-portal` (distinct name; opening a waiting task never overwrites it) | **`north_star_portal`** (new, `LOGIN NOINHERIT NOBYPASSRLS`) for reads and writes; **`north_star_identity`** (existing) for the sign-in ceremony **[R2 · G0]** | portal: `platform.portal_*` wrappers only. Identity: the unauthenticated entries listed below, nothing else new |
| kiosk | **dedicated kiosk origin** per tenant realm, never the staff or contact origin; it serves no staff or contact ceremony | `__Host-kiosk-device` (device session); the turn token is held in page memory only, never a cookie | **`north_star_kiosk`** (new, `LOGIN NOINHERIT NOBYPASSRLS`) for device-session turns and actions; **`north_star_identity`** (existing) for the PIN check, turn start, device renewal and enrolment request **[R2 · G0]** | kiosk: `platform.kiosk_*` wrappers only. Identity: the unauthenticated entries listed below, nothing else new |

- Each wrapper takes the opaque handle and resolves session/device → turn → principal (or account)
  **inside SQL**, the `time_own_clock_out` wrapper shape (`db/migrations/0133_time_entries.sql:361-363`).
  The process does not set `north_star.principal_id`; no caller argument names a tenant, company,
  principal, contact, party, entity, field or record set.
- **Identity-process entries [R2 · G0].** The PIN check lives in the identity process (§6.3), and on main
  ceremony rows are written by `north_star_identity` (`db/migrations/0116_customer_link_views.sql:100-103`).
  So each origin has a second, narrower role in play, and the unauthenticated surface is listed, not
  implied. Reachable **without a session** from the portal origin: `platform.portal_signin_begin` (creates
  the usernameless `portal` ceremony) and `platform.portal_signin_finish` (consumes a verified assertion
  and mints the session, binding account and credential at consumption). From the kiosk origin:
  `platform.kiosk_enrol_request` (device key and pairing code; rate-limited, at most 3 pending),
  `platform.kiosk_device_renew` (device-key signature over a server challenge) and
  `platform.kiosk_turn_start` (device-signed PIN check; the only place the verifier runs) and, from K4,
  `platform.kiosk_first_code_use` (one-time code plus device signature, then PIN set). Everything else
  those origins reach is a wrapper under their own role after a session or device handle resolves.
  `north_star_identity`'s new grants are exactly these six functions plus the writes they make; they are
  in S-C1's frozen allowlist, and identity holds no `EXECUTE` on any `portal_*` / `kiosk_*` wrapper.
- **Wrappers overwrite the request context, never read it [R1 · G0].** The roles can call `set_config`
  themselves. Each wrapper therefore sets `north_star.tenant_id`, `north_star.environment_id`,
  `north_star.principal_id` and the request-ID setting from the resolved session or device with
  `is_local`, ignoring whatever the connection held, and clears the principal before it returns (S-C5).
- The audience is a **constant of the wrapper**, never read from a setting. An absent or unknown
  audience never means "staff": staff entries are not granted to these roles at all.
- The portal and kiosk roles have no SELECT/INSERT/UPDATE on any table, no USAGE on `north_star_module`,
  and no EXECUTE on `document_identity`, `document_granted`, `contact_record_activity`,
  `stage_document_upload`, `time_apply`, `time_own_clock_out`, `staff_linked_record` or any gateway
  function. The wrappers call the internal bodies as owner.
- Writes are purpose-built SQL writers that hold all locks and write the four trust rows themselves
  (`db/migrations/0127_customer_link_decisions.sql:274-286`). **No portal or kiosk request reaches the
  TypeScript gateway**; the staff `TrustedRequestContext` gains nothing (§4.3).
- The kiosk wrapper is the only place a kiosk principal is installed: it sets `north_star.principal_id`
  to the turn's principal with `is_local`, calls the internal time body, and returns. The kiosk role can
  call nothing else in that transaction.

### 4.1 Portal

| Table | Rows and constraints |
| --- | --- |
| `contact_portal_access` | (tenant, env, company, account_id, access_id) · `issuer_id` → staff_accounts · **`pinned_party`** (the target of the §3.5 relation for the contact at turn-on; NOT NULL) and **`party_relation_id`** (that relation) **[A9, R4]** · **`granted_proof`** → staff_decision_receipts **[A7]**: decision kind `portalAccess` (added to the decision-kind constraint as 0092 did), gated by `northstar.contacts:permission.issue` **and** `permission.enroll` in the company (`0116:123`, `:344`) **[R6]**; terms carry company, contact, party, credential and its enrolment facts (§5.1 Turn-on) · `granted_at` · `revoked_at`, `revoked_by`, `revoked_proof`, **`revoked_reason` ∈ (`staff`, `recovered`, `party-changed`, `relation-changed`, `transfer`)** **[A8, A9, R4]** · partial unique live row per account · no delete. The issuer's live authority is the disclosure authority (§5.1). |
| `contact_portal_sessions` | `handle_digest` PK (32 bytes) · **(tenant, env) carried and matched to the presenting origin's realm on every read** **[A2]** · account FK + `generation` · `access_id` FK · `authentication_id` UNIQUE → contact_ceremonies (purpose `portal`) · `credential_id` · `authenticated_at`, `last_activity`, `absolute_deadline ≤ authenticated_at + 12 h`, idle 30 min · `restore_generation` · `revoked_at` · `reads_window_start`, `reads_in_window` (read budget, §6.1) **[A6]**. |
| `contact_ceremonies` (alter) **[A4 · P1]** | `purpose` adds `'portal'`. Replace `CHECK(num_nonnulls(enrollment_digest,grant_id)=1)` (`0116:64`) with `CHECK(purpose='portal' AND enrollment_digest IS NULL AND grant_id IS NULL OR purpose<>'portal' AND num_nonnulls(enrollment_digest,grant_id)=1)`. Replace `contact_ceremony_sign_terms` (`0130:27`) with `CHECK(purpose IN ('redeem','portal') OR (grant_id, account_id, credential_id all NOT NULL))`, and add `CHECK(purpose<>'portal' OR verified_at IS NULL OR (account_id IS NOT NULL AND credential_id IS NOT NULL))` **[R5 · P1]**: the rule is keyed on `verified_at` (`0130:26`), which only the identity service sets after `verifyAuthenticationResponse`, **not** on `consumed_at`. Main also sets `consumed_at` to mean "superseded": starting any new prompt marks the browser's pending ceremony consumed (`apps/api/src/contact-identity.ts:382`; one pending row per browser), so a CHECK on `consumed_at` would reject that UPDATE on an abandoned portal row (no account yet) and fail every later prompt from that browser. The supersede UPDATE stays unchanged and legal. A portal session is minted only from a ceremony with `verified_at` set (a verified assertion), never from `consumed_at`. A portal ceremony is created **usernameless with no account** (sign-in is usernameless, `apps/api/src/contact-identity.ts:367`, `:372-376`); `account_id` and `credential_id` are bound **at consumption** from the asserted credential (`:481-490`) **[F2, F3]**. |
| `contact_portal_requests` | submission_id · account, access, form_id, entity_id, created record_id · `request_key` unique per account · digest of input · receipt JSON · created_at. Append-only. |
| `contact_portal_upload_stages` **[A17 · P4]** | (tenant, env, company, upload_id) · account_id, access_id, form_id, `request_key` (the submission's key) · category_id · byte_length · content_type · scan state · staged_at · retired_at. Keyed by **account + access + submission**, never by a staff principal or a grant. Quota per account (bytes and live stages), separate from every staff quota. File author on publish = the contact account. **Bytes [R9 · P4]: they go in the shared `platform.document_upload_staging`** (the existing table, the existing scanner and its grants; **no new bytes table, no new scanner process**), with `principal_id` = the contact account (as `db/migrations/0128_customer_link_uploads.sql:210`) and `stage_kind = 'formCreate'` (`0136:10`); this table holds only the portal metadata above and joins to it by `upload_id`. The tenant's shared 40 MB pool rule stays and contact accounts never take its last 20 MB (`0128:206-209`). Per-account numbers, named constants: `PORTAL_STAGE_ACCOUNT_BYTES` = 20 MiB across the account's live stages and `PORTAL_STAGE_ACCOUNT_COUNT` = 8 live stages; each stage ≤ 10 MiB (the form's `maxBytesEach`), 24 h lifetime (as `0128:214`). Scanner rule for a stage whose record does not exist yet: the stage is `formCreate`, keyed by the submission's pre-chosen record ID, published only after the record commits, refused if that record ID already exists in any company of the tenant (as `0136:151`, `:160`); pilot rule unchanged (no scanner, no publish). |
| `contact_portal_events` **[A6 · P1]** | **A new table** (F5: `contact_access_events.entity_id`, `record_id`, `definition_id`, `release_id` are NOT NULL, `0116:82`). (tenant, env, company, event_id) · `event_type` ∈ (`portal-signin`, `portal-signout`, `portal-grant`, `portal-revoke`, `portal-transfer`, `portal-list`, `portal-view`, `portal-create`, `portal-upload`, `portal-pay-shown`, `portal-refuse`) · account_id, access_id, issuer_id, actor_id · nullable `exposure_id`, `entity_id`, `record_id`, `release_id` with a per-type CHECK (`portal-view`, `portal-create`, `portal-pay-shown` require entity, record and release; `portal-list` requires exposure, release, `record_count` and `record_ids` ≤ page size) · `occurred_at`. Same immutable trigger and forced RLS as `contact_access_events`. **Grain:** `portal-list` one row per page served, naming exposure, count and the record IDs on it; `portal-view` one row per detail served. The record's staff activity view unions both tables. |

Grants are **not** changed: no portal-scope grant exists. `contact_sessions` stays one-per-grant
(`db/migrations/0116_customer_link_views.sql:76`).

### 4.2 Kiosk

| Table | Rows and constraints |
| --- | --- |
| `kiosk_realms` **[A3 · K1]** | (tenant, env, origin, restore_generation): the kiosk origin, as `contact_realms` for the contact origin. |
| `kiosk_enrolments` **[A20 · K1]** | (tenant, env, company, enrolment_id) · device `public_key` (P-256 SPKI) and its SHA-256 digest · `pairing_code` digest (6 base-32 characters shown on the tablet) · `requested_at`, `expires_at ≤ requested_at + 10 min` · `consumed_at`. At most 3 pending per (tenant, env) at once; requests rate-limited per origin IP by the identity process. |
| `kiosk_devices` | (tenant, env, company, device_id) · `label` 1–60 · `public_key` (P-256 SPKI, non-extractable WebCrypto key made on the device) · `enrolled_by`, `enrolled_proof` → staff_decision_receipts, **proof terms carry the device key digest and the pairing code digest** **[A20]** · `enrolled_at`, **`last_turn_at`, `last_seen_at`** · `revoked_at/by` · `generation`. **Expires** at `enrolled_at + 180 days` or 30 days without a successful turn, whichever first; owner re-enrols **[A20]**. |
| `kiosk_device_sessions` | `handle_digest` PK · device FK + generation · `issued_at`, `expires_at ≤ issued_at + 24 h` · renewed only by a device-key signature over a server challenge · `revoked_at`. |
| `kiosk_roster` | (tenant, env, company, principal_id) live-unique · `added_by/at` (proof), `removed_by/at` · principal must be an active staff account **with a live W1 worker link**. History kept. |
| `kiosk_pins` | (tenant, env, principal_id, generation) · `pin_hash` (scrypt, per-row salt, identity-held pepper; never in runtime) · `set_by`, `method` (`self` / `attended`) · `disabled_at`, `disabled_reason` · **`failures_since_last_turn`** (shown on the next good turn) **[A21]**. One live row per principal. **Readable only by `north_star_identity`** **[A25]**. |
| `kiosk_turns` | `turn_digest` PK · device, principal · **`start_signature`** (device-key signature over server challenge + principal + PIN-submission nonce) **[A24]** · `started_at`, `expires_at ≤ started_at + 90 s` · `ended_at`, **`ended_reason` ∈ (`action`, `names`, `expired`, `limit`)** · `actions ≤ 3`. |
| `kiosk_events` | append-only: `enroll-request`, `enroll`, `revoke`, `expire`, `roster-add`, `roster-remove`, `pin-set`, `pin-reset`, `pin-fail`, `pin-lock`, `pin-unlock`, `first-code-fail`, `turn`, `turn-end`, `refuse`. `pin-fail` carries device, principal, **pin generation** and observed time: it **is** the failure store (§6.3). No PIN, code, digest or handle in any column **[A25]**. |
| `kiosk_locks` **[A21, A23 · K2]** | (tenant, env, lock_id) · `scope` ∈ (`person-device`, `person`, `device`, `pin-generation`) · principal, device · `locked_at`, `until` (NULL = until attended reset) · `released_at`, `released_by`, `released_proof`. History kept. |
| `kiosk_first_codes` **[A28 · K4]** | (tenant, env, principal_id, code_id) · code digest (8 digits, identity-held pepper) · **bound device_id** · `issued_by` (proof) · `expires_at ≤ issued + 10 min` · `consumed_at` · single use · own failure bucket (§6.3). |
| `staff_accounts` (alter) | `kiosk_only boolean NOT NULL DEFAULT false`: an account with no passkey that can act only through a kiosk turn (Q2, D5). |

**No `staff_attempts` reuse [F1 · A21].** `staff_spend_attempt` counts every call, right or wrong, in
one hard-coded 15-minute fixed window (`db/migrations/0049_staff_login_creation.sql:9-13`); every
§6.3 limit is stated in failures, and the 24-hour bucket has no window at all. PIN limits use the
store designed in §6.3.

### 4.3 Request context (shared)

**Replaced [A1 · G0].** The earlier design put a ceiling in `TrustedRequestContext` and relied on
"every other entry refuses a non-staff audience". That is a list and fails open. With §4.0, the staff
runtime never serves a portal or kiosk request, so the staff `TrustedRequestContext`
(`packages/runtime/src/request-context.ts:73-78`) is **unchanged**. What G0 changes instead:

- The two roles, two origins, two cookies (§4.0), and the grant and route inventories (S-C1, S-C3).
- **The trust actor envelope gains `audience`, `deviceId`, `turnId`** (and `method`, `assurance`) for
  rows the portal and kiosk writers make (`packages/platform-runtime/src/trust/**`). Every receipt
  shape after G0 carries them: door D6. **Existing staff receipts must still verify, and that control is
  a G0 deliverable, S-C6 (moved from K3's K-C26, which was a different slice from the change; the
  earlier citation "K-C27" was the `kiosk_only` control) [R3 · G0].**

---

## 5. Scoping

### 5.1 Portal — every read and every write, inside one PostgreSQL function per entry

**The portal reader is a new disclosure path [A10 · P2].** It reuses X14's permission IDs and issuer
rule; it does not re-run X14's check, and it replaces X14's reviewed snapshot with live values (door
D1). Its chain, in one `SECURITY DEFINER` function per entry, run as `north_star_portal`:

Session handle → live `contact_portal_sessions` whose (tenant, env) equals the presenting origin's
realm **[A2]** (deadline, idle, restore generation, read budget) → account at its current `generation`
→ live `contact_portal_access` → **contact record live** (not archived, as `contact_recipient` does at
`db/migrations/0116_customer_link_views.sql:136-139`) **and the contact's live party (the §3.5 relation) = `pinned_party`**
(else the access closes, `revoked_reason = 'party-changed'`; and the access row's `party_relation_id` must
equal the active release's declaration, else `'relation-changed'`) **[A9, R4]** → issuer is an active staff
account with `northstar.contacts:permission.issue` in this company (as `0116:121-123`) **and view
authority on the exposed type, `document_fields(co,entity,'view')`** (as `0116:124`) **[A10]** →
current release pointer and policy epoch `FOR SHARE` → exposure from the **active** release → record
rows of that type **in the session's company**, not archived, **state in `visibleStates`** **[A11]**,
whose audience path resolves to this account's contact (`contact`, and record party = pinned party
when `partyRelationId` is declared **[A9]**) or to the pinned party (`party`) → fields =
`disclosedFieldIds` ∩ {fields with live `customer_disclose_*` for the issuer} (`0116:157-159`) ∩
{relation fields whose target's title field also passes} **[A11]**.

- The disclosure checks run with the issuer installed as the transaction principal, as X14 does
  (`0116:119-120`). That is read-only; the create path never does this (below).
- **Per-type and per-field exposure checks are their own SQL**, `platform.portal_disclosed_fields`, with
  their own tests and controls (P-C2, P-C20..P-C25). When X6 row access lands (`X6-WORKERS.md:3`), the
  portal reader must intersect with the issuer's row access the same day; this note records that as a
  blocking dependency of that packet.
- Nothing the caller sends selects a company, contact, party, entity, field or record set. Sort, filter
  and count are IDs checked against `sortFieldIds` / `disclosedFieldIds` server-side **[A11]**.
- **Uniform refusal [A12 · P2].** A record ID in a detail URL is a lookup inside the resolved set.
  Unknown, archived, not-visible-state, other-contact, other-party, other-company and other-tenant IDs
  all answer the same status and byte-identical body: "This item is not available to you." (P-C26).
- A field that fails the disclosure check is omitted from list and detail (it is not an error), and the
  page says "Some details are not shared."
- **Session company = the credential's account company [A5 · P1].** A credential belongs to exactly one
  account in one company (`0116:15-30`); the account is found by `credential_id`
  (`apps/api/src/contact-identity.ts:481-490`). There is no chooser and no match on `contact_id`
  across companies **[F4]**. A contact with accounts in two companies has two passkeys.
- **Turn-on, revoke and transfer proof [A7, R6 · P1].** The decision kind is `portalAccess` and the
  gating permission is `northstar.contacts:permission.issue` and `permission.enroll` in the company
  (the same pair `recover` needs, `0116:123`, `:344`); transfer additionally needs the transferee to hold
  the disclose permissions. `contact_credentials` has no enrolment date or enroller (`0116:24-30`), so the
  terms take them from `contact_enrollments` (`issuer_id`, `issued_at`, `consumed_at`; `0116:31-40`) for
  the account's **current generation**, and carry that generation. A credential with no consumed
  enrolment row for its generation cannot be turned on.
- **Waiting-for-you rows [A13 · P3].** Grants for this account whose definition is in the exposure's
  `links` **and that pass the full live-grant test** in a read-only variant,
  `platform.contact_live_grant_peek` (same checks as `contact_live_grant`, `0116:172-193`, with
  `FOR SHARE` in place of the account's `FOR UPDATE`): generation, revoke, realm, recipient binding
  under the issuer's live authority, version, expiry. Each row shows the link label plus only fields the
  exposure discloses; nothing the grant has not yet disclosed. A grant already redeemed shows the
  "opened on another device" line (A14). **Issuer re-install [R7 · P3].** `contact_recipient` installs each grant's issuer as the
  transaction principal (`0116:119-120`) and the peek calls it once per grant, so after the loop the
  principal is the last grant's issuer. Before the exposure's field check and before the next iteration,
  the reader **explicitly re-installs the portal access row's issuer** (`set_config('north_star.principal_id',
  …, true)`), as main does after checking an original issuer (`db/migrations/0128_customer_link_uploads.sql:398-399`,
  "Checking the original issuer may have installed its authority"), and clears the principal when done
  (control P-C39). Opening one runs the existing redeem ceremony for that grant
  (Q1) and lands on the existing Task. Decide, upload, sign and receipt checks are unchanged.
- **Create [A15, A16 · P4]** (F6). `platform.portal_create` is a **purpose-built SQL writer in the 0127
  shape**, not a gateway call: a contact account has no policy membership
  (`db/migrations/0025_current_authorization.sql:51`), so `authorizeOperation` would refuse, and a
  PostgreSQL function cannot call the TypeScript gateway. In one transaction it:
  1. takes `request_key` lock, then the session, access row, account, issuer staff row, release pointer
     and policy epoch locks (`FOR SHARE`; revoke and recovery take `FOR UPDATE`, §6.1);
  2. runs the disclosure chain above for the form's `linkChoices` exposures and re-checks every chosen
     link ID against them **[A18]**;
  3. evaluates the form against the **pinned** release: input field set, landing state, the by-hand
     rules of §3.2, the create cap (§6.1). The by-hand create rules are evaluated **under the issuer's
     authority for disclosure only** (which link targets may be offered) and **under no authority for
     the write**: the writer itself is the authority, constrained by the compiled form;
  4. **clears `north_star.principal_id`** before the insert; no statement of the insert runs while the
     principal setting is the issuer **[A16]**;
  5. inserts the record with company = session company, contact relation = account contact, party
     relation = pinned party, `created_by` = the contact account, and writes the four trust rows with
     `execution_principal_kind = 'HUMAN'`, `execution_principal_id = account_id`, audience `portal`
     (as `db/migrations/0127_customer_link_decisions.sql:274-286`); the issuer is recorded as the
     disclosure authority in the event row only;
  6. publishes the submission's staged files from `contact_portal_upload_stages` (scanner rule as X14).

  **Parity with the staff create [R8 · P4].** `db/migrations/0127_customer_link_decisions.sql` is a
  one-column state move plus trust rows; a create does more. Its edge test also refuses formula rules
  bound to the operation (`0127:117-118`) and parent-scoped child relations (`0127:119-120`); §3.2 refuses
  both for a portal form as well, together with posting, stock, ledger, workflow and confirmation. This
  design did not trace where main assigns record numbers, defaults and field validation for a staff
  create, and does not claim to. Rule: **the writer reproduces only what P4's first step lists as a
  written inventory** (initial state, company, the declared server-filled relations, number assignment
  through the same released sequence the staff create uses, defaults declared on the operation, required
  inputs, field-type, length and enum validation from the compiled field definitions, the by-hand rules of
  §3.2), each with a parity case. **The compiler refuses a form whose entity carries any create behaviour
  not on that inventory.** Control P-C40: a portal-created record passes the same checks as a staff
  create with the same input, over the same fixtures (same number sequence, same defaults, same
  refusals).
- **Pay [A19 · P5].** `platform.portal_pay_link` reveals a checkout session only when: collection
  company = session company; `collection.party` (`0117:54`) = the access row's pinned party; the invoice
  is in the contact's resolved exposure set; status `awaiting`; unexpired (`card_now() < expires_at`);
  `card_can_reveal(col)` true **and no matching payment has arrived** (`NOT paid.present`: no
  `card_inbox` row for the collection's installation, occurrence, merchant, session, payment, amount and
  currency, as `0117:610-615`; without it a paid invoice keeps showing Pay until booking) **[R10 · P5]**.
  **Whose principal reveals [R10 · P5].** `card_can_reveal` calls `card_may_operate`, which calls
  `ledger_may(company, permission, resource)` (`0117:167-172`); `ledger_may` reads the ambient
  `north_star.principal_id` (`db/migrations/0074_ledger_books_by_hand.sql:390-391`), as `document_granted`
  does (`0048:44-51`). The reveal reader installs, for `card_can_reveal` only, the **collection's confirming
  staff actor** (`col.actor`, the principal main's own reveal rule uses, `0117:610`), which must be an
  active staff account; with none installed the link would never show, and the portal issuer would
  silently need that person's card permissions. The issuer is installed only for the disclosure checks;
  the principal is cleared after `card_can_reveal` and before the session ID is returned. Control P-C43.
  Each reveal writes `portal-pay-shown`. The staff reveal rule at `0117:610` is not changed.

### 5.2 Kiosk — every request

Device cookie → live `kiosk_device_sessions` whose tenant/env equals the kiosk origin's realm **[A2]**
→ live, unexpired device at its generation (§4.2 expiry **[A20]**) → device company. A turn adds: a
PIN submission signed by the device key **[A24]** → live roster row for that company → active staff
account with a live W1 link (`db/migrations/0123_staff_record_links.sql:97-110`) → live PIN row, no
live lock (§6.3) → unexpired, unended turn, action count < 3. The wrapper then installs
`principal_id` = the mechanic and runs only the ceiling from the release's `enableShopKiosk`: the jobs
reader, the clock-in/clock-out operations of `timeBlockIds`, and own clock-out (`0133:361-363`).

- The mechanic's own permissions still apply: clock-in still needs the operation and record-read
  permissions in the record's company (`0133` claim 2); a kiosk cannot make them true.
- **The jobs list** is `platform.kiosk_my_jobs`: the compiled W5 shape (§3.4) resolved for the
  mechanic's W1 linked record, **restricted to records whose company = device company**, projected to
  `jobFieldIds` ∩ {fields the mechanic can read} server-side. It takes no filter, sort or operand from
  the caller **[A27 · K3]**.
- **Clock-in is limited to the list [A26 · K3].** `platform.kiosk_clock_in` requires record company =
  device company **and** the record in `kiosk_my_jobs` for the principal, re-evaluated under the same
  locks as the time write, before calling the internal time body (which itself takes the company from
  the record, `0133:265-273`).
- **Own clock-out [A26 · K3].** Main lets a person stop any own clock (`0133:223-232`). On a kiosk,
  clock-out is offered and accepted only for the person's open entries whose company = device company;
  an entry of another company or block is shown as "Open on another job. Use your phone." and is not
  closed from the tablet.
- **The turn ends on success [A24 · K2].** The server sets `ended_at` (reason `action`) in the same
  transaction as a successful clock action, and (reason `names`) when the tablet returns to the name
  grid. A turn token is useless after either.
- No action without a turn. The name list itself is the roster's display names and nothing else.

---

## 6. Races, replay and limits

### 6.1 Portal

- **Sign-in vs. access revoke / account recovery.** Sign-in takes the account row and access row
  `FOR SHARE`; revoke and recovery take them `FOR UPDATE` and set `revoked_at` on all live portal
  sessions in the same transaction. A read that already holds the share lock finishes; the next is
  refused. Recovery bumps `generation` (`0116:379`), which kills every portal session.
- **Recovery revokes access, not only sessions [A8 · P1].** In the same transaction as the generation
  bump, recover sets `revoked_at` on the live `contact_portal_access` row with `revoked_reason =
  'recovered'`. The portal comes back only when the issuer (or a transferee holding the disclose
  permissions) turns it on again by proof. The Record shows "Portal for Morgan closed: account
  recovered by Raj on …". The recoverer (who needs only `issue` and `enroll`, `0116:123`, `:343-344`)
  therefore never inherits a standing portal disclosing under another person's authority.
- **Party change [A9 · P2].** Any read or write that finds the contact's live party ≠ `pinned_party`
  closes the access in its own short transaction (`party-changed`) and answers the ended-access sentence;
  the staff Record shows "Portal for Morgan closed: contact moved to Summit. Confirm to reopen."
- **Relation change [R4 · P1].** A release that changes or removes the §3.5 declaration closes, by the
  same read-time comparison, every live access row whose `party_relation_id` differs
  (`relation-changed`); the staff Record shows "Portal for Morgan closed: customer link changed. Confirm to
  reopen." Live sessions die with the access row (P-C37).
- **Read vs. exposure change.** Each read pins the release pointer `FOR SHARE`; an activation waits or
  the read sees the new release. A→B→A needs no reissue: exposure is evaluated live, not stored.
- **Read budget [A6 · P1].** Each session may serve 120 list or detail responses per 10 minutes
  (sliding on `staff_observed_time()`); beyond that the reader answers "Too many requests. Wait a few
  minutes." and writes one `portal-refuse` per window, not per request. This bounds the append-only
  event table's growth per session.
- **Create retry.** `request_key` lock first, then receipt lookup, then the create (the TIME-CLOCK A2
  order). An identical retry returns the stored receipt only after the session, access and release
  checks pass (`authorizeBeforeReplay` rule). Same key, different digest: conflict. Two different keys:
  two requests (that is what the customer did).
- **Create vs. revoke [A15 · P4].** The session, access and issuer checks and the insert are one
  transaction holding the locks above; a revoke either commits first (create refused) or waits.
- **Create cap [A18 · P4].** Per account: 10 creates per hour, and at most 20 records of the form's
  type created by this account still in `landingState`. Refusal: "You have sent many requests. Contact
  {company}." Named constants `PORTAL_CREATE_HOURLY`, `PORTAL_CREATE_OPEN`.
- **Pay.** Two "Pay" taps open the same hosted link; the X15 `card_unresolved_invoice` index
  (`0117:69-70`) keeps one live collection per invoice.

### 6.2 Kiosk

- **Two turns for one person on two tablets.** Allowed; the time writer's per-person `FOR UPDATE`
  (`0133:296`) serialises the clock events, and the overlap rule decides.
- **Turn vs. device revoke / roster remove / PIN reset / W1 unlink.** Each writer locks the device or
  roster or PIN row `FOR UPDATE` and ends live turns; every action re-reads them `FOR SHARE` inside the
  time writer's transaction. A tap that resolved first completes; the next is refused.
- **Replay [A24 · K2].** Each tap carries a fresh request key bound to the turn. An exact retry after a
  lost response returns the time receipt only while the device session and turn are live; since a
  successful action ends the turn, a lost-response retry shows "Done. Tap your name to check." and the
  name list; the receipt is not shown to the next person at the tablet. A turn **start** needs a
  device-key signature over a fresh server challenge bound to the PIN submission, so a copied device
  cookie alone can never open a turn (K-C20).
- **Device session theft.** The cookie alone is not enough to renew or to start a turn: both need the
  device key signature. A copied cookie dies within 24 h; the owner's revoke kills it at once.
- **Enrolment pairing [A20 · K1].** The tablet makes its key, posts an enrolment request, and shows a
  6-character pairing code. The owner, signed in on their phone at the staff origin, types the code;
  the proof terms name company, label, device key digest and code digest. Only the request whose code
  matches can be confirmed; others expire in 10 minutes.

### 6.3 PIN attempt store (replaces the `staff_attempts` reuse; values for Q7) **[A21, A23 · K2]**

**Store.** Failures only. Every wrong PIN writes one `kiosk_events` row of type `pin-fail` (device,
principal, PIN generation, observed time from `staff_observed_time()`). Correct PINs are not counted.
Limits are **sliding windows** counted over those rows (index on tenant, env, principal, occurred_at and
on tenant, env, device, occurred_at for `pin-fail`), so "5 at 14:59 and 5 more at 15:00" is 10 in the
window. Concurrency: the verifier locks the device row, then the PIN row, `FOR UPDATE` (fixed order),
counts, verifies, writes the event and any lock, in one transaction. Locks are rows in `kiosk_locks`.

| Constant | Bucket | Limit | Effect |
| --- | --- | --- | --- |
| `KIOSK_PIN_PERSON_DEVICE` | person × device | 5 failures / any 15 min | That name is locked on that tablet until the 15 minutes after the 5th failure pass. |
| `KIOSK_PIN_PERSON` | person, all devices | 10 failures / any 24 h | That name is **locked on every tablet** (`scope = person`, `until` NULL); the PIN is not destroyed; owner alerted on the person's Record; **attended reset** by a lead or owner (below) **[A23]**. |
| `KIOSK_PIN_DEVICE` | device | 20 failures / any 15 min | Tablet shows the paused screen until 15 minutes after the 20th failure; owner notified on the device's Record. Correct PINs never count, so a crew of 21 at shift start is not locked out **[F1]**. |
| `KIOSK_PIN_GENERATION` | person × PIN generation, lifetime | 30 failures | PIN disabled (`disabled_reason = 'lifetime'`); a new PIN must be set. Caps a patient guesser at 30 per PIN, not ~3,300 a year. |
| `KIOSK_FIRST_CODE` | first-PIN code | 3 failures | Code burned; owner issues a new one (§4.2) **[A28]**. |
| `KIOSK_TURN` | turn | 90 s, 3 actions, ends on a successful action or return to names | Turn ends; back to names **[A24]**. |

- A success does not reset any failure count (no "guess-guess-login-guess" cycling). On a good turn the
  person sees "{n} wrong PIN attempts since your last sign-in" (from `failures_since_last_turn`, then
  reset to 0), and the owner gets one notice per lock **[A21]**.
- **Lockout is a denial vector, decided knowingly [A23].** Anyone can type 10 wrong PINs under Ben's
  name. The person-wide limit therefore locks the **name on tablets** and alerts the owner; it does not
  disable Ben's staff sign-in or anything outside kiosks. Reset is attended: a lead holding
  `northstar.kiosk:permission.reset_lock` confirms on their own phone with their passkey, naming Ben and
  the tablet, with Ben present. A kiosk-only Ben (K4) cannot clock out while locked; his open entry stays
  open and TIME-CLOCK's open-too-long rule flags it for correction by staff. The owner may choose instead
  to require the owner for resets (Q11).
- **Weak PINs refused at set time [A22 · K2]**, in the identity process: all-same digits, ascending or
  descending runs (including wrap, e.g. `890123`), two- and three-digit repeats (`121212`, `123123`),
  `DDMMYY`/`MMDDYY`/`YYMMDD` dates, and a fixed deny-list of the most common 6- and 8-digit PINs shipped
  as a versioned constant. Refusal: "Pick a PIN that is harder to guess."
- The PIN check runs in the identity process only; the hash and pepper never reach the runtime or kiosk
  roles **[A25]**. Constant-time compare; a locked person still costs one hash so timing does not reveal
  the lock. Every **evaluated** failure writes `pin-fail`; reaching a limit writes `pin-lock`.
- **A submission made during a live lock is not a failure [R11 · K2].** The verifier checks for a live
  lock first. A submission refused by a live lock writes **no `pin-fail`**, extends no window or lock,
  counts toward no lifetime cap, and evaluates no PIN; it still costs one hash (so timing does not reveal
  the lock) and is logged at most once per window as a single `refuse` event per (person, device, lock),
  so nobody can burn the 30-failure lifetime cap or grow the undeletable event table without a guess
  being evaluated (K-C29).

### 6.4 Kiosk residuals (stated, not fixed)

- **Audit names the PIN's owner, not the person at the tablet.** The time entry, the receipt and
  `pin-fail` / `pin-lock` events all say "Ben" when Ana types Ben's PIN or guesses at it. Door 3 (method
  `kiosk-pin`, assurance `low`, device in evidence) covers this for time entries and the same marking
  applies to `pin-fail` and `pin-lock`; staff time lists show the kiosk marker wherever the entry is
  approved or billed.
- **Impersonation needs the other worker's PIN.** A shared PIN (buddy punching) is not preventable here;
  a guessed one is bounded by §6.3 and A22, a replayed turn by A24.
- **A stolen enrolled tablet keeps working until the owner revokes it or it expires (A20).** The thief
  sees roster names and can try PINs within the limits; with a shoulder-surfed PIN they can clock that
  person in or out and see that person's job fields. Last-seen on the device Record and the expiry bound
  the time; nothing else does.
- **A WebCrypto non-extractable key is not hardware-bound** [A20]: a copied browser profile is a copied
  device. The device session renews for as long as the device is live; the 180-day / 30-day-idle expiry
  is the bound.

---

## 7. Refusal sentences

| Case | Sentence (exact) |
| --- | --- |
| Portal: unknown, foreign, revoked, expired, wrong contact, other tenant (session) | "This page is not available. Contact the company that invited you." |
| Portal: any record ID outside the set, including unknown, archived, other company or tenant (same status, same bytes) **[A12]** | "This item is not available to you." |
| Portal: field withheld | "Some details are not shared." |
| Portal: create refused by the form's rules (never distinguishes "not yours" from "does not exist") **[A18]** | "{label} could not be sent: {field label} {reason}." |
| Portal: create cap **[A18]** | "You have sent many requests. Contact {company}." |
| Portal: read budget **[A6]** | "Too many requests. Wait a few minutes." |
| Portal: access revoked mid-session (staff, recovered, party changed) | "Your access to {company} has ended. Contact {company}." |
| Portal: waiting task already opened elsewhere **[A14]** | "Opened on another device. Ask {company} to send it again." |
| Portal: pay not offered | "Payment for this invoice is not available here. Contact {company}." |
| Kiosk: wrong PIN | "That PIN did not match. Try again." |
| Kiosk: person × device locked | "{name} is locked on this tablet for 15 minutes. Use your phone or ask a lead." |
| Kiosk: person locked on tablets **[A23]** | "{name} is locked on shop tablets. Ask a lead to unlock it." |
| Kiosk: PIN disabled (lifetime) **[A21]** | "{name}'s PIN must be changed. Set a new one on your phone or ask the owner." |
| Kiosk: weak PIN at set time **[A22]** | "Pick a PIN that is harder to guess." |
| Kiosk: device locked | "This tablet is paused for 15 minutes after too many wrong PINs." |
| Kiosk: device revoked, expired or unknown | "This tablet is no longer set up. Ask the owner to set it up again." |
| Kiosk: not linked to a worker | "{name} is not linked to a worker. Ask the owner." (W1's `worker.notLinked`) |
| Kiosk: outside ceiling, or job not in My jobs here **[A26]** | "This can't be done on the shop tablet. Use your own sign-in." |
| Kiosk: open entry of another company **[A26]** | "Open on another job. Use your phone." |
| Kiosk: time rule refusals | TIME-CLOCK's sentences, unchanged. |
| Staff: kiosk-only account at any staff sign-in, invite, recover or spare path **[A28]** | "{name} uses the shop tablet only. The owner can convert the account." |
| Customize: exposure of an internal field | "{field} is internal and cannot be shown to customers." |
| Customize: file, signature or document field exposed **[A11]** | "{field} is a file and cannot be shown on the customer portal." |
| Customize: unclassified state of an exposed type **[A11]** | "Choose whether customers see {type} in {state}." |
| Customize: audience path not a stored to-one relation | "Customers can only see {type} through a saved link to their contact or company." |
| Customize: form operation with side effects, or a workflow trigger on the type **[A18]** | "{operation} does more than create a {type}, so customers cannot use it." |
| Customize: unique field as form input **[A18]** | "{field} must be unique, so customers cannot fill it in." |
| Customize: kiosk view not "mine" | "The shop tablet list must show the signed-in worker's own jobs." |

---

## 8. Tests and expected-red controls

Two tenants; two companies in one tenant; two contacts of two parties in one company; two mechanics;
two tablets. PostgreSQL races over independent connections with **the real process roles**
(`north_star_portal`, `north_star_kiosk`, `north_star_identity`, `north_star_runtime`). Each control
names the one check removed and the observation that must fail (ADR-0058). The slice column is the
slice whose CI must carry the control.

| ID | Slice | Claim (silent harm if false) | Expected red: remove … → observe |
| --- | --- | --- | --- |
| S-C1 | G0 | **[A1]** The portal and kiosk roles can reach only their wrappers | **[R1, R2]** inventory-derived over **effective** privileges, PUBLIC included: for `north_star_portal`, `north_star_kiosk` and `north_star_identity`, `has_function_privilege`, `has_table_privilege`, `has_sequence_privilege` and `has_schema_privilege` over every function, table, sequence and schema (every schema, `PUBLIC` grants counted, not only the roles' own ACL entries); any entry not in the frozen allowlist fails; the allowlist includes `north_star_identity`'s new grants (§4.0). Reds: (a) grant `contact_record_activity` (or `stage_document_upload`) to `north_star_kiosk` → test fails naming it; (b) **create a `platform` function with no `REVOKE`** → test fails naming it (PUBLIC reaches both roles) |
| S-C2 | G0 | **[A2]** A kiosk turn token or device cookie never reaches a staff route | the staff session check's cookie-name match → kiosk device cookie accepted on `/api` |
| S-C3 | G0 | **[A1]** Every HTTP route is classified staff / contact / portal / kiosk, and the portal and kiosk origins serve only their own | route inventory over the composed servers, including `apps/api/src/assistant-endpoint.ts`, report reads and document downloads; red: mount the assistant route on the portal server → test fails naming it |
| S-C4 | G0 | **[A1]** A portal session never reaches a staff route | the staff session check → portal cookie reaches `/api` staff route |
| S-C5 | G0 | **[R1]** A wrapper never trusts the connection's request context | each wrapper overwrites tenant, environment, principal and request-ID settings and clears the principal on return → connect as `north_star_portal`, `set_config('north_star.principal_id', <staff id>)`, call a wrapper: it must run as the session's own identity and the setting must read empty after |
| S-C6 | G0 | **[R3]** Existing staff receipts still verify after the actor-envelope change | the envelope version branch → a pre-G0 staff receipt fails verification (moved from K-C26; the change and its control are both G0) |
| P-C1 | P2 | A contact sees only records whose audience path resolves to them | the audience join → Morgan's list contains Pat's job |
| P-C2 | P2 | A field without live `customer_disclose_*` is never disclosed | the per-field permission filter → margin appears in the detail JSON |
| P-C3 | P2 | Records of another company never appear | the session-company predicate → company B job listed |
| P-C4 | P1 | Revoked access stops the next read | the access-row liveness check → read after revoke returns rows |
| P-C5 | P1 | Recovery kills portal sessions | the generation match → old session reads after recovery |
| P-C6 | P4 | Portal create cannot set server-filled relations or company | the input allowlist → submitted `customer` of another party stored |
| P-C7 | P4 | Portal create cannot reach a posting/workflow operation | the compiler side-effect check → form bound to Issue compiles |
| P-C8 | P2 | Every portal read is audited before bytes leave | the event insert → `portal-view` / `portal-list` count 0 after a read |
| P-C9 | P3 | Waiting rows only list this account's grants | the account predicate → Pat's grant in Morgan's list |
| P-C10 | P1 | The portal never issues a grant | (structural, S-C1 allowlist) the portal role has no EXECUTE on `contact_staff_commit` |
| P-C11 | P1 | **[A2]** A portal session of tenant A is refused at tenant B's contact origin | the session-realm match → tenant A session lists rows at tenant B's origin |
| P-C12 | P1 | **[A4]** A `redeem` or `sign` ceremony never mints a portal session | the `purpose='portal'` check in portal sign-in → redeem assertion yields a portal session |
| P-C13 | P1 | **[A4]** A `portal` ceremony never redeems a grant | (main: `0130:312`) the mirror test: replace `purpose='redeem'` with `true` → portal assertion redeems a grant |
| P-C14 | P1 | **[A5]** Session company is the credential's account company | the account-company binding → company-A passkey opens company B portal via shared `contact_id` |
| P-C15 | P1 | **[A6]** A session cannot grow the event table without bound | the read budget → 1,000 reads in a window write 1,000 `portal-list` rows |
| P-C16 | P1 | **[A8]** Recovery revokes portal access | the access revoke in recover → recovered account signs in to a live portal |
| P-C17 | P1 | **[A7, R6]** Turn-on, revoke and transfer need a `portalAccess` proof from a holder of `issue` and `enroll`, naming company, contact, party, credential and the enrolment facts of its current generation | the proof-terms comparison (and, separately, the `enroll` check) → turn-on with terms of another contact, or by a holder of `issue` alone, commits |
| P-C18 | P2 | **[A9]** A changed contact → party closes the portal | the pinned-party comparison → Morgan lists Summit's invoices after the move |
| P-C19 | P2 | **[A9]** Contact audience requires record party = pinned party when declared | the record-party predicate → job of another customer with Morgan as contact listed |
| P-C20 | P2 | **[A9]** An archived contact sees nothing | the contact-liveness check → archived contact's session lists rows |
| P-C21 | P2 | **[A10]** The issuer's view authority on the type is required | the `document_fields(...,'view')` check → issuer without type view still discloses |
| P-C22 | P2 | **[A11]** A relation caption is shown only if the target title is disclosed | the target-title check → "assigned to" prints an undisclosed staff name |
| P-C23 | P2 | **[A11]** File, signature and document fields never leave | the compiler field-type refusal → photo field exposure compiles and its bytes are served |
| P-C24 | P2 | **[A11]** Sort, filter and count only on disclosed fields | the sort-field check → list sorted by margin |
| P-C25 | P2 | **[A11]** Records in an unlisted state, and archived records, are absent | the `visibleStates` predicate (and, separately, the archive predicate) → "Credit hold" job (archived job) listed |
| P-C26 | P2 | **[A12]** Refusals are uniform | normalising the not-found branch → unknown ID answers 404 while another customer's ID answers 200 with the sentence; the control compares status and bytes across the seven ID classes |
| P-C27 | P3 | **[A13]** A waiting row passes the full live-grant test | the binding comparison in `contact_live_grant_peek` → Q-63 still listed after its contact changed to Pat |
| P-C28 | P3 | **[A13]** A waiting row shows only disclosed fields | the field projection → quote amount appears when total is not disclosed |
| P-C29 | P4 | **[A16]** No create statement runs as the issuer | the principal clear before insert → test trigger observes issuer principal on insert; `created_by` names the issuer |
| P-C30 | P4 | **[A15]** A revoke between check and insert is excluded | the access `FOR SHARE` in the create → concurrent revoke commits and create also commits |
| P-C31 | P4 | **[A17]** Portal uploads are keyed by account + access + submission, with their own quota | the account key on the stage → stage of Pat's submission published into Morgan's record |
| P-C32 | P4 | **[A18]** A form on a type with a workflow trigger does not compile | the trigger refusal → `conditionOnRecord` workflow fires on a portal create |
| P-C33 | P4 | **[A18]** Link choices are checked in the writer | the writer's link check → POST with another customer's unit ID stored |
| P-C34 | P4 | **[A18]** A unique field is never a portal input | the compiler refusal → "already used" answer for another customer's PO number |
| P-C35 | P4 | **[A18]** Create cap per account | the cap check → 11th create in an hour stored |
| P-C36 | P5 | **[A19]** Another party's collection never yields a session ID | the `collection.party = pinned_party` predicate → Morgan sees another customer's checkout |
| P-C37 | P1 | **[R4]** A release changing the contact → party relation closes live access; a contact with no party gets no portal | the `party_relation_id` comparison (and, separately, the NOT NULL `pinned_party`) → Morgan still lists rows after the release changed the relation; turn-on commits for a contact with no party |
| P-C38 | P1 | **[R5]** An abandoned portal prompt never jams sign-in | the `verified_at` keying of the new CHECK (key it on `consumed_at`) → open portal sign-in, cancel, start again (and open an X14 link): the supersede UPDATE is rejected and every later prompt fails; also a portal session is never minted from a row with `verified_at` NULL |
| P-C39 | P3 | **[R7]** The field check after the peek loop runs as the portal issuer | the explicit re-install → exposure field check observed under the last grant's issuer (a second issuer without the disclose permission hides a field it should show, or the reverse) |
| P-C40 | P4 | **[R8]** A portal-created record passes the staff create's checks | the parity inventory → portal create stores a record (number, default or invalid value) that the staff create with the same input refuses or numbers differently |
| P-C41 | P4 | **[R9]** Portal stages obey the shared 40 MB pool rule and per-account numbers; a stage for a record that does not exist yet publishes only after commit | the pool/last-20-MB check (and the per-account cap, separately) → account fills the last 20 MB; 9th live stage accepted; stage published into a record ID that exists in another company |
| P-C42 | P5 | **[R10a]** A paid invoice shows no Pay | the `NOT paid.present` predicate → invoice with a matching `card_inbox` row still returns a session ID |
| P-C43 | P5 | **[R10b]** The reveal runs as the collection's confirming actor and leaves no principal behind | the principal install around `card_can_reveal` → link never shows (none installed) or shows only when the portal issuer holds the card permissions; principal setting not empty on return |
| K-C1 | K2 | A kiosk turn acts only as the turn's principal | turn → principal binding → Ana's tap clocks Ben in |
| K-C2 | K3 | Outside-ceiling operations are refused | (structural, S-C1) the kiosk role gains EXECUTE on a record update writer → allowlist fails |
| K-C3 | K2 | A wrong PIN never opens a turn | the hash compare → turn row after wrong PIN |
| K-C4 | K2 | Brute force stops at 5 per person × device in any 15 min | the person × device count → 6th guess evaluated |
| K-C5 | K2 | 10 failures across tablets lock the name on all tablets | the person count → 11th guess on tablet 2 evaluated |
| K-C6 | K1 | A revoked device cannot act | device liveness in the time path → clock-in after revoke |
| K-C7 | K2 | Roster removal and W1 unlink stop the next tap | roster `FOR SHARE` recheck → removed mechanic clocks in |
| K-C8 | K1 | A copied device cookie cannot renew | the device-signature verify → renewal with cookie only |
| K-C9 | K4 | Kiosk-only accounts cannot sign in on the staff origin | the `kiosk_only` check in staff sign-in → passkey-less account gets a staff session |
| K-C10 | K3 | Time evidence names the device | the actor-envelope device field → receipt without device |
| K-C11 | K1 | **[A2]** A device of tenant A is refused at tenant B's kiosk origin | the device-realm match → tenant A device session acts at tenant B |
| K-C12 | K1 | **[A20]** Enrolment proof binds the device key | the key-digest term → owner's confirmation enrols the other pending device |
| K-C13 | K1 | **[A20]** An expired device (age or idle) cannot act | the expiry check → device enrolled 181 days ago (injected clock) opens a turn |
| K-C14 | K2 | **[A21]** 20 failures in any 15 min pause the device | the device count → 21st wrong guess (21 names) evaluated |
| K-C15 | K2 | **[A21]** Windows slide | windowing by fixed start → 5 at 14:59 and 5 at 15:00 both evaluated |
| K-C16 | K2 | **[A21]** Lifetime cap per PIN generation | the generation count → 31st failure over 30 days evaluated |
| K-C17 | K2 | **[A22]** Weak PINs are refused | the weak-PIN check → `123456` stored |
| K-C18 | K2 | **[A24]** A successful clock action ends the turn | the end-on-success → next person's replay of the token clocks Ben out |
| K-C19 | K2 | **[A24]** Turn expiry and action count hold | the expiry (action count) check → action at 91 s (4th action) runs |
| K-C20 | K2 | **[A24]** A turn never starts without the device signature | the start-signature verify → turn opened with copied cookie and PIN only |
| K-C21 | K2 | **[A25]** Runtime and kiosk roles cannot read PIN hashes or call the verifier | (structural, S-C1 allowlist extended to `north_star_runtime`) grant SELECT on `kiosk_pins` to runtime → test fails |
| K-C22 | K2 | **[A25]** `kiosk_events` never carries a PIN, code or digest | the column-type/inventory check → add a `pin_digest` column → test fails |
| K-C23 | K3 | **[A26]** Clock-in only to a job on this kiosk's My jobs | the device-company and in-list check → Ben clocks in to a company-B job from Northline's tablet |
| K-C24 | K3 | **[A27]** The jobs response carries only `jobFieldIds` | the server projection → customer name and price in the JSON |
| K-C25 | K3 | **[A27]** The jobs query takes no caller filter or operand | the parameter refusal → caller-supplied filter replaces `currentRecord` and lists all jobs |
| K-C26 | — | Moved to S-C6 (G0) **[R3]** | — |
| K-C27 | K4 | **[A28]** `kiosk_only` is refused in invite, recover, spare and login creation | each check in turn (four reds) → kiosk-only account receives a passkey or a staff session |
| K-C28 | K4 | **[A28]** The first-PIN code is single-use, device-bound, short-lived and bucketed | the device binding (and, separately, the 3-failure bucket) → code works on another tablet (4th guess evaluated) |
| K-C29 | K2 | **[R11]** A submission during a live lock burns nothing | the live-lock check before `pin-fail` → 100 submissions under a locked name write 100 `pin-fail` rows, move the lifetime count, or extend the lock |

Ordinary tests (no control owed): refusal sentence snapshots, phone layout of portal home and kiosk
grid, idle timeout with an injected clock, correct PINs not counted (21 people at shift start), the
"wrong attempts since last sign-in" line, attended lock reset, drafter held-out cases with unfamiliar
labels for each member across rental, distribution, fabrication, logistics and field service.

---

## 9. Slices (each ends with "Test it yourself", under 10 minutes)

| Slice | Tier | Deliverable | Depends on | Amendments gated |
| --- | --- | --- | --- | --- |
| **G0** | Critical | Roles `north_star_portal`, `north_star_kiosk`; origins and cookies (§4.0); grant and route inventories; actor envelope `audience/deviceId/turnId` with old-receipt verification (S-C6); identity-role grants in the S-C1 allowlist; effective-privilege inventory (S-C1), wrapper context overwrite (S-C5); S-C1..S-C6 | — | A1, A2, A3, R1, R2, R3 |
| **P1** | Critical | Portal access turn-on/revoke/transfer (staff proof), portal ceremony, sign-in/out on the contact RP, sessions, events table, read budget, recover revokes access, `declarePortalContactParty`, home with company name only | G0 | A4, A5, A6, A7, A8, R4, R5, R6 |
| **P2** | Critical | `exposeToCustomerPortal`: list + detail, `contact` and `party` audiences, pinned party, `visibleStates`, relation captions, uniform refusal, audit | P1 | A9, A10, A11, A12 |
| **P3** | Critical | Waiting-for-you rows (live-grant peek) opening existing X14 Tasks | P2 | A13, A14, R7 |
| **P4** | Critical | `addCustomerPortalForm`: purpose-built create writer, server-filled relations, portal upload stages + scanner, by-hand rules, caps, parity inventory | P2, FILES-STAGING-1 | A15, A16, A17, A18, R8, R9 |
| **P5** | **Critical** (new reveal path) **[A19]** | `showPayOnCustomerPortal` over staff-confirmed X15 collections, own reveal reader | P2, X15-S1 | A19, R10 |
| **P6** | Critical | Customer-started pay (only if Q4 says yes) | P5 | — |
| **K1** | Critical | Kiosk realm, device enrol (paired code, owner proof)/revoke/expiry, device key + 24 h renewing session, locked screen, last-seen | G0 | A20 |
| **K2** | Critical | Roster, PIN set/reset with weak-PIN refusal, attempt store and locks, signed turn start, turn end on success, name grid, lock-period rule | K1, X6-W1 | A21, A22, A23, A24, A25, R11 |
| **K3** | Critical | `enableShopKiosk`: `kiosk_my_jobs` projection + clock in/out through the internal time body with device evidence, device-company limits | K2, TIME-CLOCK-1, X6-W5 | A26, A27 |
| **K4** | Critical | `kiosk_only` accounts, refused on every staff credential path, conversion by owner proof, attended first PIN | K2 | A28 |

P-slices and K-slices share only G0 and run in parallel after it (no shared mount chain beyond the
migration number).

**Test it yourself.**

- **G0.** `node --import tsx --test --test-name-pattern="audience inventory" test/postgres/audience-roles.test.ts`
  — prints the portal and kiosk roles' full privilege list (wrappers only) and the route table per
  origin; a contact or kiosk cookie on a staff route gets the staff sign-in page.
- **P1.** On a Record with an enrolled contact choose **Customer portal → Turn on**; the confirmation
  names company, contact, party, and the passkey's enrolment date and enroller; confirm with your
  passkey. On the phone open the contact origin `/portal`, **Sign in**, use the contact passkey: you see
  the company name, no chooser. Turn it off on the Record; reload the phone: "Your access to … has
  ended." Turn it on again, then **Recover** the contact's account: the portal shows closed on the Record.
- **P2.** In Customize say "Let customers see their repair jobs: number, unit, status, next visit."
  Approve; the preview asks which states customers see. Phone: the list shows only that contact's jobs
  and four columns. In Customize remove the disclosure permission for **unit**; reload: the column is
  gone, "Some details are not shared." Change the contact's company on its Record: the phone shows the
  ended-access sentence.
- **P3.** Issue a quote approval to the same contact. Phone home within 24 hours: "Waiting for you (1)".
  Tap it, passkey, approve. Office Record shows the decision as today. Open the same row on a second
  device: "Opened on another device."
- **P4.** "Let customers request service with unit, problem and a photo." Phone: submit. Office list:
  SR-… in **Requested**, customer and contact filled, created by the contact, photo clean. Submit twice
  with the same tap (airplane mode, retry): one record.
- **P5.** Prepare a pay link on an invoice (X15) for this customer. Phone within 23 hours: invoice row
  shows **Pay**; pay in the provider's test page; reload: balance zero.
- **K1.** On the tablet open the kiosk origin; it shows a pairing code. Owner signs in with passkey on
  their phone, chooses **Set up a tablet**, types the code and confirms. Tablet shows the empty name
  grid. Revoke on the phone; tablet: "This tablet is no longer set up."
- **K2.** Add Ben to the roster; Ben tries PIN `123456` on his phone (refused) and sets a good one.
  Tablet: Ben, PIN, turn opens. Enter 5 wrong PINs: locked message; Ana can still use the tablet. Ben's
  next good turn shows "5 wrong PIN attempts since your last sign-in".
- **K3.** "Let mechanics clock in on the shop tablet from My repair jobs." Tablet: Ben → PIN → clock in
  to RO-1042; the screen returns to names at once. Office: RO-1042 Time list shows Ben, "on Shop tablet ·
  Bay 2". Try any other action: there is no button; the API refuses with the ceiling sentence.
- **K4.** Owner creates **Dev Patel (shop tablet only)**, presses **Start first PIN** for Bay 2; Dev
  types the one-time code shown on the owner's phone into that tablet and picks a PIN. Dev cannot sign in
  at the staff origin, and **Recover** on Dev's account is refused with the shop-tablet sentence.

---

## 10. Critical paths

`db/migrations/**` (**every slice, including P5**: its reveal reader is new SQL **[A19]**), identity
process files under `apps/api/src/` that write contact or staff identity or verify PINs, the new
portal and kiosk servers and their route tables, `packages/platform-runtime/src/trust/**` (actor
envelope gains audience, device, turn), and **the actor-envelope change (G0) and K3's use of it in the time body's evidence
(`db/migrations/0133_time_entries.sql` successor); S-C6, in G0, proves existing staff receipts still
verify** **[A27, R3]**. `packages/runtime/src/request-context.ts` is **not** touched (§4.3). A read of
the trunk is owed after G0+P1+K1 (identity surface) and before the first tenant.

---

## 11. One-way doors (owner rulings; recommended answers given)

1. **Audiences are closed:** `staff`, `contact` (grant), `portal`, `kiosk`, each with its own database
   role. A fifth needs a ruling. Recommend accept.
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
7. **D1 — Live disclosure replaces reviewed snapshots for the portal [A10].** X14 ruled "Publish a dated
   customer-facing snapshot … keeps the boundary at the document and fields the dispatcher reviewed"
   (`docs/design-notes/X14-CUSTOMER-LINKS.md:103`). With the portal, any staff edit to an exposed field
   is customer-visible at the next read, whoever made it. Recommend accept for fields, with X14 links
   (documents, signatures) staying snapshot-based.
8. **D2 — A contact credential enrolled for single 24-hour grants becomes a standing credential [A7].**
   Turn-on is a proof decision naming company, contact, party and the credential's enrolment date and
   enroller. Recommend accept.
9. **D3 — External parties can create records [A18].** X14 reserved new-record intake for "its own
   identity and abuse model" (`docs/design-notes/X14-CUSTOMER-LINKS.md:105`); §3.2, §5.1 Create and
   §6.1 caps are that model, for enrolled named contacts only (no anonymous intake). Recommend accept.
10. **D4 — A contact can be shown a hosted checkout session [A19]**, supersedes
    `X14-CUSTOMER-LINKS.md:108` "payment links", only for staff-confirmed collections of the contact's
    pinned party. Recommend accept.
11. **D5 — A staff account can exist with no passkey [A28]**, supersedes the second half of TIME-CLOCK
    door 10 ("no worker without a sign-in", `docs/design-notes/TIME-CLOCK.md:619-620`). Recommend
    accept, with `kiosk_only` refused on every staff credential path and one conversion path.
12. **D6 — The trust actor envelope gains `audience`, `deviceId`, `turnId` (and method, assurance)**:
    every receipt shape after G0 carries them. Door 3 covers the kiosk values; this covers the shape.
    Recommend accept.

## 12. Owner questions (each with the recommended answer; nothing waits)

- **Q1.** Opening a waiting task from the portal: one extra passkey tap (reuse the grant's redeem
  ceremony) or redeem from the portal session silently? **Recommend the extra tap in v1**: zero change
  to the grant model. A silent portal redemption can follow as its own small packet.
- **Q2.** May a mechanic exist with no phone and no passkey (kiosk-only)? **Recommend yes (K4, D5)**: an
  owner-created `kiosk_only` staff account, linked to a worker by W1, first PIN set attended with a
  one-time code (8 digits, 10 minutes, single use, bound to one tablet, 3 failures) shown on the owner's
  screen **[A28]**. It can never receive a passkey or staff session by sign-in, invite, recover, spare or
  login creation; the one conversion path is an owner proof that clears the flag and issues an invite.
- **Q3.** When the portal issuer leaves: close the portals or keep them? **Recommend they close at the
  next read** (door 2) and the staff Record shows "Portal for Morgan depends on Ana" with **Transfer**
  (a proof by the transferee, who must hold the disclose permissions).
- **Q4.** May a customer start a card payment on their own? **Recommend not in v1 (P5 shows staff-
  prepared links only)**. Customer-started pay replaces the staff proof on `card_collections.proof`
  (`0117:56`) with a contact passkey assertion over company, invoice and amount: that is a money ruling
  and P6's own door.
- **Q5.** Portal visibility per contact or per customer company (`party` audience)? **Recommend both,
  chosen per record type** (§3.1): invoices usually per company, jobs often per contact (with the record
  party pinned, A9).
- **Q6.** Should a portal form create land in a staff-review state? **Recommend required**: the form's
  operation must land in a declared non-final state; the compiler refuses a create whose initial state
  has outgoing posting moves without staff action, or that fires any workflow trigger (A18).
- **Q7.** PIN length and limits. **Recommend 6 digits minimum, failures only, sliding windows: 5/15 min
  per person × tablet, 10/24 h per person (locks the name on tablets), 20/15 min per tablet, 30 per PIN
  generation** (§6.3). 4-digit and weak PINs refused.
- **Q8.** What may a kiosk show beyond My jobs? **Recommend only `jobFieldIds` of the jobs view and the
  person's own open clock in this company.** No customer contact data, money, notes or files in v1.
- **Q9.** May a lead use the kiosk to clock someone else? **Recommend no** (TIME-CLOCK Q5 stands): each
  turn is one person's own PIN.
- **Q10.** Kiosk turn and device lengths. **Recommend 90 s / 3 actions per turn, ending on a successful
  action; 24 h renewing device session; device expiry 180 days or 30 days idle; owner revoke at any
  time.**
- **Q11.** **[A23]** Who may unlock a name locked on tablets? **Recommend a lead with
  `reset_lock`, attended, by passkey on their own phone**; the alternative is owner only.

## 13. Not verified (cloud lane)

No product code ran. Line citations were read on `506750fd` with `git show origin/main:<path>`;
behaviour claims about landed slices come from their packet records and the SQL text, not from a live
database. The plan's §5.11/§5.12 is read as the building-blocks rule; no separately named rule was
found. Not read end to end: the gateway outside `:1780-1815`, `time_evidence`'s strictness about extra
actor fields (S-C6 decides), the compiler, the assistant endpoint, report reads and document download
routes (S-C3's route inventory classifies each). The runtime role's grants were not counted by hand; S-C1
derives them from `pg_catalog`. A22's common-PIN share is general knowledge, not measured.

## 14. Changes from the design read

| Read item | Slice | Where folded |
| --- | --- | --- |
| A1 fail-closed ceiling (separate roles, purpose-built writers) | G0 | Header "The ceiling fails closed"; §4.0; §4.3; §5.1 Create; §5.2; S-C1, S-C3, S-C4, K-C2 |
| A2 isolation controls | G0 | §4.0; §4.1 sessions; §5.1; §5.2; S-C2, P-C11, K-C11 |
| A3 origin, cookie, role per audience | G0 | §4.0 table; §4.2 `kiosk_realms` |
| A4 ceremony migration complete, bind at consumption, mirror control | P1 | §4.1 `contact_ceremonies`; P-C12, P-C13 |
| A5 no company chooser | P1 | §1; §5.1; P-C14 |
| A6 writable events table, grain, read budget | P1 | §4.1 `contact_portal_events`, sessions; §6.1; P-C8, P-C15 |
| A7 turn-on/revoke/transfer proof kind and terms | P1 | §1; §4.1 access; P-C17; door 8 (D2) |
| A8 recovery revokes access | P1 | §4.1 access; §6.1; P-C16; P1 check |
| A9 relation changes fail closed; contact liveness | P2 | §3.1 audience; §4.1 `pinned_party`; §5.1; §6.1; P-C18..P-C20 |
| A10 live reader is a new disclosure path; issuer type view; row access | P2 | Invariant 1; §5.1; P-C21; door 7 (D1); packet claim 1 corrected |
| A11 relation captions, file fields, sort/filter, `visibleStates` allow-list | P2 | §3.1; §5.1; §7; P-C22..P-C25 |
| A12 uniform refusal | P2 | §5.1; §7; P-C26 |
| A13 waiting rows pass live-grant peek, disclose nothing new | P3 | §1; §5.1; P-C27, P-C28 |
| A14 24-hour, single-redemption scenario | P3 | §1; §7; P3 check |
| A15 create via 0127-shape writer, one transaction | P4 | §5.1 Create; §6.1; P-C30 |
| A16 issuer authority kept out of the write | P4 | §5.1 Create step 4–5; P-C29 |
| A17 portal staging store, key, quota, limits | P4 | §3.2 `files`; §4.1 `contact_portal_upload_stages`; P-C31 |
| A18 workflow triggers, link check in writer, uniqueness, caps, text-only; intake model | P4 | §3.2; §5.1 Create; §6.1; §7; P-C32..P-C35; door 9 (D3) |
| A19 P5 is a new reveal path, tier Critical | P5 | §3.3; §5.1 Pay; §9 tier; §10; P-C36; door 10 (D4); header supersedes `:108` payment links |
| A20 enrolment bound to device; expiry; last-seen | K1 | §1; §4.2 `kiosk_enrolments`, devices; §6.2; §6.4; K-C12, K-C13 |
| A21 failure-only, sliding, per-person and per-device store, lifetime cap, notice | K2 | §4.2; §6.3; K-C4, K-C5, K-C14..K-C16 |
| A22 weak PINs refused | K2 | §6.3; §7; K-C17 |
| A23 lockout decided: name locked on tablets, attended reset | K2 | §6.3; §7; Q11 |
| A24 turn ends on success; device-signed turn start | K2 | §4.2 `kiosk_turns`; §5.2; §6.2; K-C18..K-C20 |
| A25 no PIN-hash access for runtime/kiosk; no PIN in events | K2 | §4.2; §6.3; K-C21, K-C22 |
| A26 kiosk clock-in limited to its My jobs; own clock-out scope | K3 | §5.2; §7; K-C23 |
| A27 server projection; no caller filters; envelope change critical | K3 | §3.4; §5.2; §10; K-C24, K-C25; envelope control moved to S-C6 (G0, R3) |
| A28 `kiosk_only` on every credential path; conversion; first-PIN code | K4 | §4.2 `kiosk_first_codes`; §6.3; §7; Q2; K-C27, K-C28; door 11 (D5) |
| F1 `staff_spend_attempt` counts calls in one fixed window | K2 | §2; §4.2 "No `staff_attempts` reuse"; §6.3; packet claim 5 corrected |
| F2 `contact_ceremony_sign_terms` not handled | P1 | §2; §4.1 `contact_ceremonies` |
| F3 usernameless sign-in: no account at ceremony creation | P1 | §4.1 `contact_ceremonies` |
| F4 one assertion proves one company | P1 | §5.1 |
| F5 event NOT NULLs | P1 | §4.1 `contact_portal_events` |
| F6 create cannot go through the gateway | P4 | §4.0; §5.1 Create |
| F7 FILES-STAGING keyed by staff principal | P4 | §3.2; §4.1 |
| F8 pay link is a new reveal; P5 tier | P5 | §3.3; §5.1 Pay; §9; §10 |
| F9 grants ≤ 24 h, redeem once | P3 | §1; §9 P3 check |
| D1–D6 unflagged doors | — | §11 doors 7–12 |
| Kiosk residuals | — | §6.4 |

## 15. Changes from the confirm read (round 2)

Confirm read `docs/execution/reviews/PORTAL-KIOSK-confirm.md` (verdict FIX, 11 text items) with its
orchestrator ruling. Where the review offered two options and the ruling named none, the first option
was taken (item 3: the control moves to G0). Item 4 follows the ruling: one release-level relation per
contact type, no party means no portal, a relation change revokes until re-confirmed. Item 5 keys the
CHECK on `verified_at`. Items 10b and 8 are stated as the review requires: whose principal, and what the
writer reproduces.

| Item | Slice | Where folded |
| --- | --- | --- |
| R1 effective privileges incl. PUBLIC; wrappers overwrite request settings | G0 | Header "Not granted means effective privilege"; §4.0 "Wrappers overwrite"; S-C1, S-C5 |
| R2 identity role in the portal and kiosk rows; unauthenticated identity functions; allowlist | G0 | §4.0 table and "Identity-process entries"; S-C1 |
| R3 envelope change and its control both in G0; wrong number fixed | G0 | §4.3; §9 G0; §10; S-C6 (K-C26 moved) |
| R4 `pinned_party` source: release-level relation, no party no portal, relation change revokes | P1 | §3.1; §3.5; §4.1 access; §5.1 chain; §6.1; P-C37 |
| R5 portal CHECK keyed on `verified_at`; session from a verified assertion | P1 | §4.1 `contact_ceremonies`; P-C38 |
| R6 decision kind and gating permission; enrolment facts from `contact_enrollments` | P1 | §4.1 access; §5.1 Turn-on; P-C17 |
| R7 re-install the issuer after the peek loop | P3 | §5.1 Waiting-for-you; P-C39 |
| R8 create parity with the staff create | P4 | §5.1 Create "Parity"; P-C40 |
| R9 upload bytes in the shared staging table; pool rule, per-account numbers, scanner rule | P4 | §4.1 `contact_portal_upload_stages`; P-C41 |
| R10 paid-invoice predicate; whose principal reveals | P5 | §5.1 Pay; P-C42, P-C43 |
| R11 submissions during a live lock | K2 | §6.3; K-C29 |
