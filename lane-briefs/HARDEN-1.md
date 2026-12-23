You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/HARDEN-1 from origin/main at c47003ed9. Never rebase, never force-push, never push main, no PR, no full CI dispatch, never enqueue.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: HARDEN-1. TOPIC: fix-forward of the post-merge Critical read below, plus the code scanner's open findings. The repository is now public. Critical: process isolation and activation records.
DO:
 1. M1. `staff services` must not start the worker (which holds the schema-owner publishing login) together with the internet-facing erp or identity services under one operating-system account by default. The supervisor refuses that combination at start with a plain message, unless one explicit, named setting accepts it. Update the deployment doc with the recommended shape (worker as its own service under its own account) and say that the environment filter is not isolation. Check every script, image, compose file, systemd unit and test that uses the default, and change each on purpose. Do not touch any running deployment or demo.
 2. L1: store a fixed plain sentence for an unexpected failure; the raw text stays only in the worker's log, without secrets or customer data. L3: an empty error message must not make the pass fail for ever. L2: tests and expected-red controls for migration 0190's trigger, policy and grants.
 3. Trace the open question: can an upgrade's own author differ from the release maker, so that a person approves an upgrade they drafted? Prove it either way with a test. If it is possible, refuse it; if that needs a migration take the next free number.
 4. Code scanner (GitHub code scanning, JavaScript): judge each production finding on its merits and write one line per finding in the record. Regular expressions that can run slow on long input, reachable from a person's input: packages/customization/src/presentation-revision.ts:170, packages/canonical-model/src/posted-charge-values.ts:85, packages/canonical-model/src/line-totals.ts:1032, packages/canonical-model/src/logical-field.ts:115, apps/web/src/guide-tour.ts:129: replace with a linear form that gives the same result, with a test that compares old and new on many inputs and one that bounds the time on a long one. "Clear text storage" in staff-identity-http.ts:307, staff-erp-transport.ts:136 and :172, contact-http.ts:423: these look like session cookies; confirm the flags (Secure, HttpOnly, SameSite, host prefix) and what is stored on the server, and change code only if something is really wrong. .github/workflows/evidence.yml cache findings: confirm that the workflow cannot be started by a fork and that a cache written while running another commit cannot be read by main or the merge queue; if it can, make the evidence workflow read caches but never save them. Findings in test files: fix the simple ones, list the rest.
 5. minimatch 11.0.7 and 3.1.5 in pnpm-lock.yaml have two open advisories (1 moderate, 1 low). Raise the override to the first fixed version if it exists and stays compatible; otherwise say which dependency holds it back. Change nothing else in the lockfile.
No behaviour change beyond these points. Byte-for-byte release digests must not change; run the digest tests.
CONTROLS: the supervisor accepting the unsafe combination silently; raw exception text reaching a person; an author approving their own upgrade (if reachable); a 0190 row readable or writable across tenants.
Other lanes edit staff-decisions.ts and staff-main.ts (OWNER-SEAT-3, STAFF-DRAFTS-1): keep those edits minimal.

===== POST-MERGE REVIEW =====
VERDICT: FIX-FORWARD c47003ed94465afcd2de20e7a2269d2fffeb57b3

Post-merge Critical read of arpabove/arp main at c47003ed9 (merge of pull request 1).
Baseline for part B: first parent 0c290775e ("Merge pull request #345 from rainerp-com/..."); 153 commits came in.
The clone has no refs for the old remote, so I could not confirm that old main never advanced past PR 345.
Read-only: `git fetch`, then `git show/diff/log/grep` pinned to the SHA. Nothing was run, edited or pushed.

Nothing found needs a revert. Migration 0190's grants are narrow and correct, and no CI gate was removed,
skipped or made optional. FIX-FORWARD is for one Medium (the deployment default puts the schema-owner login
beside the internet-facing process) and a handful of Lows with small fixes. The repository settings of the
new public repo could not be read from git and are the biggest open item (see "Not checked").

## Answers to the questions asked

A. Migration 0190 (`db/migrations/0190_staff_activation_give_ups.sql`)
- Grants: `north_star_activation_verifier` gets SELECT, INSERT on `platform.staff_activation_give_ups`;
  `north_star_runtime` gets SELECT. `REVOKE ALL ... FROM PUBLIC`. No new role, no role membership, no
  SECURITY DEFINER, no default privileges. The one function (`north_star_internal.staff_activation_give_up_guard`)
  is a SECURITY INVOKER trigger function, `search_path = pg_catalog, pg_temp`, every name schema-qualified,
  EXECUTE revoked from PUBLIC.
- Tenant predicate: ENABLE + FORCE row level security; one policy for all commands and all roles on
  `tenant_id` AND `environment_id` from the session settings; an unset setting gives NULL, so no rows.
  With no WITH CHECK the same predicate applies to inserts.
