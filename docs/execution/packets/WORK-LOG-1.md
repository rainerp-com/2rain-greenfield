# WORK-LOG-1 — A work log on any record: add and see (slice 1 of WORK-LOG)

Status: INTEGRATED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48262073480

Tier Critical (migration `0134` (renumbered from 0133 at integration), a writer, minted permissions). LIGHT mode (owner, 2026-12-08, pre-tenant). Design `docs/design-notes/WORK-LOG.md` slice 1 with the confirm read's amendments 2, 3, 4, 5, 8, 10, 11 and the design read's 1, 13, 14, 15; Q13 ruled: company-owned only, `company_id NOT NULL`. Stacked on `packet/TIME-CLOCK-1` (merged again at `b9b0d4b48`; expect a rebase onto main once it lands). Migration `0134` (TIME-CLOCK holds `0133`), rungs 105 (operation) and 106 (surface), shard postgres-71. All renumber at integration. Stops taken: none.

## Claims

1. `north_star_internal.worklog_apply` follows the latest `booking_apply`/`time_apply`: HUMAN only; request-key lock first; policy epoch, then the write, log-read and record-read permissions in SQL in the record's own company (read from the record row, frozen), then the receipt lookup (amendment 4: a replay after a revoked permission is refused); server time (raw whole second, no floor) and zone from the company calendar; closed input keys; text normalised and checked (CRLF→LF, tab kept, control and bidi characters refused, 1–4000); category label copied as written; `entry_no` under a per-record log lock.
2. Storage: append-only `work_log_entries` (UPDATE/DELETE/TRUNCATE refused), `work_log_records`, `work_log_receipts` (an input digest, never the text — amendment 3); forced RLS, no grants; the trust rows carry ids, kind, category and a salted digest, not the text.
3. `work_log_for_record` returns each line newest first by `entry_no`, formatted in its stored zone, filtered by company; execute to the staff runtime only; nothing granted to `north_star_contact`.
4. Channel (amendment 2c): UI → `person`, AGENT → `assistant`, any other channel refused. The assistant's plan asks the person: a capability effect is `needsYes` (`risk.ts`), pinned by reading; no live assistant test (see Owed).
5. Customize `addWorkLog` (one block per company-owned custom type; rules on the operation binding, none defaulted; `corrections` and `photos` null, refused otherwise): mints the add operation (tier `o1`, as TIME-CLOCK), write and log-read permissions, the q2 log read, the Add log entry Task and the Work log section. Drafter: dated `DRAFTER_EXCEPTION`, slice 4.
6. The generic viewer value `{source:'viewer', field:'displayName'}` and label token `{viewer.displayName}`: resolved on the server from `platform.viewer_display_name()`; unavailable means no Task offered.
7. Web: cards newest first, text only (W11), 8-line fold, worker and "via assistant" marks, empty state, plain refusal sentences; the four entry-step codes return to the entry step with inputs kept.

## Decisions

- **No generic viewer value existed.** The packet said reuse TIME-CLOCK's; TIME-CLOCK-1 built only `{source:'timeClock'}` (needs a time block). Built the minimal `viewer` value once; `timeClock.myName` is untouched.
- Section rendered from the q2 read, as TIME-CLOCK's Time list; no `timeline` presentation key (a child dataset needs a scoped list). Departs from the note's L1; slice 2 may revisit.
- `readBack` is the record's own get (amendment 8); the log-read permission is checked in SQL (and the gateway's dependent-read check), not by read-back.
- Amendment 5: no compile refusal for a missing calendar; the writer refuses `calendarMissing`.
- `workerName` is null in the read (needs a module-table read); `workerLinked` is shown.
- My query-gateway edit kept TIME-CLOCK's control text verbatim (one closure, two guarded calls).

## Controls

