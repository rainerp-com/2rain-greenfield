# SCHED-4a — a scheduled result or a draft waiting for a person lands in that person's own inbox
Packet: SCHED-4a (shared scheduler, wave 1; design `origin/packet/SCHEDULER-SHARED-DESIGN` f6ad86b2, read amendments 4, 21, 26)
Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48844789712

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
   columns) and requires every schedule column on `schedule/v1`, each `IS NOT NULL` inside the CHECK (subject kind
   `notice|delivery|record`, template code `^[a-z]+\.[a-zA-Z]+$` ≤ 64, reasons `{scheduled}`). A template holds no
   digits, spaces or punctuation; unknown codes show a generic sentence (the closed list is TS-side only).
2. Never twice: unique `personal_inbox_schedule_once` (tenant, env, company, schedule, occurrence, recipient, kind), so a
   holder's notice and their delivery for one run both land (design 4.3, amendment 32). A replay returns the stored
   outcome `delivered` without re-checking access (checked at read); another subject or template raises `occurrenceConflict`.
3. `platform.deliver_schedule_inbox_entry` (worker role only; runtime refused, worker refused the reads) refuses a new
   entry before any row when the recipient may not see the subject now (`withheld`); fan-out per occurrence ≤ 25
   distinct recipients (`inbox.recipientLimit`, advisory lock per occurrence), as ADR-0088 R10 and the design's cap.
4. Visibility line `north_star_internal.schedule_inbox_readable`: active staff + live company membership (0066
   `inbox_member`) AND the subject owner's reader `schedule_{notice,delivery,record}_readable_v1`, resolved by
   `to_regprocedure`; absent reader = withheld (the 0066 channel pattern). Consumers install their own reader.
5. Reads (`schedule_inbox_page/entry/unread/mark`, runtime role): the caller's own rows in that company only, re-checked
   live on every page, copied ID, count (cap 100 → "99+") and receipt; keyset page of 25 whose cursor is resolved by
   owner and ID only, so an archived or hidden cursor entry does not end paging. Other tenant and company: nothing.
6. Existing discussion rows, writers and readers are untouched: no 0066 function replaced; `personal_inbox_page(…,
   'schedule/v1')` returns nothing; `personal-inbox.test.ts` (9/9, its 14 guard controls) unchanged and green.
7. TS: `PostgresPersonalInbox.scheduled/scheduledEntry/scheduledUnread/markScheduled` and
   `deliverScheduledInboxEntry(client, …)` for the worker's own transaction; previews from a closed sentence map.

## Decisions (one line each)
- Same table, new channel, own reader functions (not widened 0066 readers): leaves amendment 21's readers byte-identical.
- Key is (occurrence, recipient, kind), not subject: one effect per occurrence, recipient and kind (ruling F2).
- No FK to `schedules`: SCHED-2a owns that table and is not on this base; SCHED-4b adds the schedule join when it writes.
- Forced RLS with no policy, definers only (0066/0138 pattern); the channel's "own RLS line" is its reader predicate.
- Entry retention/archive: recipient archive only here; ADR-0088 R7 retention class is filed for SCHED-4b.
- No email (D11), no screen (browser inbox List is COMMS-1's pending block; SCHED-5 composes it).

## Controls (`test/evidence/SCHED-4a.expected-red.json`, 19/19 red locally and restored)
K1 `recipient-only` · K2 `live-subject` (3 kills) · K3 `live-membership` · K4 `write-withholds` (3) · K5
`one-subject-per-occurrence` · K6 `discussion-shape`. Fix round: `schedule-columns-required` (F1) · `kind-in-once-key` (F2)
· `fan-out-bound`, `template-pattern`, `once-key-unique` (F3; a silent second row needs index and lookup broken
together, so this one mutates the index alone against a direct insert) · `runtime-cannot-deliver`, `worker-cannot-read`
(GRANTs, pinned unclassified), `tenant-scope`, `company-scope`, `mark-live`, `count-cap` (F4) · `cursor-by-owner` (F5) ·
`replay-stored-outcome` (F6). F7: claim narrowed, no control.

## Gates
- Fix round, local (sandbox PostgreSQL 16 via fake-docker): `schedule-inbox` 14/14 (~2.4 s), `personal-inbox` 9/9;
  expected-red 19/19; typecheck, eslint, prettier green; `test:unit` 1542/1542; live-target 13/13 (CLASSIFIED 710).
- Shard: `schedule-inbox` → postgres-64 (270 → 278 s of 480; shard 3 would have reached 482); reachability 20/20.
- `db/schema.snapshot.json` regenerated (fix round); fresh-tenant replay snapshot regenerated, identical.
- Full CI: pending (rides a train). No PR opened.

## Test it yourself
1. With Docker: `node --import tsx --test test/postgres/schedule-inbox.test.ts` (~1 min): one entry per run, only the
   recipient sees it, it vanishes when they lose the report or the company, free text is refused.
2. `node test/helpers/expected-red.mjs run --manifest test/evidence/SCHED-4a.expected-red.json`: six reds, restored.

## Filed
- COMMS-1 slice 3 (internal notify) binds to `personal_inbox` as a channel, not a new store (amendment 4 follow-through).
- SCHED-4b: join `schedules` (company, state) in the readable line; entry retention class (ADR-0088 R7); owners' notices.
- RB-10 / RECUR-1 / SCHED-4b each install their `schedule_*_readable_v1`; until then that kind is withheld.
- 0066 `personal_inbox_rows` cursor ends paging at an archived/unreadable cursor entry (same pattern as F5; not this packet's file).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SCHED-4a","base":"ecbee4cc081e9deb357b67106d9cb536ecb66e52","head":"0b81f48c14d35fa15c6063e7347b8f954c94ad5c","changedPaths":["db/migrations/0144_schedule_inbox_channel.sql","db/schema.snapshot.json","packages/postgres-provider/src/personal-inbox.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/SCHED-4a.expected-red.json","test/fixtures/schedule-inbox-subjects.sql","test/postgres/schedule-inbox.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/personal-inbox.ts","name":"deliverScheduledInboxEntry"},{"path":"packages/postgres-provider/src/personal-inbox.ts","name":"SCHEDULE_INBOX_CHANNEL"},{"path":"packages/postgres-provider/src/personal-inbox.ts","name":"PostgresPersonalInbox"}]}
```