- Staff worker (verifier login): can add one row per attempt, only for an attempt whose approval has a staff
  passkey proof and that has no SWAPPED_VERIFIED receipt, in its own tenant and environment. It cannot
  update, delete or truncate (statement trigger raises). A row makes nothing live and grants nothing; its
  only effects are that the worker stops retrying that attempt and the owner sees the reason.
- Runtime role / signed-in person: read only, own tenant and environment. Cannot write a give-up, so a
  signed-in person cannot suppress someone's go-live. Read path: `packages/postgres-provider/src/staff-field-preview.ts:138-156`
  (limit 4, only approvals at the live fence, only for a staff request holding a Customize permission role, `:255-263`), rendered escaped at `apps/web/src/component-registry.ts:2431`.
- Another tenant: no path. RLS on both roles; the code also filters by tenant and environment.
- Separate approver: still required, in three places. Worker discovery requires a staff proof and
  `approving_human_id <> initiating_human_id` (`apps/api/src/staff-decisions.ts:342-343`); the publisher
  refuses when the approver is the maker or the change's `authored_by`, and treats NULL as refused
  (`packages/postgres-provider/src/customization-service.ts:3253-3279`); and the database function that
  turns a passkey decision into an approval still raises `decision requires a separate approver` when the
  person is the release's maker or the author of any of its changes, upgrades included
  (`db/migrations/0092_staff_decision_kinds.sql:25`, terms from `0163_staff_review_patch_scope.sql:9-34`;
  pre-existing, untouched). The worker never approves anything.
- New in this packet: staff-approved upgrades now go live with no operator command. For an upgrade the
  publisher compares approver with maker only (no change row is joined); the database rule above also
  covers the authors of the upgrade's listed changes. The upgrade row's own `authored_by` (0032:13) is
  compared nowhere; I did not trace whether it can differ from the candidate release's maker (see Not checked).
- Later migrations: only 0191 follows. It does not mention the table, the verifier role or its policies,
  and has no schema-wide grant. No migration grants `ALL TABLES IN SCHEMA` or default privileges to either
  role. `staff_configure_store_writers` (0058) does not touch the new table.

B. Workflows
- `.github` diff is `ci.yml` only (+79 lines). `.github/scripts/*`, `evidence.yml`, `main-evidence.yml`,
  `analysis-fixture.yml` are byte-identical to the baseline.
- Compile-perf step (`ci.yml:371-372`): a plain step with no `if`, before the walkthroughs, in job
  `unit-walkthroughs` (`if: promote == 'false'`, both tiers). `check-ci-results.mjs` requires that job to
  be `success` on quick and full, so it cannot be skipped and go green. The file is excluded from the
  other two unit lists and the hygiene test requires all three producers to cover every unit file exactly
  once. The test has no skip or "indeterminate passes" branch; the 90 s limit is the product worker's own
  and is unchanged (`packages/customization/src/sandbox.ts:25`, same value on both sides).
- CI gate: `needs: [select, promote, reachability]`, `if: always()`, unchanged. `reachability` needs the same 30
  jobs as before; `check-ci-results.mjs` still throws on any unclassified or wrong result.
- Shards: 17 added (116-132). Checked mechanically: 129 matrix entries, each has exactly one run step and
  one package script; every `// postgres-suite: postgres-N` tag in the tree has a matrix entry; an empty
  suite throws `POSTGRES_SUITE_EMPTY`. 55, 67 and 82 are absent from matrix, scripts and tags alike. No
  timeout changed. No `continue-on-error` anywhere.
- Faster publish-chain setup (cced7203f, 750327c99): test helpers only. No assertion, limit or shard budget
  removed; the unit file still replays every step the old way and a new test requires the applier path to
  give the same kept, refused and published changes. Estimates in file headers dropped 20 s each.
- NODE_OPTIONS (`ci.yml:258-263`): only raises the heap for `tsc`. Not a gate change. No tsconfig, ESLint,
  Prettier-ignore, `.npmrc`, workspace, Node version, lockfile or Playwright config changed, and
  `.gitleaksignore` is unchanged (the diff of those paths between the two commits is empty).
- Repository address: `scripts/check-record-ci-tier.mjs:37-40` and `scripts/remerge-packet.sh:20,261`
  accept arpabove/arp plus the two former addresses; the test refuses look-alikes. No workflow `if:`
  compares against a repository name, so nothing silently skips at the new address.
