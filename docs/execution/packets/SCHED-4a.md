# SCHED-4a — a scheduled result or a draft waiting for a person lands in that person's own inbox
Packet: SCHED-4a (shared scheduler, wave 1; design `origin/packet/SCHEDULER-SHARED-DESIGN` f6ad86b2, read amendments 4, 21, 26)
Status: BUILT (review owed; full CI rides a train)
CI tier: full (pending)

**Amendment 4 check (done first): PASS — COMMS-1 does not provide the path; built on its block, nothing beside it.**
COMMS-1 on the base (`ecbee4cc`) built slice 1 only: `platform.personal_inbox` (0066) with one channel
`staffDiscussion/v1` and `PostgresPersonalInbox`. Its reusable notification binding (ADR-0088 slice 3, "receive an
internal notification") and reminders (slice 4) are unbuilt (`COMMS-1.md` "Remaining work"); no branch carries them
(`packet/COMMS-2*` predate the re-baseline). ADR-0088: "the inbox is a scoped List per signed-in person". So `schedule/v1`
is a second channel on that same table and class, not a second inbox. `notice` (SCHED-4b) writes through this channel;
COMMS-1 slice 3 should bind its internal notify to the same table as a third channel, or reuse this one (Filed).

Base `origin/packet/TRAIN-3` `ecbee4cc` (per launch prompt; AGENTS §3 "cut from main" overridden by it). Migration **0141**
(renumbered at merge). Critical: `db/migrations/**` (RLS/definers). No reader rung, no release change, no UI. Stops: none.

**For a shop owner:** nothing on screen yet. Underneath, when the scheduler (later packets) has a report ready or a draft
journal waiting, it can drop one line in that person's inbox — "Your scheduled report is ready." — that only they see,
only while they may still open the report or draft, and only once per run, however often the worker retries.

## Claims
1. 0141 widens `personal_inbox`: `thread_id`/`message_id` nullable; five locator columns; CHECK
   `personal_inbox_channel_shape` keeps a discussion row exactly as before (thread and message required, no schedule
   columns) and requires every schedule column on `schedule/v1` (subject kind `notice|delivery|record`, template code
   `^[a-z]+\.[a-zA-Z]+$` ≤ 64, reasons `{scheduled}`). No text, figure or field value can be stored (free text refused).
2. Never twice: unique `personal_inbox_schedule_once` (tenant, env, company, schedule, occurrence, recipient); a replay
   returns `delivered` on the same row; a different subject or template for that key raises `inbox.occurrenceConflict`.
3. `platform.deliver_schedule_inbox_entry` (worker role only, read committed) refuses before any row when the recipient
   may not see the subject now (`withheld`); fan-out per occurrence ≤ 25 recipients (`inbox.recipientLimit`, advisory
   lock per occurrence), as ADR-0088 R10 and the design's recipient cap.
4. Visibility line `north_star_internal.schedule_inbox_readable`: active staff + live company membership (0066
   `inbox_member`) AND the subject owner's reader `schedule_{notice,delivery,record}_readable_v1`, resolved by
   `to_regprocedure`; absent reader = withheld (the 0066 channel pattern). Consumers install their own reader.
5. Reads (`schedule_inbox_page/entry/unread/mark`, runtime role): the caller's own rows in that company only, re-checked
   live on every page, copied ID, cursor, count (cap 100 → "99+") and receipt; keyset page of 25.
6. Existing discussion rows, writers and readers are untouched: no 0066 function replaced; `personal_inbox_page(…,
   'schedule/v1')` returns nothing; `personal-inbox.test.ts` (9/9, its 14 guard controls) unchanged and green.
7. TS: `PostgresPersonalInbox.scheduled/scheduledEntry/scheduledUnread/markScheduled` and
   `deliverScheduledInboxEntry(client, …)` for the worker's own transaction; previews from a closed sentence map.

## Decisions (one line each)
- Same table, new channel, own reader functions (not widened 0066 readers): leaves amendment 21's readers byte-identical.
- Key is (occurrence, recipient), not subject: one effect per occurrence and recipient (design S1).
- No FK to `schedules`: SCHED-2a owns that table and is not on this base; SCHED-4b adds the schedule join when it writes.
- Forced RLS with no policy, definers only (0066/0138 pattern); the channel's "own RLS line" is its reader predicate.
- Entry retention/archive: recipient archive only here; ADR-0088 R7 retention class is filed for SCHED-4b.
- No email (D11), no screen (browser inbox List is COMMS-1's pending block; SCHED-5 composes it).

## Controls (`test/evidence/SCHED-4a.expected-red.json`, 6/6 red locally and restored)
`sched4a-recipient-only` (K1 → another person's entry listed) · `-live-subject` (K2 → unreadable subject still shown) ·
`-live-membership` (K3 → revoked member sees entries) · `-write-withholds` (K4 → withheld recipient delivered; 3 kills) ·
`-one-subject-per-occurrence` (K5 → second subject accepted) · `-discussion-shape` (K6 → discussion row without message).

## Gates
- Local (sandbox PostgreSQL 16 via fake-docker): `schedule-inbox` 8/8 (~2 s), `personal-inbox` 9/9; expected-red 6/6.
- typecheck, eslint (repo), prettier (repo) green. `test:unit` 1444/1458 on a shallow clone: the 14 reds all read
  `9853af4f` history absent here (`git show` fatal); after fetching it the 5 files pass 137/137. No compiler path changed:
  rental-customize-discovery 52/52, largest step 41.4 s under the unchanged 90 s limit.
- Shard: `schedule-inbox` → postgres-64 (270 → 278 s of 480; shard 3 would have reached 482); reachability 20/20.
- `db/schema.snapshot.json` regenerated; fresh-tenant replay snapshot regenerated, identical. `regen-shared` current.
- Full CI: pending (rides a train). No PR opened.

## Test it yourself
1. With Docker: `node --import tsx --test test/postgres/schedule-inbox.test.ts` (~1 min): one entry per run, only the
   recipient sees it, it vanishes when they lose the report or the company, free text is refused.
2. `node test/helpers/expected-red.mjs run --manifest test/evidence/SCHED-4a.expected-red.json`: six reds, restored.

## Filed
- COMMS-1 slice 3 (internal notify) binds to `personal_inbox` as a channel, not a new store (amendment 4 follow-through).
- SCHED-4b: join `schedules` (company, state) in the readable line; entry retention class (ADR-0088 R7); owners' notices.
- RB-10 / RECUR-1 / SCHED-4b each install their `schedule_*_readable_v1`; until then that kind is withheld.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SCHED-4a","base":"ecbee4cc081e9deb357b67106d9cb536ecb66e52","head":"0d5b54246103094fd74c935edcb36cf16cc6d48c","changedPaths":["db/migrations/0141_schedule_inbox_channel.sql","db/schema.snapshot.json","packages/postgres-provider/src/personal-inbox.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/SCHED-4a.expected-red.json","test/fixtures/schedule-inbox-subjects.sql","test/postgres/schedule-inbox.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/personal-inbox.ts","name":"deliverScheduledInboxEntry"},{"path":"packages/postgres-provider/src/personal-inbox.ts","name":"SCHEDULE_INBOX_CHANNEL"},{"path":"packages/postgres-provider/src/personal-inbox.ts","name":"PostgresPersonalInbox"}]}
```
