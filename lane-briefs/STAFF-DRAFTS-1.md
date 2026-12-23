You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/STAFF-DRAFTS-1 from origin/packet/STAFF-DRAFTS-DESIGN-1 at 9afe94553 (main plus integration batches 243-245 and the design document). Never rebase, never force-push, never push main, no PR, no full CI dispatch, never enqueue.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: STAFF-DRAFTS-1. This is VERTICAL A (P1 and P2 together) of docs/execution/designs/STAFF-DRAFTS-DESIGN-1.md. It is a Critical packet: authority, grants, release preparation. The brief explicitly allows the narrow new functions and grants the design and review name, and nothing wider.
GOAL: in the PRODUCTION process split (staff-main.ts entry points, real pilot-mode database roles, no fixture writer), a signed-in person holding customize_author drafts a field, a customer refund and a staff role, sees the preview, submits, a DIFFERENT person approves on Decisions, and the worker makes it live.

ORCHESTRATOR RULINGS (final):
 1. Option B. Review changes R1 to R8 are REQUIRED and override the design where they differ. R7's working set, withdraw and rebase for the generic screen, and R8's wider kind families, belong to vertical B; here build only what the three existing screens need, but shape the tables and functions so B needs no second redesign (a request may later hold a change set; a status can be `withdrawn`). Withdrawing one's own pending request IS in this packet.
 2. R1 closes an existing hole: prove it first with a test that, as north_star_runtime in pilot mode, inserts a preparation with staff_review_patch_id NULL and a made-up diff, and show what a reviewer would see. Then close it, and keep the test.
 3. A pending request survives the author's session idling out, but not sign-out of all sessions, suspension, or losing customize_author.
 4. Caps: 3 open requests per author and 10 per company (tenant) by default, as named constants. One draft compile at a time in the web process. Measure the web process's memory with the release loaded before and after, and report it; if it grows by more than 500 MB, STOP on that point and report options.
 5. Wake the worker with NOTIFY on a fixed channel with an empty payload; keep the poll.
 6. No model key in the web process. An AI-employee context must be refused; keep one test of that.
 7. The owner cannot approve their own design (existing ruling). Say in plain words on the submit screen when no eligible reviewer exists yet, and what to do.
Items the review marks "not traced" must be traced and proven either way in your record: whether approval re-renders the diff, what retires an orphan storage generation, what is re-verified at activation.
Update the design document where the review corrected it. ORDER OF WORK: commit and push after each stage (migration and functions; drafting mode; worker step; screens; tests), because the session can end. If it does not all fit, finish a smaller honest slice (the role composer first, since it needs no storage) and list the rest; a half-open path must refuse, never half work.
Parallel lanes to stay clear of: OWNER-SEAT-3 (approver appointment, upgrade staging), ENGINE-GRANTS-EXPLICIT-1, OWNER-JOURNEYS-2 (from-blank journeys), ACCOUNTING-WIRING-2.

=== INDEPENDENT DESIGN REVIEW (verbatim, binding) ===
VERDICT: REVISE 9afe94553

Independent Critical design read of `docs/execution/designs/STAFF-DRAFTS-DESIGN-1.md` at
`origin/packet/STAFF-DRAFTS-DESIGN-1` (9afe94553). Read-only: `git show`/`grep` in `~/2rain-fix242`.
Nothing was run. The design's **[probe]** grant claims were checked against migration text only
(0003, 0004, 0040, 0047, 0055, 0058, 0092, 0163, 0195), not re-probed on a database.

**Option B is the right option.** The evidence section is accurate where I checked it (list at the
end). The verdict is REVISE because three things in B do not work or are not safe as written (R1-R3),
one already-ruled constraint is missing from the design (O1), and the plan as split would deliver a pipeline
that takes one change per approval round (R7). None of this changes the choice of B, NOTIFY,
per-family admission, no model key, or no AI-employee drafting.

## Required changes (paste into build briefs)

### R1. The Q2 narrowing is underspecified: the worker inserts preparations as the same role

