# STAFF-DRAFTS-DESIGN-1 — signed-in staff drafting in the production process split

Design only. Base `b8c587ad3` (`claude/fix-245`); ACCOUNTING-WIRING-1 (`0e626b52c`) read. Every
reachability claim was checked by reading the production entry points (`apps/api/src/staff-main.ts`,
`pilot-composition-root.ts`, `staff-services.ts`, `staff-publisher.ts`), not test helpers. Grant
claims marked **[probe]** were checked on PostgreSQL 16 with all 199 migrations applied and the
store put in pilot mode (`claim_staff_store_mode('pilot')` then
`staff_configure_store_writers('pilot')`), using `has_table_privilege` and
`has_function_privilege`. The probe was throwaway and is not committed.

## 1. Evidence: how production is split today

### 1.1 Processes and database logins

| Process (`staff <mode>`) | Entry | Database login(s) it receives | Customize role today |
|---|---|---|---|
| `erp` (faces the internet, TLS) | `staff-main.ts:335-378` → `createPilotApplication` | `STAFF_RUNTIME_DATABASE_URL` = `north_star_runtime`, optional `north_star_approval_issuer` (`staff-services.ts:14`, asserted at `pilot-composition-root.ts:93-95`) | none. It is never handed a draft writer (below) |
| `identity` (passkeys, Decisions) | `staff-main.ts:439-478` | `north_star_identity` | lists review choices (`0055:415-437`, `staff_review_choices` granted to identity only) |
| `decisions` / `activate` (one-shot runs) | `staff-main.ts:118-136` | `north_star_activation_verifier` | applies passkey decisions, then activates |
| `worker` / `activations` | `staff-main.ts:138-282` | verifier, plus the **publishing login (installer-owned)**, runtime, materializer and module-runtime logins (`staff-services.ts:15-21`) | `openStaffPublisher` builds the full `PostgresCustomizationService` (`staff-publisher.ts:122`), but only `activateApprovedAttempt` and `reconcileServing` are exposed (`:139-145`) |
| `scanner` | `staff-main.ts:37-46` | `north_star_document_scanner` | none. It is the precedent for a narrow local-socket service (`staged-scanner-worker.ts`) |
| `bootstrap`, `contact-*` | `staff-main.ts:66-116, 284-312` | installer (`STAFF_INSTALLER_DATABASE_URL`), run by the operator only | none |

The supervisor withholds every other `*_DATABASE_URL` from a child, the installer's included
(`staff-services.ts:50-63`). The composed application (`apps/api/src/main.ts` →
`composition-root.ts`) runs on one superuser `DATABASE_URL`. It is the dev and demo server: its
Customize screen and assistant are served only when `identityMode === 'LOCAL_DEMO'`
(`composition-root.ts:233, 359`).

### 1.2 Who can write what, in pilot mode **[probe]**

| Object | runtime (`erp`) | Who else |
|---|---|---|
| `customization_patches` INSERT | **no**. Revoked in pilot (`0055:252-256`). Only through `staff_propose_customization`, which derives the author from the session handle (`0055:363-379`) | owner (installer) |
| `tenant_releases`, `app_package_revisions`, `release_verification_evidence` INSERT | yes (`0003:539-540`) | |
| `release_activation_preparations` INSERT | yes. The policy needs only *some* principal id (`0004:961-972`); it does **not** bind to the session | |
| `north_star_internal.module_storage_generations` INSERT | **no**. SELECT only (`0007:772`) | materializer (`0007:763`) |
| `platform.provision_inventory_scope` EXECUTE (scope repair) | **no** | installer |
| `release_approvals` INSERT, `active_release_pointers` UPDATE | **no** (`0055:252-257`) | verifier |
| `pg_advisory_lock(bigint)` | yes | |
| `customization_permission_roles()` (the `customize_author` check) | yes (`0040:3-47`) | |

### 1.3 What refuses a draft from the staff screen

1. **Composition.** `createPilotApplication` builds the field, refund and role draft screens only
   when `options.draftStaffPreview` is passed (`pilot-composition-root.ts:163-200`; the role
   composer also needs `staffRoleHolderLosses`, `:190-191`). `staff-main.ts:339-374` never
   passes it. The only caller that does is `test/helpers/staff-browser-fixture.ts:409-456,
   654-656`, which opens the writer with `openCustomizationService` on the superuser URL.
