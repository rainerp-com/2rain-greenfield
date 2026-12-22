# SIGN-SLOT-CUSTOMIZE-S2 — Stored consent revisions and honest record lines: no form can propose a used revision, a stored collision is named, a retired slot takes no request

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48497187691

Tier Critical (`db/migrations/**` plus GRANTs; e-signing integrity). Branch `packet/SIGN-SLOT-CUSTOMIZE-S2` from `origin/main` `506750fd`. Design: `docs/design-notes/SIGN-SLOT-CUSTOMIZE.md` §4.3, §4.4 (C12, C13, C13g), §6 (record-line columns), §8, §11 slice 2. Migration **0138** (next free on `origin/main` at build time; the orchestrator renumbers at integration). PostgreSQL shard **79** (76-78 reserved for parallel lanes). No reader rung, no table, no stop.

## Claims
1. `platform.consent_revision_floor(consent)` returns the highest stored revision of a consent across locales in the session's tenant and environment (`document_identity()`, no tenant parameter, A6); 0 when none is stored, NULL without an identity (K10). Only `north_star_runtime` (the Customize login) may execute it.
2. The Customize server's `nextConsentRevision(consentId, current)` proposes max(slot, stored) + 1; after a re-baseline more than 1,000 above the slot it returns the K11 step-up (each step at most 1,000, ≤ 16 members), else null (S3 shows C10).
3. `platform.live_sign_invitation_count()` counts open obligations with a live grant only (K2), from columns only (K1): grant at the pointer, not revoked, unexpired at `staff_observed_time()`, account generation and contact realm unchanged, issued under the live release and fence. NULL without an identity. Customize login only.
4. `platform.signature_record_lines` gains `consent_digest`, `consent_revision`, `release_id`, `fence` and `invitation_live` (the obligation's release and fence are live, a live grant exists, and the record's contact now is the grant account's contact via `signature_recipient_peek`). It never calls `contact_live_grant` or `contact_recipient`, so the line is read under the viewer's authority.
5. `signature_staff_terms` refuses a slot that carries `lifecycle` (retired) in SQL (A4), and returns `{"refusal":"consent-revision-taken","revision":N,"title":…}` when a stored row with the slot's (consentId, revision), any locale (K6), has other words (C12).
6. After a consent change the old sign link stops opening and a new Request signature carries the new consent digest; the receipt says the new revision.
7. The API names C12 at review; at confirm the reviewed consentId and revision (now in the confirm request, K5) choose between C13 (consent changed) and C13g (anything else, including NULL fresh terms); the digest still decides. Every other staff refusal stays "Staff access could not be verified."

## Decisions
- The count and the record lines are `VOLATILE` (not `STABLE` as §8 says): both read `staff_observed_time()`, which advances a sequence. Read once per call.
- `invitation_live` does not filter status (a signed line's grant stays live for its receipt page); S3 reads it on open lines only.
- The retired fence checks `slot->>'lifecycle' IS NOT NULL` (fail closed: the schema's only value is `retired`). It sits in the terms function, not in `signature_slot`, so signing and receipts of an existing grant are unchanged.
- C12 is checked last, after every other refusal, so a staff member without view learns nothing about stored consents.
- `ContactRequestRefused` answers HTTP 409 with its sentence; the page's `post` shows a 409's sentence.
- The confirm request carries `consent:{consentId,revision}` (optional; absent ⇒ C13g).
- `RecordSignatureLine` gains optional `consentRevision` and `invitationLive`; S3 renders them.
- Schema snapshot regenerated locally (PostgreSQL 16, en_US) and kept to the 0138 hunks; two unrelated `attest_booking_approval` overloads swapped order under the local collation and were reverted.
- `sign-slot-floor-grant` is a GRANT control: pinned by hand in `expected-red-live-target.test.ts` (nothing later supersedes 0138); CLASSIFIED 680 → 686.

## Controls (test/evidence/SIGN-SLOT-CUSTOMIZE-S2.expected-red.json, 8) — `test/postgres/signature-slot-consent-floor.test.ts`
sign-slot-floor-grant · sign-slot-floor-tenant · sign-slot-floor (server half) · sign-slot-retired-no-link-sql (SQL half; S1 holds `sign-slot-retired-no-link`) · sign-slot-c12 · sign-slot-rerequest-new-consent · sign-slot-count-open · sign-slot-issuer-authority. Each kills one named subtest; each subtest's state steps run even when its assertion fails, so a mutation kills only its own subtest.
- CI (evidence.yml): floor-grant, floor-tenant, retired-no-link-sql, c12, count-open, issuer-authority killed and restored, run https://github.com/rainerp-com/2rain-greenfield/actions/runs/48464742388; floor (after the K6-row fix) run https://github.com/rainerp-com/2rain-greenfield/actions/runs/48476834779.
- rerequest-new-consent timed out on CI twice (40-minute step; one file run is about 15 min locally, the control needs two), as S1's PG control did. Local: with the mutation applied by hand the file fails only that subtest with "a new request carried the old consent digest" (the other nine pass); restored, the file is 9/9 locally and green in shard 79. The local harness run stalled before starting PostgreSQL (environment), so the harness itself has not certified it.
- Local harness: issuer-authority and floor reproduced and restored.

## Gates
- Local (Node 22.22.2, PostgreSQL 16): tsc (both configs), eslint, prettier clean; `check:expected-red`, `-controls`, `check:demo-release`, `check:app-release` OK; architecture tests green except the lease tests that fail as root without this change; `test:unit` 1389/1390 (the one failure: an expected-red self-check run while the tree was being committed); `signature-slot-consent-floor.test.ts` 9/9.
- Full CI green at `915c3053a` (origin/main and the review merged): line 4. Earlier green at `b7e22a8a4`: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48476830858.

## Test it yourself (about ten minutes)
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/signature-slot-consent-floor.test.ts` (shard 79): nine subtests. (`/tmp/fakebin/docker` must be a local stand-in; `scripts/dev/fake-docker.sh` named in the brief is not in the repository.)
2. `node --import tsx --test test/unit/signature-slot-consent-plan.test.ts`: 1 → 2400 steps up as 1001, 2001, 2401.
3. On a dev database that already stored consent rows (a re-baseline without wiping it), in a `north_star_runtime` session with the tenant set, `SELECT platform.consent_revision_floor('<consentId>')` shows the stored maximum, and `nextConsentRevision` proposes one more; the S3 form shows it.

## Owed
- S3: the forms (C10, the form half of `sign-slot-floor`), the record section and lines (`invitation-ended` with the K3 expiry case, `retired-history`), the publish warning, the revert fence half of `sign-slot-rollback`.
- Merge condition M1 from S1 is met by this slice once it merges.