- Public exposure, all four workflows and the composite action: no `pull_request_target`, no
  `workflow_run`, no self-hosted runner, no `secrets.*` reference anywhere, top-level `contents: read`.
  Write tokens exist in two jobs only (`promote` and `fail-fast`, `actions: write`); neither checks out or
  runs repository code, and a fork pull request's token is read-only regardless. No `${{ }}` expression
  appears inside any `run:` body (parsed, not grepped): branch names, titles, bodies and inputs reach
  scripts through `env:` only. Every third-party action is pinned to a 40-character SHA; the gitleaks
  image is pinned by digest; the Docker apt key is fingerprint-checked. `main-push-reuse.mjs` only accepts
  `workflow_dispatch` or `merge_group` runs at the exact SHA, which a fork cannot start.

## Findings

### Medium

M1. The default deployment puts the schema-owner login on the same host and account as the internet-facing process.
- Where: `apps/api/src/staff-services.ts:33` (default `identity,erp,worker`), `:52-63` (`serviceEnvironment`),
  `docs/operations/staff-signin.md:52`, `docs/execution/packets/OWNER-ACTIVATION-2.md` Decision 1.
- What: the worker holds `STAFF_PUBLISHING_DATABASE_URL` (installer-owned, owns the schema, all tenants).
  The supervisor's protection is a filter on environment variable names (`*DATABASE_URL`, `PG*`). All
  children run as the same operating-system user as the supervisor, whose own environment holds every
  credential. The record says "the identity and ERP processes never receive these logins"; that is true of
  their environment and false of what they can reach.