`staff-publisher.ts:92,104` opens the worker's own pool as `north_star_runtime` and asserts it is
exactly that role. `prepareStaffReview` inserts the preparation through that pool
(`customization-service.ts:2995, 3204-3252`), and the insert also writes
`platform.transition_preparation_receipts` (`composed-application-runtime.ts:2569-2600`).
`REVOKE INSERT ON release_activation_preparations FROM north_star_runtime` therefore stops the
worker (and the other callers, `approveModuleRelease` and `prepareReleaseWithoutStorageTransition`,
`composed-application-runtime.ts:2649, 2719`) exactly as it stops `erp`. On that role the database
cannot tell the two processes apart. The worker also holds the installer-owned publishing login
and the verifier login, so the insert can move; the design must say where.

Required:
- Name a non-runtime inserter. Recommended: one SECURITY DEFINER function owned by the installer,
  `platform.staff_insert_review_preparation(...)`, with EXECUTE to `north_star_activation_verifier`
  only (the worker holds that login; `erp` never does, `staff-services.ts:14`). It inserts the
  receipt and the preparation, and itself re-reads the request row (R3). The same grant rule applies
  to the worker's claim and mark functions: **never EXECUTE to `north_star_runtime`**, or `erp` can
  mark its own requests PREPARED/REFUSED or claim them away from the worker.
- In pilot, revoke INSERT from `north_star_runtime` on **both** `release_activation_preparations`
  and `transition_preparation_receipts`. Put it in the latest definition of
  `north_star_internal.staff_configure_store_writers` (0058 replaced the 0055 body; sweep for a
  later one before writing).
- Say in the design why this is security-critical, not tidy-up: today in pilot the runtime role can
  insert a preparation with `staff_review_patch_id` NULL and any `reviewed_diff` text. The CHECK
  (`0055:9-11`) only ties the text to a digest the same caller supplies, and a NULL
  `staff_review_patch_id` skips every single-patch, storage and author term
  (`0195:57`, "historical"). `staff_review_choices` then shows that text to the approver as the
  label and as the `diff` term. A compromised `erp` can put a release in front of a reviewer under a
  description it wrote. (ADR-0081 line 198 says approval creation re-renders the diff; I did not
  find that re-render in `staff-decisions.ts:111-215` and did not trace further. Either way the
  reviewer reads the forged text first.)
- Controls: `runtime-cannot-insert-preparation` (pilot mode, runtime role, forged row with NULL
  patch id: permission denied); `runtime-cannot-mark-request`; and for each other caller of the two
  insert helpers, either a test that it still prepares in pilot through the new inserter or a line
  stating it never runs in pilot, with the test that proves it.
- P2 stop condition to add: "the preparation cannot be inserted without a grant to
  `north_star_runtime`: stop, do not grant."

### R2. The worker must re-admit the stored patch; today those checks exist only in `#draft`

Under B `#draft` runs in the internet-facing process, and `staff_propose_customization`
(`0055:363-377`) stores whatever JSON the runtime login sends: `patch_kind`, `channel`, `payload`,
`resulting_release_id`, `parent_revision_id` are all caller-supplied; only scope, author and time are
the database's. The table checks that the kind is a known kind and that `payload_digest` is the
SHA-256 of `payload` (`0029` `customization_patches_shape`); it does not tie the kind to the payload
or check anything about what the payload says. The body the design moves to the worker (`prepareStaffReview`, `:3063-3254`)
reproduces the compile but repeats **none** of the draft-time refusals at `:2416-2529` and
`:2559-2589`:

- `declareOpenItemPosting` with a host-chosen `shape` (`:2417-2426`);
- server-assigned IDs: billing bindings, line stock, line fill, document generation (`:2428-2458`);
- `addPopupActionRevision` bound to an operation the author's role cannot bind (`:2459-2472`);
- `saveWorkflow` verification (`:2474-2494`);
- `saveLogicBlock` compiled and run against its examples twice (`:2497-2507`);
- `narrowPermission`/`unNarrowPermission` author and active-role checks (`:2508-2529`);
- `pinCompiledPostings` returning a pinned patch equal to the stored bytes (`:2559-2566`);
- report index availability (`:2567-2589`, already planned to move).

Today only three kinds get past submit, so this did not matter. P3 admits the other sixty.