2. **No generic screen.** `createSurfaceRuntimeServer` receives `customize = undefined` in
   pilot (`pilot-composition-root.ts:224-225`), so `/?customize` is not served
   (`app-server.ts:239-240, 1170-1186`). The demo Customize screen drafts every kind, but it
   approves and activates in the same process (`customize-screen.ts:391-431`).
3. **The writer needs installer-level logins.** `openCustomizationService` migrates and
   provisions on the admin URL (`customization-service.ts:4723-4737`). Each draft takes the
   release-scope lock on an admin connection (`#locked`, `:3799-3826`, through
   `withReleaseScopeLock`, `composed-application-runtime.ts:1613-1634`) and repairs inventory
   scopes there (`#repair`, `:3828-3853`, which calls `provision_inventory_scope`:
   **runtime cannot**). A draft that adds a report checks indexes on the materializer login
   (`:2573`). Submit stages storage on the materializer (`#prepareStorage`, `:2894-2909`). It
   also reads `module_storage_generations` and admits the release with the admin pool
   (`:3170-3190, 3222-3236`). The holder count is an admin read across every membership
   (`:2923-2960`).
4. **Submit admits three kinds.** `prepareStaffReview` admits a Builder patch only of kind
   `addField`, `changeSet` or `saveStaffRole` (`:3004`), and an AI patch only of kind
   `changeSet` or `saveStaffRole` (`:3050`). A `changeSet` must match the refund or
   linked-document replay (`:3110-3113`). A release with no storage change is admitted only for
   `saveStaffRole`, both in the service (`:3118`) and in the decision terms (`0195:66-75`).
5. **AI drafting is demo-only.** The assistant and its `CustomizeDrafter` exist only in the
   demo (`composition-root.ts:233-268`). An AI employee's context is not a staff session, so
   `recordStaffCustomizationProposal` returns null (`request-context.ts:977-990`). The fallback
   direct INSERT is refused in pilot (§1.2).

What does already work in production: the author's patch row is bound to the session in SQL
(`0055:366-376`). The `customize` decision needs a separate approver (`0092:26, 78`). Approval
and activation are confined to the verifier and the worker.

### 1.4 Change kinds affected (all 63; `CUSTOMIZATION_PATCH_KINDS`, `packages/customization/src/patch.ts:765`)

| Kinds | Staff screen built today | Submit admits | Reachable in production |
|---|---|---|---|
| `addField` | field preview (`staff-field-preview.ts:667`) | yes | **no** (1.3-1) |
| `changeSet`: linked document, settlement, charge, progress, receipt payable | field preview | yes (`matchesLinkedDocument`) | **no** |
| `changeSet`: customer credit refund | refund screen | yes (`matchesCustomerCreditRefund`) | **no** |
| `saveStaffRole` | role composer | yes, without storage | **no** (also needs the holder count) |
| `addRecordType`, `addChoice`, `addLink`, `addLineTable`, `addDateTimeField`, `addAddressField`, `addDocumentField`, `addUploadCategory`, `addCalculatedDisplayField`, `addDerivedValue`, `addValidation`, `guardMove` | demo screen only | no | **no** |
| `declareLifecycle`, `extendLifecycle`, `requireApproval`, `addLinkedStep`, `saveWorkflow`, `saveLogicBlock` | demo screen only | no | **no** |
| `declareDocumentTax`, `declareDocumentMatch`, `declareJournalCostObject`, `declareOpenItem*` (4), `declareCustomerLink` | demo screen only | no | **no** |
| `declareLineStock`, `declareLineFill`, `declareStructure`, `declareItemFlow`, `addRatePlanVersion`, `bindRatePlan` | demo screen only | no | **no** |
| `declareResource*` (2), `declareBooking*` (2), `declareBookableResource`, `addBookingSlotTasks`, `limitBookingStates`, `addTimeEntries`, `setTimeClockRules`, `addWorkLog` | demo screen only | no | **no** |
| Presentation: `arrangeLayout`, `add*Revision` (7: layout, map view, popup action, presentation, record template binding, report, measure), `saveListView`, `addMetricCard`, `addMapPlacement` | demo screen only | no | **no** |
| Documents and signatures: `declareDocumentGeneration`, `addDocumentTemplateRevision`, `retireDocumentTemplate`, `amendSignatureConsent`, `retireSignatureSlot` | demo screen only | no | **no** |
| `narrowPermission`, `unNarrowPermission` | demo screen only | no | **no** |