`test/evidence/WORK-LOG-1.expected-red.json`: 20 entries; 19 killed with the declared reason on CI (run https://github.com/rainerp-com/2rain-greenfield/actions/runs/48146315807). `work-log-read-company-filter` (W6) is reported "stopped passing without its body failing" when run alone, the same runner divergence TIME-CLOCK-1 filed for its C4. Certified by a committed mutation, file run: probe `97013100d`, https://github.com/rainerp-com/2rain-greenfield/actions/runs/48152420798, red with "a company A reader saw company B entries"; reverted in `6f097b5ca`. CLASSIFIED 636 → 655.

## Gates

- Full CI on `8b790ddde` (tree identical to the branch tip): all jobs green. An earlier full run failed Check formatting on the unformatted snapshot; fixed (blob `457d50217`, +24 −24 lines, the count the evidence snapshots run 48142133792 printed; its artifact could not be downloaded from this sandbox, so the blob hash is not compared).
- Local: tsc, eslint, prettier, 141 unit tests, `test/postgres/work-log.test.ts` 20/20 on PostgreSQL 16.
- Local DB: `service postgresql start` works; the test helpers need docker, so a throwaway `docker` shim started local clusters (not committed; PATH-prefixed). `PATH=<shim>:$PATH node --import tsx --test test/postgres/work-log.test.ts` ≈ 140 s.

## Test it yourself

1. `corepack pnpm dev`; in Customize make "Repair order" (belongs to one company), declare the business calendar. Record types → Work log → Repair order: Found/Did/Next required; Approve and Activate (the preview says mistakes can't be fixed yet).
2. As Ana add "Found: seal leaking": the card shows her name, the time and Found. As Ben on another device add "Did".
3. Save with no kind: the sentence. Sign in as a contact: no log anywhere.

## Owed

- A Critical read (migration, writer, grants). No browser walkthrough or screenshots.
- Not built (slices 2–4): correct, withdraw, photos, drafter; W3–W5, W9, W16, W18, W19, W22, W23, W26. W24 (assistant asks first) and W10's template/report/workflow refusal are not covered by a test in this packet; the viewer value and the log read are not offered by the assistant's discovery by test.
- Digest guessability (review nit): `textDigest` is salted with the `entryId` in the same payload and `input_digest` is unsalted, so a reader of the event rows can confirm a guessed short line. Needs a per-tenant secret.
- A same key replayed after a new release is activated returns `requestKeyConflict` although the line exists (as `time_apply`).

## Fix round 1

Review `docs/execution/reviews/WORK-LOG-1-review.md` (FIX). Owner rulings 2026-12-08.

| Item | Change | Test |
| --- | --- | --- |
| D1 duplicate kinds | refused at draft (`draftWorkLog`, Customize screen), at apply and in the compiler's declaration check; plain sentence naming the two kinds | `work-log-customize` D1 (Cyrillic, Follow up/Follow-up, Did/Did!, hand-written release) |
| D2 line breaks | `.work-log-body{white-space:pre-wrap}`; text in a `div`, no `<details>` inside `<p>` | `work-log-web` D2 |
| D3 section label | stored as `sectionLabel` on the add binding, shown as the heading | `work-log-customize` D3 |
| Multi-company | `work_log_for_record` takes the caller's companies and reads the ones where the permission holds | postgres W6b |
| Blank entries | whitespace/newline-only bodies refused | postgres W29 |
| Nits | duplicate shard line, stale reserved-shards comment | hygiene tests |

Local: typecheck, eslint, prettier, `work-log.test.ts` 21/21 on PostgreSQL 16, schema snapshot regenerated.

## Integration

TIME-CLOCK-1 merged (#221) at 2026-12-09 00:40Z; `origin/main` merged in. Conflicts were mount-chain additions beside LINKED-STEP-S1 (kept both) and `package.json` (main's lists, plus shard 71 and my two unit files). Migration `0133_work_log.sql` is now `0134_work_log.sql`; rungs 105/106 already sit above main's top (104), so nothing moved. Tenant table count 241; CLASSIFIED stays 655 on the merged tree. SECTION-BLOCKS-s1 goldens regenerated (the stylesheet hash changed). The schema snapshot came from CI snapshots run 48208921766 (8 lines; the replay snapshot is identical).

Full CI (3rd dispatch, `42979ef62`): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48209742627 success. Two earlier dispatches failed on the goldens and on the snapshot, both fixed. Controls on the fix commit, run 48200570825: 19 green; `work-log-read-company-filter` reports the same runner divergence as before (certified by the committed probe 48152420798). Local: unit 1316 pass, `work-log.test.ts` 21/21.

Re-merge (2026-12-09, after the PR opened): X17-S4A landed with shard 72, so `origin/main` was merged again; conflicts were the shard wiring only (`ci.yml`, `package.json`, `run-matrix.sh`, reachability and hygiene lists). Shards 71 and 72 both stay. The full-CI cap (3 dispatches) is spent, so the run above covers the tree before this merge; the orchestrator's queue run covers the merged tree.

Re-merge 3 (2026-12-09, after X17-S4B1 #224 landed with shard 73): `origin/main` merged at `7ebc9ed81`. Conflicts: the `package.json` test lists (main's, plus shard 71 and the work-log unit files, plus main's new `customization-booking-set` unit file) and the shard comment in `test-reachability.test.ts` (WORK-LOG-1 shard 71 kept beside 72 and 73). Migration stays `0134_work_log.sql` (main's last is 0133); rungs already follow main; counters unchanged on the merged tree (`CLASSIFIED` 655, `expectedTableCount` 241); schema snapshot unchanged (main added no migration). The test-lock list fix `470e81db4` named shard 71 in the governed `test:postgres` list. Full CI on `470e81db4`: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48247201389 success (conclusion verified). Local: typecheck clean; no local Postgres run (the repo's fake-docker helper is absent in this environment).

Re-merge 4 (2026-12-09, after #219 and #226): `origin/main` merged (merge commit `a58d5cd64`); only the `package.json` test:unit list conflicted (both kept). Migration stays `0134`, rungs follow main, `CLASSIFIED` 655 and `expectedTableCount` 241 unchanged, snapshot unchanged. Full CI green: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48262073480 (conclusion verified success).