Required: extract one function, `admitStoredPatch(authorPrincipal, storedPatch, parent, candidate)`,
called by `#draft` **and** by `prepareRequestedReview`, that runs every refusal above on the parsed
stored payload as the author (grants read for the author principal, at the current policy epoch).
The worker also checks `patch_kind` equals the parsed payload's kind and that the stored bytes are
the canonical form of the parsed patch. A kind enters `STAFF_REVIEWABLE_KINDS` only when its
draft-time refusals are in that shared function. One control per refusal class that a stored patch
which skipped it is REFUSED by the worker (`worker-readmits-*`). P3 stop condition to add: "a kind
has a draft-time check that cannot run in the worker: the kind stays off the list."

Related: `channel` is caller-supplied and the screen confirmation (`staff-refund-draft.ts:40-56`,
`:3040`) lives in `erp` memory. The design's threat row "an AI patch request without confirmation →
refused" holds only against an honest `erp`. State that as an accepted residual (a compromised `erp`
can already act as any session it observes); do not claim `confirmed_sha256` enforces it.

### R3. What the worker re-checks at preparation time (the honest form of moving `authorize`)

Today `authorize` runs with the live session four times, the last inside the transaction that
inserts the preparation (`:3062, 3159, 3191, 3205/3239`). Moving it to a request row is an honest
equivalent only if all of the following run **inside the transaction that inserts the preparation**,
under `lock_current_policy_epoch`, inside the R1 function (not asserted by the worker's runtime
login, which can set `north_star.principal_id` to anything):

1. the request row is in state REQUESTED, claimed by this pass, and younger than a fixed bound
   (recommend 15 minutes; older becomes `EXPIRED`);
2. the request's `principal_id` was written by the request function from
   `staff_session_principal`, never passed in;
3. the author's staff account is `active` (FOR SHARE, as `0047:56-58`);
4. the session family that made the request has not been revoked since (sign-out, suspension and
   owner recovery must cancel a pending request). Session idle expiry alone need not cancel it;
   say so explicitly;