## 2. Design: draft any kind, preview it, send it for independent approval

**Already ruled (O1, owner 2026-12-18):** nobody approves their own change. SQL refuses a
decision by the release maker or the patch author (`0092:22-27`), so a company of one can draft
and send for review, but nothing is approved until the owner names a reviewer (OWNER-SEAT flow).
The submit screen says so in plain words.

The goal is the same for every option. A signed-in person who holds `customize_author`
(environment-wide, `0040:38-41`) drafts any kind. They see the server's rendered diff and
submit it, and the change appears on Decisions for a *different* person. The worker makes the
approved change live exactly as today. The AI drafter calls the same `#draft` with
`channel='conversationalAi'` under the same person's session, and submitting its draft needs
that person's on-screen confirmation (`:3040`).

### Option A — a separate `staff drafts` service (ACCOUNTING-WIRING-1 ruling R1)
A new supervised process, `staff drafts`, listens on a local Unix socket, like the scanner. The
`erp` process forwards `{sessionDigest, foreground, op, change, previewBase, confirmedBytes}`.
The drafts service enters the request context itself (`staffRequestEntry` →
`staff_session_principal`) and runs today's unchanged `draftStaffPreview`,
`prepareStaffReview` and `staffRoleHolderLosses`.
- **Logins:** `STAFF_DRAFTS_DATABASE_URL` is the installer-owned publishing login, plus its own
  runtime and materializer logins: the worker's set (`staff-services.ts:15-21`). SQL grants:
  none new.
- **Cost:** a second process with installer-equivalent authority. It parses and compiles input
  that arrives from the internet-facing process, so a parser or compiler bug runs next to the
  installer login. It also adds one more socket protocol to keep in step. The in-memory screen
  confirmation (`staff-refund-draft.ts:40-56`, a WeakMap keyed by the actor object) cannot
  cross a process boundary. The bytes would be re-sent and compared with the stored digest
  (`:3085-3101` already does this).

### Option C — the worker serves the same socket
Same as A, but the existing worker process listens. No new login and no new process. The most
privileged process, the one that swaps the live pointer, would then also handle request
traffic: the largest blast radius of the three options. SQL grants: none.

### Option B (recommended) — draft on the ERP's own runtime login; the worker stages the submission
Nothing in the draft itself needs more than runtime once two installer steps are moved out of
the draft path:
1. **Draft and preview run in `erp` on `north_star_runtime`.** A new
   `openStaffDraftingService(runtimeUrl, realm, release)` builds `PostgresCustomizationService`
   in a *drafting-only* mode:
   - No migrate or provisioning. Identities come from the realm and
     `SYSTEM_EXECUTION_PRINCIPAL`, as `pilot-composition-root.ts:96-100` already does.
   - The release-scope lock takes the same advisory key on a runtime connection (runtime has
     `pg_advisory_lock` **[probe]**), so it still serializes against swaps.
   - `#repair` is replaced by a read-only check (`unprovenLivePointer`,
     `composed-application-runtime.ts:1643`). The draft is refused
     `CUSTOMIZE_ACTIVATION_UNVERIFIED` if the pointer is unproven; the worker repairs scopes on
     every pass (`docs/operations/staff-signin.md:52`).
   - The report-index check moves to submission (step 2).
   - The patch is recorded through `staff_propose_customization`, which is unchanged and
     session-bound. The candidate release is staged with runtime's existing INSERTs.

   Methods exposed: `draftStaffPreview`, the AI `draft(...,'conversationalAi')`, and a new
   `requestStaffReview`. No approve, activate or rollback.
2. **Submit becomes a request.** `erp` checks the screen confirmation in process (unchanged),
   then calls a new SECURITY DEFINER function
   `platform.staff_request_customize_review(t,e,handle,patch,pointer,release,fence,epoch,confirmed_sha256)`.
   The function checks, in order:
   - the session principal (`staff_session_principal(...,true,false)`);
   - the `customize_author` grant at the locked policy epoch;
   - that `authored_by` equals the principal;
   - that the patch is the only one for its candidate, and the candidate is not already
     prepared;
   - that the base equals the live pointer and fence.

   It then inserts one row into `platform.staff_customize_review_requests` (unique per patch)
   and calls `pg_notify`.
