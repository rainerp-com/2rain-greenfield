# ADR-0081. Staff sign-in and authority for human decisions

Accepted 2026-11-20 with the orchestrator’s amendments following the Fable read.

An office worker signs in once to work in the ERP. When they approve a release, connect a provider
or confirm a send, the ERP must be able to show who agreed, what they saw and whether they were
entitled to decide. A customer who receives a document request needs access to that request alone.
The plan places identity, delegated administration and policy in the platform. Its G7 admission
includes an isolation review.
[Plan §§12.2 and 12.12](../greenfield-north-star-erp-platform-plan.md#1212-capability-to-stage-delivery-schedule)
· [Pilot topology](../execution/loop-ux-plan.md#then-in-this-order-the-audits-architecture-findings)

## Staff sign-in and recovery

Use user-verified WebAuthn passkeys for staff, including platform passkeys and external security
keys. This works before an email connector exists and gives the person the same gesture for sign-in
and approval. The pilot requires a compatible device or security key. Offer enrollment of a second
passkey. Keep staff credentials on the identity origin and contact credentials on a distinct contact
origin with its own RP ID. Passwords and email codes are outside the staff sign-in methods admitted
in v1.

One HTTPS staff identity origin serves every tenant in the deployment. At setup the owner fixes
its WebAuthn relying-party ID (RP ID) to a registrable parent domain they intend to keep. Local
development uses `localhost`. Verify the exact configured ceremony origin even under that parent.
Changing the RP ID strands existing passkeys and requires attended re-enrollment.
Each tenant/environment has independent staff accounts, including for a person who works in two
scopes. Each account maps immutably to one policy `principal_id` in its scope. Enrollment, recovery
and renaming preserve that mapping. Never join accounts by email or display name.

This pilot deviates from the plan’s password/SSO choice and initial identity-provider integration.
Keep the trusted identity adapter. Key credentials by method and provider credential identifier.
Sessions and decision proofs carry method, assurance and authenticated-at, which consumers use to
evaluate freshness. A future OIDC adapter can produce the same contract.
Store the random opaque user handle, credential ID, COSE public key, signature counter,
backup eligibility, current backup state, transports and revocation state. Request discoverable
credentials, required user verification and attestation `none`. Use a maintained WebAuthn verifier for registration and authentication. Bind a fresh random,
single-use, five-minute challenge to the browser transaction, ceremony and intended account where
known. Check the ceremony type, configured origin, RP ID, credential binding, user presence and user
verification. Verify the assertion signature with the stored public key. Resolve a discoverable
credential to its active account server-side. A credential belongs to one account of one actor type.
Record the method as `webauthn` and assurance as `user-verified-passkey`, a description of the
checks performed.
[W3C WebAuthn verification procedures](https://www.w3.org/TR/webauthn-3/#sctn-verifying-assertion)

An authorized administrator checks the person's identity against the tenant's staff records and
hands them a short-lived, one-use enrollment invitation through a separately established channel.
Bind it to one pending account. Enrollment registers a passkey, then sign-in proves possession.
Adding a key to an active account requires a fresh assertion with an enrolled key. A person with a
spare key can revoke a lost one. After loss of all keys, an administrator with recovery authority
for that account repeats the identity check, records the reason, revokes all old credentials,
sessions and outstanding invitations, and issues a 15-minute enrollment-only invitation. Notify the
person through an existing verified channel. Recovery preserves their principal and grants.

Provision the first tenant owner through an attended, audited installation step which closes
atomically once an owner exists. Record a separately verified owner recovery contact at
provisioning. Loss of the sole owner's keys requires that attended ownership check by the
installation operator, an audit entry and the same revocation and re-enrollment. Ordinary staff
administrators cannot recover a more privileged account. Notify the owner through the verified
channel at recovery and exclude the recovered principal from proof-gated decisions for 24 hours.
Use this same cool-off after sole-owner recovery.

Apply shared PostgreSQL attempt limits to challenge creation and completion, enrollment, recovery
and link redemption. Start with five failed completions per account or invitation per 15 minutes and
30 attempts per source per 15 minutes, with a bounded retry delay. Count unknown account handles the
same way, using keyed digests and the address observed by the trusted ingress. Spend the attempt
atomically before expensive work. Return the same public response for unknown, inactive and
unavailable accounts. Throttling one source expires automatically and survives a process restart.

## Sessions and request entry

Keep sessions in PostgreSQL. At sign-in the identity service creates a new, random 256-bit opaque
session handle and retires the pre-sign-in transaction. Use a single-use, short-lived handoff bound
to the initiating browser's secret, the fixed ERP callback and the intended staff audience to set
the ERP host's cookie. The ERP redeems it through the identity service. Pass only the opaque handoff
in a fragment to the protected callback page and exchange it by POST. Store handle digests in place
of bearer secrets, along with principal, tenant/environment membership, authentication event, issue
time, last activity, deadlines and revocation state. Rotate the handle on reauthentication and scope
changes. Reject all superseded handles.

The ERP cookie is `__Host-erp-session` with `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/` and no
Domain attribute. Use separate host-only cookies for the identity service and contact entry. The
identity and ERP origins are fixed at provisioning. Limit each session to 30 minutes without user
activity and 12 hours from sign-in. Background polling does not extend idle time. Rotation or
activity cannot extend the original absolute deadline. Enforce expiry and active membership on every
request before touching last activity. Sign-out revokes the session family at both origins. Sign-out
everywhere, deactivation and recovery invalidate every session family and outstanding handoff for
that principal under the same account lock. Check revocation at protected writes as well. Compare
shared UTC deadlines at the database, fail closed on clock regression and use an injected monotonic
clock for in-process elapsed time.

The pilot accepts one residual for session expiry. It needs both a database crash and a backwards host clock.
The database sequence preserves the latest observed time across transaction rollback. If PostgreSQL
crashes before a refused transaction's observation reaches durable storage, and the host clock
returns to a time inside the session's validity window, the session can be accepted again.
A session check runs inside the caller's snapshot or protected write. That transaction can have
uncommitted business work and cannot commit solely to persist a refusal. A separate durable
observation would require coordinating an independent writer across the ERP and identity checks.
The pilot keeps the in-transaction check and accepts this combined failure.
[PostgreSQL sequence durability](https://www.postgresql.org/docs/current/functions-sequence.html)

The ERP invokes a database session function in the request’s own transaction. It resolves the
handle digest and live scoped membership, derives the principal and checks deadlines before work.
Protected writes repeat validation in their transaction and serialize with revocation. Include
read validation in the existing snapshot entry statement. Record foreground activity at most
once per minute per session, conditionally in a writable entry or the existing response-boundary
transaction for a read-only page. Combining these calls with existing statements adds zero
transaction round trips. Measure the signed-in page, including activity refresh, against the
SPEED-1 ceiling of three transactions and forty statements.
[NIST session management](https://pages.nist.gov/800-63-4/sp800-63b/session/)

Check Host against the configured allowlist before routing. At each origin, require a POST and a
synchronizer CSRF token bound to the session or pre-sign-in transaction for every browser state
change, including login, logout, link exchange, Customize, Tasks, fragments and assistant actions.
Require matching scheme, host and port for a supplied Origin. Refuse conflicting or cross-site Fetch
Metadata and require same-origin Fetch Metadata if Origin is absent. Preserve fragment and assistant
header checks. Use read-only landing pages for redirects and links, followed by a same-origin POST.
Scope proxy trust to the configured ingress. [Current web entry](../../apps/web/src/app-server.ts) ·
[Assistant Host check](../../apps/api/src/assistant-endpoint.ts)

Supply `authenticateRequest` to the existing `AuthenticatedRequestEntryAdapter`. Its sole staff
identity source in pilot mode is the identity service's verified session lookup. Tenant and
environment must match the session and an active membership. Company selection is explicit and
checked against current grants and stored ownership. Request IDs originate at entry. Reject
caller-supplied identity in headers, query, form or JSON. A task token, assistant conversation or
provider callback cannot select a staff principal. The resulting trusted context supplies
transaction-local tenant, environment, principal and request ID to PostgreSQL.
[Entry adapter](../../packages/runtime/src/request-context.ts) ·
[Database context](../../packages/postgres-provider/src/request-context.ts)

“Acting as” currently posts `localDemoActAs` and sets `northstar-demo-actor`, which selects the
buyer or manager fixture. Keep this only in explicitly enabled, loopback-only local-demo composition
with its own store. The pilot serves no switch route or selector, rejects that field, disregards the
fixture cookie and refuses startup with demo identity enabled. Demo decisions carry fixture
provenance. Give the pilot its own composition root whose import graph excludes the demo actor,
demo seeding, CLI and fabricated cookies. Test the graph and the running configuration.
Ordinary ERP operations still trust the runtime’s transaction-local identity setting. A compromised
runtime or worker can attribute such work to another person. The pilot owner accepts this residual
for ordinary operations. Independently issued proofs protect the decision kinds below.
Existing server-asserted approvals retain their historical provenance and are ineligible
for new pilot effects.
[Composition](../../packages/postgres-provider/src/composed-application-runtime.ts) ·
[Switcher](../../apps/web/src/surface-runtime.ts)

## Human decisions and activation evidence

Two existing grants matter here. The runtime can call `workflow_decide_approval` under its asserted
principal. It can also insert release approvals and activation verification receipts. Changing the
source of the request identity alone would leave these database paths open.
[ADR-0073 authority boundaries](ADR-0073-workflow-isolate-and-authority.md#authority-boundaries) ·
[Both filed findings](../execution/current-plan-archive.md#filed-during-the-freeze)

For each decision below, the ERP proposes a target. On its own origin the identity service loads the
canonical pending operation, displays its material terms and the proposed decision, and asks the
signed-in person to confirm with their passkey. Bind the one-use WebAuthn challenge to that session,
actor, tenant, environment, company where applicable, action, outcome, exact target digest, release
and applicable fence. Require an assertion for **this decision** within five minutes. Changing the
target, answer or fence requires a new review and gesture. The assistant may prepare a proposal and
direct the person to review it.

Each of the five decision kinds has one narrow SECURITY DEFINER read function executable by the
identity service. Given the pending target and verified scope, it returns ordered labeled material
terms and their versioned canonical digest. The identity service displays those terms through one
generic confirmation page and binds the returned digest. The consuming function uses the same
projection under lock. The proof schema supports one reviewed batch of N explicitly listed targets
of the same kind, outcome and scope with one ordered aggregate digest, individual target IDs,
digests and fences. Show every target before the gesture. Consume the complete batch atomically.

A business operation that constitutes one of these decisions, a signature or a change of identity
authority requires its corresponding proof or identity-service ceremony. An ordinary internal
operation such as approving a purchase order relies on the verified session principal, current
manager grant and the operation’s existing approval checks. Escalating it into an outward send
requires the send proof. Workflow dispatch takes the approver from the consumed proof row and
rechecks that person’s live authority. The run’s approver field is historical display data.

| Decision | What the person confirms |
| --- | --- |
| Release approval | Candidate ID/root, verification evidence, diff digest, preparation, source pointer and expected fence. Preserve existing eligibility and segregation of duties. |
| Customization approval | Exact patch and base, candidate and displayed diff. Use the ordinary release approval path and link both records to the same decision. |
| Workflow approve or decline | Pending plan, canonical arguments, run and occurrence, effect cursor, company, release root and fence. At dispatch recheck human authority, automation grants and the active fence. |
| Provider connection | Company, installation, provider account, operation scopes and action. A provider callback proves account linkage. Enabling the installation requires confirmation of the observed account and scopes. |
| Outward-send confirmation | Company, installation and sender, recipients, message revision and content digest, exact attachment versions and digests. Dispatch rechecks live consent, document access and installation state. |

Only the isolated identity service can issue a decision proof after verifying the assertion. Keep
its database login, keys and confirmation page outside the serving runtime and workers. Record the
proof as an immutable row whose database writer is the identity service. An authorized decision
writer consumes this proof once, under lock, rechecks session, current policy, exact target and
expiry, and commits the decision and append-only audit together. Persist principal, actor type,
authentication method and assurance, authenticated-at and decided-at UTC, outcome, request ID and
binding to the reviewed facts. Keep a non-secret evidence ID. The protected transaction and
revocation serialize on the same account and session state. A retry of the same committed decision
under current authority returns its receipt. A different action cannot reuse it. Recompute the
digest from the facts used by the writer. A caller-supplied digest or assertion of freshness cannot
satisfy this check.

Workflow Cancel uses the existing authorized remedy without a decision proof. It stops work without
advancing the run fence or authorizing dispatch.

Release and Customize approval creation independently renders the diff from the recorded source
and candidate releases. The verifier compares the rendered text and both diff digests before it
records the approval.

Remove the runtime's direct decision writes and access to the old workflow decision function.
Replace the release-approval insert and workflow decision grant with narrow operations that enforce
the proof at the database boundary. Apply that same boundary to provider enablement and send
confirmation. Give only a separate activation verifier permission to record an activation
verification receipt. It independently checks the committed approval/proof, immutable candidate
verification evidence, activation attempt, locked pointer, release root, swap receipt and fence
using the activation kernel, then records the observed outcome. Attribute that check to the verifier
and reference the human decision. Reconciliation uses the same verification path. Remove runtime
insert rights from `release_activation_verification_receipts` and any equivalent function, role
membership or alternate completion path. Route writes to pointer, swap and outcome records through
the authorized activation kernel as well. Successful verification requires its independent read-back
of the activated state. A set of runtime-authored inputs is insufficient. Run provisioning and
migrations separately. The pilot web and worker processes have no credentials or role membership for
owner, authentication or verifier functions.
[Release contracts](../../db/migrations/0004_release_activation_contracts.sql) ·
[Activation kernel](../../db/migrations/0005_release_activation_kernel.sql) ·
[Workflow decision grant](../../db/migrations/0041_workflow_authority.sql)

Slice 2 changes these grants on `platform` objects for `north_star_runtime` and any worker
that inherits equivalent access. Preserve policy-scoped SELECT where already granted.

| Existing grant to revoke | Replacement authority |
| --- | --- |
| INSERT on `release_approvals` (0004) | Proof-consuming release decision function. |
| INSERT on `release_activation_swap_receipts`, `release_activation_attempt_outcomes`, `release_activation_outbox`, UPDATE on `active_release_pointers` (0005) | Activation kernel only. |
| INSERT on `release_activation_verification_receipts`, `release_activation_reconciliation_starts`, `release_activation_reconciliation_alarms` (0005) | Independent verifier and reconciliation functions only. |
| EXECUTE on `workflow_decide_approval(uuid,integer,bigint,text,text)` (0041) | Proof-consuming decision function. |
| INSERT on `customization_patches` (0029) | A scoped proposal writer records session authorship. Approval is a separate release decision. |

Only dev/test provisioning creates the fixture proof-issuer role. Its proofs carry fixture
provenance. Pilot provisioning checks the database catalog and refuses a database with that role.
The pilot accepts only independently issued pilot evidence.

Close the two filed findings only when slice 2 demonstrates both boundaries with the actual runtime
and worker roles. Until then the workflow scheduler and real email/maps providers are limited to the
explicitly enabled local demo. Pilot provider connection and outward sends also require their own
connector and delivery gates. Staff signatures need authenticated signing and the exact document
challenge after slice 2. This ADR is ADR-0078’s external-identity ruling. Customer uploads and
signatures require both DOCS-1 and verified contact redemption in slice 5.
[Workflow](ADR-0073-workflow-isolate-and-authority.md#authority-boundaries) ·
[Documents](ADR-0078-governed-documents-files-templates-and-signatures.md#signing-and-attribution) ·
[Connectors](ADR-0080-connector-framework.md#who-can-connect-a-company)

## Customer and contact links

Staff issue a signed, revocable invitation to one named contact associated with the record, for one
purpose and at most 24 hours. The signed envelope carries a random grant ID, issuer, contact
audience, expiry and key ID. Scope the immutable grant to tenant, environment, company, contact,
record and the exact upload categories, document version or signature slot and PDF digest. The
signing key stays in the identity service. Check the permitted signing key and algorithm, signature
and stored scope on redemption. Reissue a new grant when the target changes. Deliver the secret in a
URL fragment to a dedicated contact origin, clear it from browser history after capture, and send it
only in the protected POST. Use no third-party resources, no referrer and no caching on that page.

Possession locates the request. To redeem it the person must also authenticate as its named contact.
In v1, authorized staff verify the contact through an established relationship and separately enroll
a contact passkey through an attended handoff. Staff invitations and contact enrollment have
distinct audiences. A contact with no enrolled credential must finish that independent enrollment
first. An email code to a previously verified address can be considered when email delivery exists.
It would require its own assurance decision. In practice, customer uploads for contacts without
attended enrollment are blocked until email codes exist. Keep the method field open. Contact
accounts belong to a single tenant and company within an environment. Fix the distinct contact
RP ID and exact origin at deployment under the same permanence rule as the staff RP ID.

In one transaction check the contact, purpose, stored association, live policy, expiry and
revocation, consume the grant once, and issue a bounded contact session for the same scope, expiring
no later than the invitation. Two browsers redeeming concurrently yield one session. Each view,
upload stage, publish or sign operation rechecks that scope and revocation. Viewing admits the named
version, deciding (amendment below) admits one designated outcome on it, upload admits the requested slots and their submission receipt, and signing requires a
separate fresh challenge over the displayed PDF and consent. Signing records the contact's passkey
method and assurance. Contact principals and sessions have no staff memberships or staff audience.
[Upload grants and signing receipts](ADR-0078-governed-documents-files-templates-and-signatures.md#signing-and-attribution)

### Amendment 2026-12-05: the Decide purpose (owner ruling)

The owner admitted a fourth contact purpose beside View, Upload and Sign. A named, enrolled
contact holding a live grant may approve or decline the exact issued version of one record
through that link. The decision moves only one of two moves that the released link
definition designates for the customer, one per outcome. Each designated move is an ordinary
declared transition of the link's own record type, which is not a line (parent-scoped child)
type. Its only precondition is its prior state. It has no staff approval block, review fields,
guard rule, engine or posting binding, and no recordTransitioned trigger matches it, including
one with no source state. The record type has no conditionOnRecord workflow, so a customer
decision starts no workflow. Neither outcome lands in a state where the header or its lines stay
editable. The compiler admits these moves and the contact writer checks the edge again. The
decision is bound to the issued version's digest, currency, exact amounts and complete source
row set, verified under locks at commit, and to a single-use server challenge for that session,
grant, version and outcome. A revised version needs a fresh decision on a new invitation. One
decision per record, definition and reviewed version is allowed. It commits with its move, the
move's transition occurrence, one trust receipt (invocation, change document, domain event,
outbox) naming the contact, and its audit event, or not at all. A customer decision is not an
internal approval. It never records, satisfies or bypasses one. Proposing field values
(structured intake) is not admitted by this ruling.

## Staff administration

Expose invite, grant, revoke, deactivate and recover as governed Semantic Operations. Use the
existing tenant/environment roles, permission grants and company-scoped memberships. A delegated
administrator has explicit grantable roles and companies within their own live authority. Check the
whole proposed change, including every company affected by a role edit. Require a fresh passkey
decision for account recovery, deactivation and authority changes. Refuse self-elevation, actions on
peers outside the delegated remit and removal of the last active tenant owner. Serialize that last
check. An invitation binds the intended principal and authorized assignments, expires after 24 hours
and is consumed once. Recheck the inviter's grantable scope at enrollment.

Write the acting administrator, subject, before/after scope and reason with the mutation.
Deactivation revokes access, increments the policy epoch through the existing grant model and
preserves business and audit history. Recheck current grants on every use, including after a company
switch and on an already open task. Groups and support impersonation are outside v1. The tenant
owner or an administrator with explicit grantable automation scope provisions and revokes service
principals using the same policy and audit model. These principals have their own narrow grants
and no human credentials, staff sessions or human decision authority.
[Policy roles and memberships](../../db/migrations/0025_current_authorization.sql)

## Pilot persistence

The pilot runs the ERP, isolated identity process and PostgreSQL on one machine behind HTTPS
ingress. The independent verifier joins in slice 2 and the contact origin in slice 5. These
depart from the plan’s single web/API process so each service can hold only its own database
login and keys. A second web process connects to the same PostgreSQL stores. A response acknowledging a draft edit or task
step follows its durable commit. Bind each row to tenant, environment, owner principal, authorized
company scope, pinned release and revision. The browser holds an opaque locator. Recheck access
before resuming and return a stale-state result when the pin or revision has moved.

| Process-local state today | Durable pilot state |
| --- | --- |
| Document editor `buffers` | Versioned draft header and lines, entry/selection state, base revisions, in-progress creates, pending save steps, stable request keys and acknowledged receipts. Rebuild lookup displays through current queries. |
| Task `sessions` | Ordered rows and inputs, prepared confirmation and its digest, release/fence, step cursor, request keys, results/receipt references and completion or recovery state. |
| Assistant conversations and pending plans, when served | Owner/company, bounded conversation history, budget consumed, pinned proposal and its expiry, decision and execution/undo receipt references. An interrupted turn resumes from its recorded outcome or reports interruption. |

Expire inactive unfinished drafts and interactive task state after one hour. Cap live drafts
and tasks at 500 combined per scoped principal. Reject excess creation before acknowledging it.
Keep committed business receipts and recovery keys through reconciliation even after UI expiry.
Coalesce typing locally, commit each acknowledged edit batch or task step once, and show pending
edits until commit. Measure these writes separately from the read-only page budget.

Use a version check for edits and a bounded, fenced database claim for execution. Persist the step
and its idempotency key before calling the gateway. After a lost response, recover the committed
receipt by that key before advancing or retrying. One instance can then finish work begun on
another. Existing customization patches, workflow journals, decision evidence and outbox receipts
retain their existing stores. Request-local caches can be rebuilt.
[Draft buffers](../../apps/web/src/document-editor.ts) ·
[Task state](../../apps/web/src/surface-composition.ts) ·
[Assistant state](../../apps/api/src/assistant-endpoint.ts)

## Migration and proof

The first implementation slice adds a forward migration for scoped accounts, credential public keys,
challenges, session families and handle digests, enrollment/recovery records, shared attempt
counters and append-only authentication audit. Use composite scope keys, forced RLS and narrowly
granted functions for pre-authentication lookups. Only the identity service can write verified
authentication events. From creation, revoke TRUNCATE from application roles and PUBLIC and
install a refusing BEFORE TRUNCATE statement trigger on audit and proof tables. Later slices add decision proofs and restrictions on existing writers,
contact grants and durable work state as they are used. A legacy decision keeps its original
provenance. Require a new decision for pending pilot work. Allocate each migration after the highest
on freshly fetched `origin/main` at merge, regenerate the snapshot and migration-list tests, rerun
CI, and re-fetch before push. Serialize migration merges and renumber on collision. Assign any
required surface rung by the same rule. A deployment must support every parser and surface floor
already used by a tenant.

Allowlist identifiers, event types, times and outcomes for audit and diagnostics. Keep credential
material, WebAuthn payloads, cookies, CSRF tokens, codes, invitations and signed URLs out of logs,
proxy traces, errors, exports, business payloads and assistant tools or prompts. Private passkey
material stays with the authenticator. Give the assistant no credential or confirmation endpoint.

| Implementation check | Required observation |
| --- | --- |
| Session fixation, expiry and sign-out | A pre-login handle and a replaced handle both fail. Inject clocks at idle and absolute boundaries, including active polling and a clock regression. A second instance refuses a revoked session. |
| Cross-site request and identity input | With a valid session, wrong Host or Origin, conflicting Fetch Metadata or missing CSRF token prevents every protected mutation. Identity headers, form/JSON/query claims and the demo switch cannot turn a signed-in buyer into a manager. No session yields no staff context. |
| Decision and activation authority | As the actual runtime and worker roles, a matching principal setting and complete pending plan yield zero decision or verification rows without the independent proof or verifier. Exercise direct table and function entry. Change one bound fact, revoke authority, or repeat a proof and observe zero new effects. A valid confirmation and verification produce the linked evidence. |
| Contact scope and replay | Open a forwarded link as a different verified contact, then race two redemptions as the intended contact. Count one consumption and one scoped session. An expired or revoked grant, another slot and a staff endpoint all refuse it. |
| Administration and credential handling | Exercise enrollment, spare-key sign-in, recovery, account deactivation and a delegated admin's out-of-scope grant. Inspect audit rows, captured logs and model inputs for synthetic credential markers. Observe atomic rate limits from two instances. |
| Restart and concurrent work | Save on A, read on B, interrupt after business commit and resume on B. Observe the acknowledged draft values, one business effect, one receipt and one cursor advance. Another principal cannot resume it. |

Chromium’s virtual authenticator exercises enrollment and sign-in over the configured ERP/identity
origin pair. Map two distinct test RP domains to loopback for the wrong-RP case and use trusted
test HTTPS certificates. Check wrong origin, missing user verification, reused challenge,
cross-ceremony challenge, handoff replay and cross-tenant use. Race two first-owner bootstraps
and two last-owner changes. Refuse delegated recovery of a higher account, a new pilot effect
based on a legacy approval, and pilot startup with demo identity enabled. Exercise TRUNCATE
refusal as the actual application roles.

## Delivery after the design ruling

1. One ERP/identity origin pair, staff passkeys, sessions, session-bound principal and minimal
   attended bootstrap, invite, enroll, deactivate and recover. Stop after integration.
2. Decision proofs, batch binding, independent verification and revokes. Demonstrate both filed findings closed.
3. Staff administration through delegated roles and company grants.
4. Durable drafts and task recovery across restart and two serving instances.
5. Contact enrollment and scoped upload, view and signing links after DOCS-1.

## Amendment 2026-12-18 — the install step seats the owner (accepted)

**Status: accepted. The owner approved the ruling on 2026-12-18 (packet OWNER-SEAT-1, which
also carries STOCK-ACCOUNT-SETUP-1).**

The attended installation step that provisions the first owner (above, "Provision the first
tenant owner") also seats them, in the same transaction. "No operator" begins after it.

- **Working permissions come from the seat, never from a self-assignment.** The owner holds every
  active permission the company's currently verified published design declares, each named one
  by one (so explicit-only permissions are included), the three runtime boundaries, the engine
  grants those permissions' operations and read models need, the Customize author grant and
  books configuration. The seat is re-synced, **add-only**, whenever a newer design finishes
  verification: a revoked seat row stays revoked, and a permission a later design retires stays
  on the seat. The refusal of self-assignment (0118 `staff_membership_authority`) and of
  self-elevation (Staff administration, above) are unchanged.
- **The licence to assign roles** (release approver eligibility, which a staff owner needs to
  grant a company role) is recorded by the same install step, once. A second bootstrap, raced
  or not, is still refused. The owner therefore also passes the eligibility half of platform
  release approval, design approval, workflow retry and cancel, and (outside pilot mode) workflow
  approval steps (the owner holds every installed permission, price-list override permissions included).
- **The owner names a design reviewer** with a fresh passkey decision of kind `reviewer`
  (`appoint` or `remove`). The consume step writes the subject's eligibility, marked by the
  decision's proof as **design review only**: such a reviewer may approve a customization another
  person drafted, and is refused: any platform release (`release` decisions and any release
  approval of a preparation without customization patches); any upgrade to a new platform
  release, of any company, customized or not (a `customize` decision or release approval of a
  preparation that has a `customization_upgrades` row, patches or not; the runtime, not the owner,
  is its maker, but the owner is refused it too when they authored a patch it replays: a second
  full approver the owner names approves it, amendment 2026-12-19); and workflow retry and
  cancel (`retry` decisions and `workflow_apply_remedy`). The decision's terms say so in plain
  words. The owner can never name themself, an automation principal or an AI employee. Approving
  one's own design stays impossible (0092 maker check, release approval maker-checker). The maker
  of an AI-drafted design is the person who asked for the draft; there is no AI exception, so
  that person is never its independent approver (orchestrator ruling 2026-12-18).
- **Workflow approval steps.** No staff decision kind decides a workflow approval step today, and
  pilot mode revokes `platform.workflow_decide_approval` from the runtime role (0055), so nobody,
  design reviewer included, decides one through the pilot. Any future decision kind for workflow
  approval steps must apply the design-review-only bar: `workflow_approval_worklist` (0070) reads
  raw eligibility.
- **Published roles carry their engine grants.** The staff role catalog adds, for each selected
  permission, the registered capability's engine grants (the SQL mirror of
  `capabilityEngineGrants`), so an assigned bookkeeping role can start the books.
- **Explicit-only permissions.** A capability may be explicit-only (today: setting up stock
  accounting, a permanent choice). No role receives it implicitly: a role's `"all"` (the
  published Admin, either local-demo role, any owner-published role) skips the app permission of
  every operation whose effect is that capability, and so its engine grant. Only a role whose
  permission list names it, or the owner seat, holds it.

Rejected: dropping the self-assign refusal; a reviewer flag on published roles (it would change
the canonical language); granting at company creation. Everything stays inside one tenant and
environment; an owner of one tenant holds no row or eligibility in another (eligibility itself is
per tenant: the owner of a second environment of the same tenant is a tenant-wide approver).

## Amendment 2026-12-19 — the owner names a second full approver (accepted)

**Status: accepted. Owner ruling delegated to the orchestrator, 2026-12-19 (packet OWNER-SEAT-2).**

Correction to the amendment above: the owner is not an upgrade's maker (the runtime prepares it),
but the decision's terms list the author of every customization patch the upgrade replays onto
the new platform release (0163/0195 `staff_release_terms`), and the maker check (0092
`staff_release_target`, also 0055 `staff_decision_terms`) refuses any author. An owner who drafted
the company's designs is therefore refused the next platform upgrade, and a design reviewer is
barred from upgrades. Only the authority layer and the release-approval insert trigger pass the
owner; the decision path does not.

Changed 2026-12-30 (owner: "Yes, allow it"; UPGRADE-REPAIR-1, migration 0481): somebody who
holds the owner seat and is the only person who could approve it may approve an upgrade that
replays the company's live changes, their own included. As soon as somebody else can approve,
the paragraph above holds again. ADR-0006, amendment 2026-12-30, has the whole rule. Since
2026-12-31 (OWNER-WHEN-STUCK-1) somebody else who made a part of it does not count there.

- **The owner names a second full approver** with a fresh passkey decision of kind `approver`
  (`appoint` or `remove`): a signed-in (active) person of the same tenant and environment, never
  the owner themself, an automation principal or an AI employee. Only a staff owner may decide it.
  It reuses the `reviewer` authority, terms reader and consume step (migration 0200). The consume
  writes a release approver eligibility event whose id is the decision's proof; event and proof
  are the audit rows of appoint and remove. `staff_design_review_only` marks only `reviewer`
  proofs, so this eligibility is full: platform releases, upgrades, designs, workflow retry and
  cancel. A design reviewer may be raised to a full approver; `remove` ends either.
- **The maker check is unchanged.** Nobody approves a change they made or a replayed patch they
  authored, the second approver included; the maker of an AI draft is its requester.
- **Company.** Release approval and eligibility are per tenant (the company install): one
  appointment covers that tenant's environments' releases and reaches no other tenant.
- **Staging an upgrade for a staff decision.** `prepareUpgradeReview` writes the upgrade's
  preparation with every check `approve` runs and no approval; the activation worker makes an
  approved upgrade live under the owner's go-live setting. Nothing in production calls it yet.

Rejected: loosening the maker check for the owner or for upgrades; letting replayed patches stop
counting as authored; an operator-created second approver at each platform release.

## Amendment 2026-12-20 — the raise takes effect; the worker stages upgrades (accepted)

**Status: accepted. Orchestrator charter, 2026-12-20 (packet OWNER-SEAT-3).**

Correction to the amendment above: "a design reviewer may be raised to a full approver" never
took effect. Its consume wrote an eligibility event equal to the current one, the approver policy
trigger (0005) refused it, the decision rolled back and the owner saw "Confirmed". And "nothing
in production calls" `prepareUpgradeReview` meant claim 4 of OWNER-SEAT-2 held only in a test.

- **The raise is its own event.** The trigger admits exactly one unchanged event: eligible=true
  over a design-review-only eligibility whose authority is this tenant's `approver appoint`
  proof naming that person (migration 0205). It bumps the approver policy version like every
  event. Every other unchanged event is still refused. Lowering a full approver to design
  reviewer is refused before signing: remove first, then name them design reviewer.
- **A refused owner-seat decision says so.** A `reviewer`/`approver` decision the verifier
  refuses is a terminal receipt (`not-applied`, with its reason), never retried; the decisions
  screen reads "Not applied, because …".
- **The worker stages upgrades.** Each staff worker pass stages every drafted upgrade of the live
  release onto the worker's own first-party release through `prepareUpgradeReview`, which returns
  the existing preparation for the same upgrade, pointer and fence. No new login or grant.
- **Terms.** The appointment counts in every company and environment of the account; it unlocks
  releases, upgrades, designs, workflow approval steps and workflow retry or cancel, each only
  for another person's work; naming or removing any approver voids approvals stored but not yet
  live. Corrected in review: releases, upgrades and designs need a staff role for all companies;
  with a role for one company only, a full approver still retries or cancels that company's
  workflows and decides its workflow approval steps (owner ruling: keep the behaviour, state it).
  A removal takes effect when the staff worker next applies decisions (every 30 seconds by
  default), not at the moment of confirming; until then the person can still approve.
- **Review fixes.** The people list shows each person's Staff ID (names are not unique), lists
  people after every pending decision, says when more than 50 match, pages and searches by name.
  An upgrade the worker cannot stage is remembered for that upgrade and live pointer, fence and
  release (no storage prepared again each pass) and shown on the owner's Customize page; the
  storage login is fully checked before staging; a worker whose release was recorded before the
  live base never stages the downgrade. Staging also runs under `STAFF_WORKER_UPGRADES=hold`
  (owner ruling: hold means "do not go live", not "do not prepare"; it prepares inert storage).

## Amendment 2026-12-22 — staff review admits the approval of a move (accepted design APPROVAL-ADMIT-1)

- **A named list, not "anything without storage".** A staff review shows a reviewer a change without
  storage only when its kind is on the list `staff_reviewable_without_storage`: a composed staff role
  (0195), and now `requireApproval` for one move. Every other change still needs prepared storage.
- **An exact shape.** Only `kind`, `entity`, `action`, `required`, `approver` and
  `requesterMayDecide`. Values the asker enters, edits and `whileIn` are refused, by the worker (which
  also rebuilds the change with the form's own function and compares the bytes) and again in SQL.
- **On and off are not equal.** Putting an approval on only limits people. Taking it off, or naming who
  approves, can give people more to do, so its author must hold the owner seat now, asked in
  `staff_release_terms` when the design is reviewed, signed and applied.
- SIGNIN-KINDS-1 (2026-12-23, owner: "Build meanwhile; switch nothing on until I say yes"): the kinds
  a staff review admits, with storage or without, are one list read by the worker and by the
  database (`staff_change_admitted`): what the ready forms write, plus the rows of
  `staff_change_admissions`, a table that is empty after an install and that only the installer's
  `staff open-kinds` writes, per customer, with the ruling as typed and the login that ran it. A kind is
  judged by what it contains: customer links, tax, stock, posting steps and workflow starts stay
  closed inside an open kind. A set holds only what the forms write, or only opened kinds. Taking a
  live approval off or naming who approves inside a set, and any new action or opened stage on a type
  that has an approval, asks the owner seat. A kind closed later stops a prepared or an approved
  change that is not live yet.
- PAIRS-FIX-1 (0287): one exact pair more is among what the ready forms write: an approval put on,
  without a named approver, and the stages of the same record in which Take works. The database holds
  its shape, the worker rebuilds it, and a type that has an approval already still asks the owner seat.
- BATCH-267 (0289, owner: money, stock and bookings one by one): a part of a ready form can wait for a row
  of its own in the same table: `finishedGoods`, `goodsBack` and `approvalStock` (the pair of PAIRS-FIX-1
  above). Closing one stops a prepared change too.
- APPROVE-BY-AMOUNT-1 (0300): `approvalAmount`, who approves depends on the amount, waits for a row of its
  own the same way, and its author needs the owner seat, as naming an approver does.
- SOLE-GIVER-1 (0367, owner 2026-12-26): the only person of a company who may give roles may give themself
  a role that holds a right to correct clocked time and nothing else. Who counts as a second person is
  0209's rule. Every other decision about oneself stays refused, and the history names each of these.
- **Unchanged.** Who approves a design (another person, or the sole owner under 0209), who decides a
  record (0222), every permission, grant, limit and timeout.