5. the author holds environment-wide `customize_author` **now** (current epoch, not the request's).
   This needs a principal-parameter form of the `0040` check callable only from the definer
   function;
6. `customization_patches.authored_by` = request principal; the patch is the only one for its
   candidate release; no `customization_upgrades` row names the candidate (`:3005-3010`);
7. base pointer, release and fence equal the live pointer under the release-scope lock; parent
   revision equals live revision; candidate is not the live release (`:3064-3070`);
8. for `saveStaffRole`, the author-still-holds-every-permission rule (`undelegablePermission`) for
   the author principal; and the R2 re-admission;
9. no other pending preparation or in-flight storage generation on this fence (`:3125-3166`).

Controls already named (`review-request-grant-lost`) plus: `review-request-account-suspended`,
`review-request-session-revoked`, `review-request-expired`, `review-request-epoch-moved` (grant
removed and re-added between request and preparation still passes; grant removed does not).

### R4. Request status, refusal text and NOTIFY

- "RLS: own rows" is not a session binding. The runtime RLS policies I read key on
  `current_setting('north_star.principal_id')` (`0004:961-972`), which the runtime login sets
  itself. Give runtime **no** SELECT on `staff_customize_review_requests`. The author's screen reads
  through `platform.staff_review_request_status(t,e,handle,patch)`, SECURITY DEFINER, principal from
  `staff_session_principal`, returning only that principal's rows.
- `REFUSED(reason)` is a closed code set chosen by the worker (for example `STALE`, `GRANT_LOST`,
  `NOT_REPRODUCIBLE`, `KIND_NOT_ADMITTED`, `STORAGE_REFUSED`, `REPORT_INDEX_UNAVAILABLE`,
  `ANOTHER_REVIEW_PENDING`, `EXPIRED`, `INTERNAL`), enforced by a CHECK. No exception text, SQL
  text or other people's identifiers in the row. Each code has author-facing words in the screen.
- NOTIFY: fixed channel, **empty payload**. Any database login in the same database can LISTEN and
  NOTIFY (identity, scanner, contact reader included), so the payload carries nothing and a
  notification is only a hint to run a pass early. Keep the 30 s poll; rate-limit wake-ups (at most
  one early pass per few seconds) so a flood of NOTIFY from `erp` cannot spin the worker.

### R5. One request must not starve or crash the worker

`runStaffWorkerPass` (`staff-decisions.ts:647-660`) has no per-step catch: a throw in a new step
ends the pass. Required:
- Order in a pass: decisions, reconcile, activations, **then** requests. Each request in its own
  try/catch; a failure marks that request and never throws out of the pass.
- An `attempts` counter on the request; after 3 failed attempts it is `REFUSED(INTERNAL)`.
- Caps in the SQL request function: one open request per author and a small number per environment;
  at most N requests prepared per pass.
- Orphan storage: `:3170-3183` refuses every later submission while a `PREPARED` generation with no
  preparation exists for the live release. The query does not test `expires_at`, so a worker crash
  between `#prepareStorage` and the insert blocks every later submission (not drafting) until
  something retires that generation; I did not find what does. The request step must detect and retire its own
  orphan on the next pass (the request row records the generation id before staging). Control:
  kill between storage and insert, next pass recovers, a second request then prepares.
- The release-scope lock: `erp` now takes it on a runtime connection (`pg_advisory_lock` blocks
  forever, `composed-application-runtime.ts:1621`). A hung web request would stall every activation.
  `erp` holds it only around recording, with a statement timeout and unlock on abort; the worker
  acquires with a timeout and reports WAITING rather than hanging. Test: a held lock does not hang
  the pass.
- Correct "Why B": the worker **does** compile and sandbox-run unapproved input next to the
  installer login (reproduce, logic-block examples, workflow verification). That is acceptable
  because the compile runs in a forked child with a closed environment (`sandbox.ts:160`, only the
  wall-clock variable), logic blocks and workflows run in QuickJS inside a worker thread with
  `env: {}` and a 32 MB limit (`logic-block.ts:58-63`, `workflow-isolate.ts:54-58`), and the input
  is a session-bound stored patch, not raw request bytes. Say that instead of "no request
  traffic next to the swap".

### R6. The worker must not trust release rows the runtime login wrote

Runtime can INSERT `tenant_releases`, `app_package_revisions`, artifact links and verification
evidence (`0003:539-546`), and `ensurePersistedRelease` reuses any existing row for the same root
(`composed-application-runtime.ts:1865-1900`). Reproduction protects the candidate's content
(`#assertReproduced`, `:4410-4422`). But `ensureReleaseAdmitted` returns at once when the tenant
release row already exists (`composed-application-runtime.ts:2083`), and under B that row and its
`verification_evidence_id` were written by `erp` during the draft. I did not trace what the kernel
re-verifies at activation. Required in P2: the
worker computes the evidence and admission itself and refuses a candidate whose stored evidence or
revision bytes differ from what it reproduced. Controls: `forged-candidate-refused` (candidate row
whose root does not reproduce), `forged-evidence-refused` (evidence row pre-inserted by runtime).

### R7. The goal needs more than one change per approval round

As designed, every draft's parent must be the live revision (`:3066-3070`), a draft goes stale when
anything is activated, and only one storage review may be pending per fence
(`:3125-3166`, `0195:57-75`). There is no withdraw or discard path anywhere in the service. An
owner building purchase and sale cycles from a blank company makes dozens of changes; this is one
change, one second-person approval, one worker pass, repeat, with any pending request blocking the
next for up to 23 hours.

Required in the design (P3/P4 scope):
- **A general `changeSet` is admitted** when every member kind is admitted. The design's sentence
  "the refund and linked-document matchers stay on the shapes they guard today" must not mean
  `:3112-3113` still refuses other change sets. State which.
- The Customize screen keeps a working set: several changes previewed together and submitted as one
  `changeSet`, one review. This is the answer to "several drafts in a row building on each other".
- **Withdraw**: the author (and an owner) can withdraw a REQUESTED or PREPARED-but-undecided
  request through a session-bound function; the worker releases the staged storage generation.
  Without it a mistaken submission blocks everyone until it expires.
- **Rebase on stale**: a stale draft is re-previewed against the new live release from its stored
  change bytes with one click; the author confirms the new diff.
- **Preview on the generic screen must not persist.** The three existing staff screens preview
  without writing and call `draftStaffPreview` only on Save (`staff-field-preview.ts:773-823`). The
  design makes the generic screen's `draft` be `draftStaffPreview`, and `#draft` records a patch
  and stages a whole release every time (`:2600-2768`); both tables are append-only. For P4, split
  `#draft` into compile-and-render (no writes) and record (on Save), or cap recorded drafts per
  author per hour in `staff_propose_customization`. Name the choice.
- **Memory and CPU in `erp`**: about 100 MB for the release files plus a forked compile per
  preview. Limit to one compile in flight per process with a short queue and a refusal when full;
  record measured RSS of `erp` before and after in the P1 record. P1 stop condition to add: "`erp`
  resident memory grows by more than the agreed budget (state it) with drafting composed."

### R8. One allow-list is necessary but SQL must be the authority, and it must see inside change sets

- The list lives in a migration-installed table (or a SQL function) that the decision terms read.
  The service's `STAFF_REVIEWABLE_KINDS` is asserted equal to it by a test and at worker start; a
  mismatch refuses to start. A kind in TypeScript but not in SQL must be unreviewable.
- `0195` keys every kind-specific term on `x.terms->0->'change'->>'kind'`. A `saveStaffRole` inside
  a `changeSet` has kind `changeSet` at that path, so the author-still-holds rule (`0195:76-90`) and
  the holder-loss sentence (`0195:25-37`) are skipped. Required: the SQL terms walk
  `change->'patches'` (nested change sets refused), apply every kind-specific rule to every member,
  and refuse a member kind not on the list. Control `changeset-member-rules-sql`: a role change
  wrapped in a change set by an author who lost one of its permissions yields no decision choice.
- The no-storage window is generalised only for listed kinds whose release truly changes no storage;
  a storage-changing kind arriving with no generation is still refused in SQL.

Families and what the reviewer's terms must state before the family is admitted:

| Family | Extra terms on Decisions before admission |
|---|---|
| Presentation (layouts, views, reports, metric cards, map) | none beyond the diff. Admit first |
| Fields, record types, choices, links, line tables, validations | diff; whether live rows exist for a changed stored computation (already checked at `:3184`) |
| Permissions: `narrowPermission`, `unNarrowPermission`, `saveStaffRole`, `requireApproval`, `guardMove` | who gains and who loses, counted now and part of the digest (as `roleHolders`); author may only widen what the author holds; never admitted inside a change set until the SQL walk exists |
| Posting and money: `declareOpenItem*`, `declareDocumentTax`, `declareDocumentMatch`, `declareJournalCostObject`, `declareCustomerLink`, rate plans | the pinned posting target and accounts as compiled (not as authored), the documents affected, whether posted rows already exist for them |
| Stock: `declareLineStock`, `declareLineFill`, `declareItemFlow`, `declareStructure` | which documents move stock, in which direction and at which step; count of open documents that change behaviour |
| Signatures and documents: `amendSignatureConsent`, `retireSignatureSlot`, template revisions, `declareDocumentGeneration` | full old and new consent text; count of live signing invitations (`liveSignInvitationCount` exists) |
| Workflows and logic: `saveWorkflow`, `saveLogicBlock`, `addLinkedStep`, `extendLifecycle`, `addPopupActionRevision` | unattended operations (already in terms), full logic source and its examples, the operation a popup binds and that the author may bind it; worker re-runs the sandbox check (R2) |
| Bookings and time | which states hold or release a booking; count of live bookings affected |

Each row is a P3 slice with its own end-to-end test; a family is not admitted until its terms are
in SQL and inside the decision digest.

## Per-packet additions

**Split and order.** P1 alone gives a person nothing (they can draft and cannot submit), which
AGENTS §3 does not allow as a unit. P1, P2 and P3 all rewrite the same 300 lines of
`customization-service.ts` (`:2962-3255`), and with R1 and R8 both P2 and P3 change the decision
terms in SQL (`staff_release_terms` is `CREATE OR REPLACE`: the later migration silently wins).
Build as:
- **Vertical A = P1 + P2**, one lane, one migration: the three existing screens work in production
  on the split, end to end. P1's drafting-only mode and P2's worker step may be two commits, one
  merge.
- **Vertical B = P3 + P4**, starts when A's SQL is on main: generic admission by family plus the
  pilot Customize screen with working set, withdraw and refusal reasons. P4's UI can be built in
  parallel against the fixture, but it integrates after A because it calls `requestStaffReview`,
  not `prepareStaffReview`.
- **P5 deferred.** With no model key in `erp` and no AI-employee drafting, a scripted-model seam
  retires nothing a user can see. Keep one test in vertical A that an AI-employee context cannot
  draft in pilot.

**P1.** Drafting-only constructor must not take `adminPool`, `materializerPool` or `modulePool` at
all (type-level, so a later call cannot reach them); test that `erp` opens no pool other than
runtime. `staff_role_holder_losses` is handle-bound and returns counts only; note it reveals holder
counts across companies to an environment-wide author, which matches today's admin read. Add the
preview-persistence choice and the memory budget from R7. Stop condition as written, plus the
memory one.

**P2.** R1, R3, R4, R5, R6 in full. The design's own stop condition ("terms cannot bind a
worker-inserted preparation without weakening 0195") stays; add the R1 one. Separate-approver still
holds because it keys on `tenant_releases.created_by` and the patch author (`0092:22-27`), not on
who inserted the preparation: add a test that a worker-inserted preparation is refused to its
author and offered to another approver. Two authors racing on the same candidate bytes: the second
author's draft reuses the first author's patch (`:2635-2656`, lookup is not by author) and then
cannot request it. Return a clear "someone else already drafted this change" outcome and test it.

**P3.** R2 and R8. Per-family slices in the table's order. Representative test per family is not
enough for the permission, posting, stock and signature families: each kind in those families gets
its own end-to-end test.

**P4.** Working set, withdraw, rebase-on-stale, refusal reasons shown to the author, the pending
state while waiting for the worker ("Waiting to be prepared", then "Waiting for approval by someone
else"), and what the author sees when another review is already pending. Stop condition as written.

**P5.** Deferred (above).

## Minor points

- §1.2 says the preparation policy "does not bind to the session". The same holds for every
  runtime policy I read in 0004: they key on a setting the login sets itself.
- §3 "Crossing company": `customize_author` is environment-wide by construction (`0040:38`), so a
  Customize change always affects every company. Say that on the reviewer's screen.
- §3 "Replay": add that a second patch pointed at an already-prepared candidate makes the terms
  return nothing (`0195:59`). It fails closed, but the only check that stops it (`:2689-2695`) now runs in
  `erp`, so a compromised or buggy `erp` can cancel anyone's pending review. Refuse it in
  `staff_propose_customization`.
- A compromised `erp` can set `tenant_releases.created_by` to the intended approver and so block
  that approver (`0092:25`). Fails closed; note it.
- The design cites `0055:252-257` for the pilot revokes; the live body is in 0058.
- Facts I confirmed in code: `staff-main` never passes `draftStaffPreview`
  (`pilot-composition-root.ts:163-200` composes only when given); the publisher exposes only
  `activateApprovedAttempt` and `reconcileServing`; `erp` receives runtime and approval-issuer URLs
  only; the draft path's admin uses are the lock, scope repair and nothing else; its one
  materializer use is the report index read (`to_regclass`); compiles run in a forked child with a closed environment (`sandbox.ts:160`) and logic blocks and
  workflows in QuickJS worker threads with an empty environment; author identity is overwritten in SQL; the
  separate-approver rule is in SQL. I found no missed admin or materializer step in **draft**. All
  remaining privileged steps (storage planning, stored-computation check on the admin pool
  `:3184`, exact-swap trigger check `:3190`, admission `:3193/:3226`, generation reads) are on the
  submit side and move to the worker as the design says.

## Only the owner can decide

- **O1 is already ruled, and the design must say so.** SQL refuses a decision by the release maker
  or the patch author (`0092:22-27`), and the owner ruled on 2026-12-18 that the owner "still cannot
  ... approve their own design; owner names a reviewer by passkey, never themself". So under every
  option a company of one can draft and nobody can approve until the owner names a reviewer. This
  is not a new question, but the design's goal sentence hides it. Required: state it in §2; P4
  shows a sole author "Name a reviewer before this can be approved" when no eligible separate
  approver exists, linking to the OWNER-SEAT flow; the from-blank journey test includes naming the
  reviewer. Only if the owner wants a one-person company to work with no second person at all is
  there a decision to make (an ADR-0006 change); I do not recommend reopening it.
- **O2.** Whether a pending request survives the author's session idling out (recommended yes) but
  not sign-out or suspension (R3 item 4).
- **O3.** The memory budget for `erp` with drafting composed (R7), and the cap on open requests
  per author and per company (R5).