3. **The worker prepares it.** A new step in `runStaffWorkerPass` (`staff-decisions.ts`) calls
   `publisher.prepareRequestedReview(requestId)`: today's `prepareStaffReview` body (lock,
   `#reproduce`, report index, storage on the materializer, `ensureReleaseAdmitted`, insert of
   the preparation). The session-bound `authorize` is replaced by the SQL re-check of the
   request row plus the author's current grant. The step ends by marking the request
   `PREPARED` or `REFUSED(reason)`, which the author's screen reads (RLS: own rows).
4. **Holder count.** A new function `platform.staff_role_holder_losses(t,e,handle,role,text[])`
   returns counts only to a session that holds `customize_author`. It replaces the admin read
   (`:2933`).
5. **Decisions and activation are unchanged.** The `customize` decision with a separate
   approver (`0092:26`), the verifier, and the worker swap.

**Grants for B:** the two new functions get EXECUTE TO `north_star_runtime` (REVOKE ALL FROM
PUBLIC). The new table gets no direct grant to runtime except RLS-scoped SELECT of the
caller's own requests. **Narrowing (owner Q2):** in pilot,
`REVOKE INSERT ON platform.release_activation_preparations FROM north_star_runtime`, because
only the worker inserts preparations now. No new login and no new process. The `erp` login set
in `staff-services.ts:14` is unchanged.

**Cost of B:** the `erp` process loads the authored and compiled release files to draft (about
100 MB, see ACCOUNTING-WIRING-1). Submission waits for one worker pass (30 s by default), or
less with LISTEN (owner Q3). Draft CPU runs in the web process (sandboxed logic blocks already
run in isolates).

**Why B:** it is the only option that gives no new process installer-level authority and puts
no request traffic next to the swap. The internet-facing process gains two session-bound
functions, the same shape as `staff_propose_customization`, which it already has.

### Generic admission (needed by every option)
Replace the kind lists at `:3004` and `:3050` and the no-storage rule at `:3118` and
`0195:66-75` with one allow-list, `STAFF_REVIEWABLE_KINDS`, used by both the service and SQL.
- A kind is admitted when the stored patch reproduces the candidate byte for byte (`#reproduce`
  plus the digest check).
- A `changeSet` is admitted only when every member kind is admitted. The refund and
  linked-document matchers stay on the shapes they guard today.
- Releases with no storage change keep the 23-hour window of `0195:75`.

The generic screen: pilot passes a `customize` adapter to `createSurfaceRuntimeServer`. Its
`draft` is `draftStaffPreview`, with the preview base taken from the issued view, plus a review
token (HMAC with `rateKey`, as `staff-field-preview.ts:792-815`) that binds the change bytes to
the previewed generation. `approve`, `activate` and `rollback` answer "Approve on Decisions";
the screen keeps no approval path of its own.

## 3. Threat model (option B)

| Threat | What stops it | Test that proves it (new unless named) |
|---|---|---|
| Drafting as another person | `staff_propose_customization` overwrites `authored_by` with the session principal (`0055:366-375`); runtime cannot INSERT patches directly **[probe]** | `staff-drafts-boundary.test.ts`: propose with handle A and `authored_by`=B stores A. Control `draft-author-from-session` |
| Submitting another person's draft | The request function requires `authored_by` = session principal; the worker re-checks | the same file: B requests A's patch → refused, no row. Control `review-request-author` |
| Crossing tenant or environment | Both functions compare `t,e` with the ambient settings and the session realm (`0055:367`); RLS on every row | handle from realm 1 with ambient realm 2 → refused |
| Crossing company | `customize_author` must be environment-wide (`0040:38`); a role is delegable only within one company (`customization-service.ts:477-484`, `0195:76-90`) | existing `staff-role-selection.test.ts`; new: a company-only author cannot request |
| Approving one's own draft | Decision terms raise `decision requires a separate approver` (`0092:26`); `erp` cannot INSERT approvals **[probe]** | existing `staff-owner-activation.test.ts`; new: an author's passkey decision on their own request is refused |
| Skipping preview | Save needs the review token bound to the bytes and generation; the request needs base = live fence; the reviewer's diff is computed by the worker from parent and candidate (`releaseDiffBinding`), never by the host | a token for bytes X with save of bytes Y → refused; stale fence → `CUSTOMIZE_DRAFT_STALE`. Control `preview-token-binds-bytes` |
| Compromised `erp` process | It holds runtime only: no patch INSERT, approval, pointer swap, storage generation or scope repair **[probe]**. It can draft and request only as a live session it observes, which it can already do for operations. Q2 removes its unbound preparation INSERT | unit `staff-services.test.ts`: `erp` gets no new URL; PG: runtime privileges asserted in pilot mode. Control `erp-login-set` |
| Replay | Proposal dedupes by (parent revision, payload digest) (`:2633-2645`); the request is unique per patch; the worker reuses only an exact unconsumed preparation (`:3125-3166`); decisions are consumed once (`staff_consume_decision`); the screen confirmation is consumed once (`staff-refund-draft.ts:40-56`) | the same request twice → one preparation. Control `review-request-once` |
| Release activated that should be refused | The worker reproduces the candidate from the stored patch; kinds outside the allow-list are refused in the service and in SQL terms; a no-storage preparation expires after 23 h | a non-listed kind → no decision choice; a tampered candidate → refused. Control `reviewable-kinds-sql` |
| AI employee drafting beyond its user | An AI employee context is not a staff session: proposal returns null and the INSERT is refused in pilot (§1.3-5). AI drafting runs as the person, under the person's `customize_author`, and submitting it needs the person's screen confirmation (`:3040`) | an AI-employee context draft → refused in pilot; an AI patch request without confirmation → refused |

