# GO-LIVE-WAIT-1 — a shorter, honest wait between "Send for review" and "live"

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51031091816
Branch `packet/GO-LIVE-WAIT-1` from `origin/main` `817c849c7`. No migration, permission, grant or limit changed; no Critical path edited; no AI exception.

## Start (what exists, what is missing, the slice)
- Exists: "Send for review" already wakes the worker (NOTIFY in 0207, `staff-main.ts`), at most one early pass every 3 s; the regular look stays (30 s in a deployment).
- Missing: an approval did not wake it. The tests look every 1 s and hid that: a deployed owner waited up to 30 s for a go-live that takes under 1 s.
- Missing: a page a go-live interrupted said "Your app is not available"; a save during one said "Access denied"; a failed read emptied the request list; no reason was logged.

## Where the seconds go (fourth purchase design, a small change late; one quiet run, 30 s interval, before)
| Step | s |
|---|---|
| Queue wait after "Send for review" (already woken) | under 0.1 |
| Compile in the isolated process | 3.5 |
| Storage preparation | 0.5 |
| Verification: scenarios (real writes and refusals, one at a time) | 26.3 |
| Verification: clean-up (audited archives, 3 workers) | 11.6 |
| Other checks, evidence, inserting the review | 2.0 |
| Until the open list shows "Ready" (asks every 4 s) | 4.7 |
| **Sent to ready** | **48.5** |
| Approval waiting for the worker's next look | **about 25** |
| Go-live: decision 0.4, storage 0.4, switch 0.3 | 1.1-1.3 |

## Before and after (same machine, three runs each)
Purchase journey by clicking, four designs a run, before and after side by side, worker interval 30 s; range over 12 go-lives:
| | before | after |
|---|---|---|
| Approved to live in the database | 20.6-27.6 | **1.0-1.6** |
| Approved to "Live" on the owner's open page | 35.1-37.6 | **3.2-6.5** |
| Sent to "Ready" (two journeys sharing 4 cores) | 38.3-68.7 | 38.6-64.3 |

Preparation alone, replayed from one database copy on a quiet machine: before 38.9, 41.4, 45.2; after 40.3, 42.5, 40.8. **Preparation is not shorter**, and the 52-86 s the brief names is that part.
Tried for it, no gain, not kept: hot statements prepared once per connection (40.7 against 39.4); the module-role check, switch and re-check in one round trip (43.5 and 45.4 against 41.0 and 41.3). A write's statements are each a check or audit evidence; nothing is compiled twice. Running scenarios together was rejected as unsound in PUBLISH-SPEED-2 (section B).

## What changed
1. `staff-worker-wake.ts`; `staff-identity.ts` sends the wake-up in the transaction that stores the approval, so it goes out at commit and never on a rollback.
2. `go-live-probe.ts` logs `ERP_PAGE_FAILED` with the redacted reason (since batch 254 also for a page that is shown a moment later, when it was read again). It says "updating" only if the loader read two different live releases, or the permissions changed during the page and the live release also moved or is not verified yet. The page (503, Try again, `Retry-After`) reads "This app is being updated, try again in a moment". Anything else, or a probe that cannot tell, keeps its old page.
3. A save (field, refund, role) that waited 10 s for the release lock reads "Another change is being checked or made live, so this one could not be saved yet. Try again in a minute. Nothing was saved." (`CUSTOMIZE_RELEASE_BUSY`; only the wait for that lock is named so.)
4. A failed or unread request list keeps its lines and says it could not be refreshed, until a read succeeds. A list the server read and found empty still goes (BATCH-250 W5, its test unchanged).

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
- PostgreSQL: `staff-worker-wake` 1/1 (new), `staff-review-recovery` 1/1 (touched), `staff-refund-draft` 2/2, `customize-release-switch` 2/2, `staff-review-requests` 1/1, `staff-storage-refusal` 2/2; `owner-clicks-purchase` six times up to its fourth design live (three on main, three here), 1/1 each.
- Unit core 2878/2878 (953, 873, 1052); integration 467 of 469 (0 failed, 2 skipped); contract file 86/86.
- Architecture 395/401: the six reds need a real docker or a non-root user and fail the same on main here.
- Browser `message-catalog` 18/19 on the sandbox's Chromium: the red (`the slot renderer resolves`) fails the same on main here.
- `tsc` 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; expected-red validate OK (4800 entries). SECTION-BLOCKS golden regenerated: only the page script differs, on 7 pages.

## Controls (`GO-LIVE-WAIT-1.expected-red.json`, all red and restored in the sandbox)
`missed-wake-still-looked-for`, `approval-wakes-worker`, `two-workers-one-run`, `updated-needs-a-moved-release`, `updated-needs-two-releases-read`, `updated-never-hides-a-refusal`. The first survived once: its mutation let the worker process end and be restarted, which found the request; it now waits for ever.