- Scenario: a file-read or code-execution bug in the ERP web process reads `/proc/<parent pid>/environ`
  (or the worker's) and gets the publishing login. From there: every tenant's data, and the ability to
  rewrite approvals, pointers and grants. The same doc says "keep it on the installer's host and account",
  but the default command starts all three together.
- Smallest fix: make the supervisor refuse to start `worker` together with `erp` or `identity` unless an
  explicit setting says so (and change the default to `identity,erp`), with a unit test; state in
  `staff-signin.md` that the name filter is not isolation and the worker needs its own account or host.
  Pre-tenant this is a hardening-week item, but the default should not ship to a first customer.

### Low

L1. Raw internal error text is stored for good and shown on the Customize screen.
- Where: `apps/api/src/staff-decisions.ts:519` (`FAILED` reason is the raw exception message), `:441-443`
  (stored, append-only), `packages/postgres-provider/src/staff-field-preview.ts:144`, `apps/web/src/component-registry.ts:2431`.
- Scenario: an unexpected error five times in a row (a PostgreSQL error outside the retryable classes, a
  missing release file with its server path, a parse error) is written to an immutable row and shown to
  people holding a Customize permission role in that tenant: constraint, table and path names. Output is escaped,
  so this is disclosure of internals to the tenant's own staff, not injection. The table cannot be cleaned.
- Smallest fix: for `FAILED`, store a fixed sentence plus the attempt id; keep the detail in the
  `STAFF_ACTIVATION_FAILED` log line that is already written. Keep the coded text for `REFUSED`.

L2. No test or control exercises 0190's database rules.
- Where: `test/postgres/staff-owner-activation-recovery.test.ts:294` is the only read of the table;
  nothing in `test/` mentions `giveUpImmutable` or `giveUpNotStaffAttempt`;
  `test/evidence/OWNER-ACTIVATION-2.expected-red.json` has no control on the trigger, the policy or the grants.
- Scenario: the append-only trigger, the "staff attempt that never verified" guard, the cross-tenant
  policy and "runtime cannot insert" are held only by the schema snapshot and the grant allowlist, which
  record text, not behaviour. A later change that weakens the guard body regenerates the snapshot and passes.
- Smallest fix: one PostgreSQL test in the existing recovery file: the runtime login's insert is denied;
  the verifier's update and delete raise; an insert for a non-staff or verified attempt raises; a second
  tenant's context reads zero rows. One expected-red control on the guard.

L3. A give-up write that fails stops the whole pass, every pass.
- Where: `apps/api/src/staff-decisions.ts:374-385` and `:433-452`; table CHECK `btrim(reason) <> ''` (0190 line 12).
- Scenario: an exception with an empty message counted five times makes the insert violate the CHECK;
  `recordGiveUp` throws, `runApprovedActivations` throws, and because the failure count is kept the same
  attempt throws again on every pass. Later approved changes in that tenant are never reached until the
  worker restarts. Unlikely (needs an empty error message) but permanent while it lasts.
- Smallest fix: `coalesce(nullif(btrim(left($5, 2000)), ''), 'no reason given')` in the insert, or catch
  the insert error, log it and continue with the next attempt.

L4. The guard and discovery look up receipts by attempt id alone.
- Where: 0190 lines 38-41; `apps/api/src/staff-decisions.ts:325, 347, 358, 464`.
- The lookups carry no tenant or environment predicate and depend on row level security plus the id being
  a random UUID. Correct today (the read policies at `0004:982-991` and `0005:902-911` carry the same tenant and
  environment predicate and are extended to the verifier in pilot mode, and the guard runs as the caller), and it fails closed outside pilot mode because the verifier then has no SELECT on
  `release_approvals`. Add the two predicates in the next migration that touches the function, so the
  "never verified" half does not rest on a policy defined elsewhere.

L5. A pull request's green "CI gate" says nothing when the pull request changes the workflow or its scripts.
- Where: `ci.yml:6-7` (`pull_request`), `.github/scripts/ci-selection.mjs:250` (fork forces full), `ci-gate.mjs`.
- Not new, but the audience is: with a public repository anyone can open a pull request whose copy of
  `ci.yml`, `ci-selection.mjs` or `ci-gate.mjs` goes green without running anything. The fork rule at line
  250 is itself code from the pull request. Protection is review plus settings (see "Not checked").
- Smallest fix: a CODEOWNERS entry for `.github/**` and `scripts/**` with a ruleset requiring owner review,
  and a line in the review doctrine: a pull request touching those paths is read before its checks count.

L6. Every fork pull request starts the full tier (about 160 jobs).
- Where: `.github/scripts/ci-selection.mjs:246-250`, `ci.yml:626-832`.
- Scenario: outside accounts open or update pull requests and fill the runner queue ahead of the owner's
  own runs. Free on public standard runners, but it is the owner's concurrency. Fix is a setting: require
  approval for workflow runs from all outside contributors.

L7. A new record may cite a run in a repository reviewers can no longer open.
- Where: `scripts/check-record-ci-tier.mjs:37-40`.
- The former addresses are accepted for every record, not only for records that predate the move. The check
  is format-only either way. Smallest fix: accept former addresses only for records not modified since the
  move commit (62df670f3).

### Notes (no action needed)

- `ci.yml:259-260`: the comment says runners for a non-public repository have less memory; the repository
  is now public. The setting is harmless.
- About 30 jobs in `ci.yml` check out without `persist-credentials: false`. The token is `contents: read` on
  a public repository, so nothing is gained by taking it; one-line hardening if the file is touched anyway.
- Artifacts (7 days) and logs are now downloadable by any signed-in GitHub user: compiled `dist/`, Playwright
  traces and screenshots, `security-evidence-*` (the dependency audit JSON lists any unpatched advisory;
  gitleaks output is fully redacted but names file and commit), observability evidence. No workflow uses a
  secret, so no secret can leak this way.
- The give-up for an attempt is recorded at the start of the pass after the fifth failure, without one more
  try, and a restart resets the count. Both are as documented.

## Not checked

- **Repository settings of arpabove/arp (blocks confidence in part B).** Pull request numbering restarted at 1,
  so this is a new repository, not a transfer, and settings do not carry over. Not readable from git, and
  the brief limited me to git commands. Someone with admin access should confirm: a ruleset on `main`
  (pull request required, required check "CI gate", no bypass, no force push); Actions > "Require approval
  for all external contributors"; default workflow token read-only; "Allow GitHub Actions to create and
  approve pull requests" off; "Send write tokens / secrets to workflows from fork pull requests" off; no
  repository or organization secrets or variables that a workflow could later reference; merge queue state
  (the workflow still handles `merge_group`). Commands: `gh api repos/arpabove/arp/rulesets`,
  `gh api repos/arpabove/arp/actions/permissions`, `gh api repos/arpabove/arp/actions/permissions/workflow`,
  `gh api repos/arpabove/arp/actions/permissions/fork-pr-contributor-approval`.
- What the public history itself exposes: all branches and 153 new commits of documents, fixtures and
  records (author e-mail addresses, machine paths, customer or discovery material). I read workflows and
  the migration, not the content of the history. The secret scan covers credentials only.
- Whether any hosted run at c47003ed9 is green. No hosted run was read.
- Migration 0191 (fixed assets, six SECURITY DEFINER functions) beyond confirming it does not touch 0190's
  table or roles. It is a separate Critical read.
- `platform.staff_apply_decision` and the approval trigger from 0163 (pre-existing; I relied on them for
  "approvals come only from a passkey decision" without re-reading them in full).
- `STAFF_WORKER_UPGRADES=hold`; and whether a customization upgrade's `authored_by` can be a different
  person from the candidate release's maker. If it can, add the upgrades table to the `self_approved` query
  at `customization-service.ts:3254-3262`.
- SANDBOXED-LOGIC-1's change to the sandbox (`packages/customization/src/sandbox.ts:152`: every request kind
  except compile now gets `--allow-worker`). Seen in passing; not part of either read.
- Behaviour of two workers running against one realm at the same time.
- Tenant offboarding against an append-only table whose delete always raises.