## 4. Build plan (parallel; migration numbers provisional)

| Packet | Files | Migration and grants | Tests and controls | Stop condition | Retires |
|---|---|---|---|---|---|
| **P1 STAFF-DRAFTS-RUNTIME**: draft and preview in `erp` | `customization-service.ts` (drafting-only mode, lock on runtime, read-only pointer check); `staff-main.ts` and `pilot-composition-root.ts` (compose the field, refund and role screens); `staff-services.ts` (release-file settings only) | one: `staff_role_holder_losses`, EXECUTE to runtime | `test/postgres/staff-drafts-production.test.ts`: `createPilotApplication` on a runtime-only URL, the owner drafts a field, a refund and a role; unit `staff-services`. Controls `draft-author-from-session`, `erp-login-set`, `holder-losses-needs-author` | a draft step needs a privilege runtime lacks beyond §1.2: name it, do not widen | new debt `fixtureComposesDraftWriter` (added honestly in the first commit, since the fixture composes the writer today and records no debt), then removed |
| **P2 STAFF-REVIEW-REQUESTS**: submit through the worker | new migration (table, request function, worker claim and mark functions); `customization-service.ts` (`prepareRequestedReview`); `staff-publisher.ts`; `staff-decisions.ts` (pass step); `staff-refund-draft.ts` (submit becomes a request) | one; EXECUTE on the request function to runtime; Q2 narrowing | `test/postgres/staff-review-requests.test.ts`. Controls `review-request-author`, `review-request-once`, `review-request-grant-lost` | the decision terms cannot bind a worker-inserted preparation without weakening `0195` | the fixture's in-process `prepareStaffReview`; with P1, the last production gap for the three existing screens |
| **P3 STAFF-REVIEWABLE-KINDS**: generic admission | `customization-service.ts` `:3004/:3050/:3118`; shared `STAFF_REVIEWABLE_KINDS` | one: redefine the `0195` terms | one representative per §1.4 family, drafted, submitted, decided and activated. Controls `reviewable-kinds-sql`, `reproduce-mismatch-refused`, `no-storage-window` | a family whose candidate does not reproduce byte for byte stays off the list, named in the record | refusal of 60 kinds at submit |
| **P4 STAFF-CUSTOMIZE-SCREEN**: full Customize in pilot | `pilot-composition-root.ts` (adapter); `customize-screen.ts` (pilot mode: no approve, activate or rollback; review token) | none | Playwright from-blank journey drafting kinds from three families. Control `preview-token-binds-bytes` | the screen needs approve or activate to render | "owner builds any kind from a blank company" |
| **P5 STAFF-AI-DRAFTS**: AI on the same path | the assistant's `CustomizeDrafter` seam calls the P1 service with `'conversationalAi'`; scripted `DraftingModel` only | none | an AI-employee draft is refused; an AI patch is requested only with confirmation | anything that needs a model key in `erp` (Q4) | gap (e): AI and Customize share one path for every kind |

P1, P2 and P3 all edit `customization-service.ts`, but none touches the posting kernel, the
record files or `builder.ts`. They build in parallel and integrate in the order P1, P2, P3. P4
builds against the fixture writer and integrates after P1. P5 integrates after P1 and P3.