## Review round 1 (`reviews/GO-LIVE-WAIT-1.md`: ACCEPT, no blocking defect)
- Fixed: `POINTER_CHANGED_DURING_LOAD` is raised only after one page load read two different releases. A pointer standing still below a release already heard of is now `INVALIDATION_AHEAD_OF_AUTHORITY` (an existing code), so its page keeps its own words. Nothing in the product feeds the loader such notices today, so nobody could reach it.
- Fixed: `two-workers-one-run` was red for a missing table right. It now breaks the claim in 0207 itself and is red on "claimed by both staff workers". `updated-never-hides-a-refusal` now also reaches a refused release.
- Fixed: `staff-signin.md` (two sentences, and the retry limit counts passes); the settings, Withdraw and Customize pages are tested with a true and a false probe.
- Listed, not changed: a role edit while a switch stays unverified reads as an update for that long; losing a permission at the moment of a go-live shows it once, then Try again shows the refusal; `ERP_PAGE_FAILED` has no rate limit.
- Run again: `tsc` 0 errors; eslint and prettier clean; `app-being-updated` 4/4; `expected-red-live-target` 13/13; `updated-never-hides-a-refusal` red and restored. The new check fails on the old loader ("a pointer that stands still was called an update"). `staff-worker-wake` 1/1 with the fix (twice, before each control), `request-runtime-view` 21/21; controls `two-workers-one-run` and `updated-needs-two-releases-read` red and restored. Not run again: the other three controls, the journeys and the wider suites above.

## Not verified
- F4's "not available" was not reproduced live: the page is tested with the error it is believed to come from, and the log will now say. The refund screen's busy sentence shares the field and role code but is not clicked.
- Full CI, hosted-runner times (shard 180, estimate 240 s, 197 s here), database peak size of the new test (it uses the shared 1 GB volume), and the sale journey.

## Follow-ups
- Preparation: scenarios are 60% of it. The next real cut is one release for several designs (PUBLISH-SET) or a proof that groups of scenarios are independent.
- The open list asks every 4 s; the page could be told instead (up to 4 s).
- One worker prepares and activates in turn: an approval waits while another review is prepared (about 45 s).

## Test it yourself
1. Install PostgreSQL as the lane brief says; set `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu`.
2. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-worker-wake.test.ts` (under 4 minutes). Two workers look only every 10 minutes, yet it prints `live 1.1 s after approving`.
3. By hand: approve a design on Decisions and go back to Customize: its line reads "Live" within seconds.

## Decisions
- The approval uses the existing channel, so the 3 s spacing and "a hint only" rule still hold.
- Other lanes' files, minimal edits: `customization-service.ts`, `staff-field-preview.ts` and `component-registry.ts` (also in STORAGE-ON-1), `app-server.ts` and `surface-runtime.ts` (also in OWNER-REPAIR-1, RENTAL-FORMS-1).

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "GO-LIVE-WAIT-1", "base": "817c849c77ad828ca59a619a2592d0365a972546", "head": "e2023bd19c8426eae29b4f6701a205bad56364fb", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/pilot-composition-root.ts", "apps/api/src/staff-identity.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/message-catalog.ts", "apps/web/src/staff-refund-screen.ts", "apps/web/src/staff-role-screen.ts", "apps/web/src/surface-client.ts", "apps/web/src/surface-runtime.ts", "apps/web/test/browser/message-catalog.spec.ts", "apps/web/test/surface-runtime-contract.test.ts", "docs/operations/staff-signin.md", "package.json", "packages/postgres-provider/package.json", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/go-live-probe.ts", "packages/postgres-provider/src/request-runtime-view-service.ts", "packages/postgres-provider/src/staff-field-preview.ts", "packages/postgres-provider/src/staff-refund-draft.ts", "packages/postgres-provider/src/staff-role-draft.ts", "packages/postgres-provider/src/staff-worker-wake.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/GO-LIVE-WAIT-1.expected-red.json", "test/fixtures/section-blocks-s1/golden-renders.json", "test/helpers/reachability-producers.ts", "test/helpers/staff-worker-process.ts", "test/integration/review-request-list-browser.test.ts", "test/postgres/staff-review-recovery.test.ts", "test/postgres/staff-worker-wake.test.ts", "test/unit/app-being-updated.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/staff-worker-wake.ts", "name": "wakeStaffWorker"}, {"path": "packages/postgres-provider/src/go-live-probe.ts", "name": "goLiveProbe"}]}
```