## 5. Questions only the owner can decide (recommendation first)

1. **Option B, A or C?** Recommend **B**: no new login, no new installer-level process, and no
   request traffic next to the swap.
2. **Should runtime lose INSERT on `release_activation_preparations` in pilot?** Recommend
   **yes**. It narrows authority: today a compromised `erp` can make any recorded patch visible
   to reviewers (§1.2).
3. **Submission latency:** a 30-second worker pass, or LISTEN/NOTIFY wake-up? Recommend
   **NOTIFY**. It changes no authority.
4. **A model credential in the internet-facing `erp` (production AI drafting)?** Recommend
   **not now**. Ship the P5 seam with a scripted model; decide the credential's home
   separately.
5. **Admit all kinds at once, or per family?** Recommend **per family in P3**, each with one
   end-to-end test. A family that does not reproduce stays out.
6. **May AI employees draft Customize changes?** Recommend **no**: only the person's own
   session drafts. This widens nothing.

## 6. Corrections after the independent review (as built in STAFF-DRAFTS-1, vertical A)

The review (verdict REVISE at `9afe94553`) kept option B and corrected it; where this section and
§2-§4 differ, this section is what was built. Record: `docs/execution/packets/STAFF-DRAFTS-1.md`.

- **R1, the inserter.** The worker's runtime login cannot be told apart from `erp`'s, so the
  narrowing is not "runtime only". In pilot, runtime loses INSERT on both
  `release_activation_preparations` and `transition_preparation_receipts` (0058's store-writer body,
  replaced in migration 0200). The only way a staff review becomes visible to reviewers is
  `platform.staff_insert_review_preparation`, SECURITY DEFINER, EXECUTE to the verifier login only;
  the worker builds the two rows and hands them over. This is security-critical: before it, the
  runtime login could insert a preparation with `staff_review_patch_id` NULL and any
  `reviewed_diff`, and Decisions showed that text first (approval re-renders the diff and refuses a
  mismatch, `release-approval-service.ts:259-290`, but only after the reviewer read the forgery).
  The worker's claim, mark, generation and admission functions are verifier-only too.
- **R2, re-admission.** `#admitChange` holds every draft-time refusal and runs on each draft. The
  worker re-admits the stored patch: allow-listed kind and channel, stored kind equals parsed kind,
  canonical bytes equal the digest, re-recording and re-pinning change nothing, change-set replay
  matchers, delegation for a role. Change sets carry server-assigned IDs, so their ID checks are the
  replay matchers. The channel and the screen confirmation stay an honest-`erp` check (residual).
- **R3, at preparation time, inside the inserting transaction:** claim current and younger than
  15 minutes, author account active (FOR SHARE), the requesting session family not revoked (idle
  expiry alone does not cancel, ruling 3), `customize_author` held now under the epoch lock, the
  patch the author's and alone on its candidate, no upgrade on it, live pointer equal to the
  request's base, rows naming exactly that base, candidate and staged generation, role delegation.
- **R4.** No runtime grant on the request table; the author reads through
  `staff_review_request_status`. Refusals are a closed code set (CHECK). NOTIFY on
  `northstar_staff_review_requests` with an empty payload; the worker keeps its poll and takes at
  most one early pass every 3 s.
- **R5.** Requests run last in a pass, each in its own try/catch; three attempts then
  `REFUSED(INTERNAL)`; caps 3 open per author, 10 per tenant; 2 per pass. The generation id is
  recorded before staging; the next pass expires an orphan (nothing retired one before). Both
  sides take the release-scope lock with a timeout (ERP 10 s, worker 30 s) and wait, never hang.
  The worker does compile and sandbox-run stored patches next to the installer login; that is
  acceptable because compiles run in a forked child with a closed environment and logic and
  workflows in QuickJS with an empty environment.
- **R6.** Activation re-checks approval, preparation, receipt, admission and storage joins but
  does not re-run semantic verification, so the worker admits a candidate itself and records it;
  a candidate the runtime login admitted first is refused `NOT_REPRODUCIBLE`, and the SQL inserter
  requires a worker admission.
- **Withdraw** (REQUESTED or prepared-but-undecided) is built; a withdrawn review leaves Decisions
  (the 0195 terms gained one predicate). Working set, rebase on stale, owner withdraw and the
  generic screen are vertical B, as is R8 (SQL allow-list walking change sets).

