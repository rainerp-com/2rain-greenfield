# WORK-LOG-DESIGN — a signed, append-only work log on any record, designed as one Customize block

Status: DESIGNED

- Design: [`docs/design-notes/WORK-LOG.md`](../../design-notes/WORK-LOG.md). No product code, no migrations.
  Base `origin/main` `79fdcdac3`. Branch `packet/WORK-LOG-DESIGN`. Cloud lane.
- Inputs: X6-WORKERS and merged W1/W2/W5 (`0123`, `0125`); the document substrate (`0044`, `0048`,
  `document-attachments.ts`) and FILES-DROPZONE-1; TIME-CLOCK (server identity, append-only, receipts, declared
  rules) and BOOKING-SLOT-UI (record-page Tasks, T6) on their packet branches; `bindRatePlan`; `ai-draft-kinds.ts`.
- Existing facility check: nothing on `main` stores an authored, server-stamped, append-only entry per record. The
  "timeline" on `main` is the resource dispatch board; `notes` are fields edited in place; trust change documents are
  machine audit (design §2.1).

## Claims (design)

1. One platform capability `worklog.entry/v1`: immutable entries, a per-record lock row assigning `entry_no` and an
   order floor, receipts comparing actor, operation, input and release. Written only by
   `north_star_internal.worklog_apply`, a copy of the `booking_apply` skeleton; HUMAN actors only; closed input keys,
   so no client sends an author or a time.
2. Corrections and withdrawals are new entries pointing at the old one; each entry is corrected at most once (partial
   unique index plus the record lock); the timeline shows each line once at its current version, with Show original.
3. Two Customize members: `addWorkLog` (per company-owned, Customize-built type, rules always explicit) and
   `setWorkLogRules`. Rules are declared settings: categories (none / optional / required, up to 8, IDs permanent),
   who may write (`permitted` / `permittedLinkedWorkers`), who may correct (`ownOnly` / `ownOrPermitted`), photos.
4. Photos are uploaded through the existing document path to a declared images-only files field of the record and
   cited by exactly one entry, uploaded by its author. The 20-per-record field cap is stated in a sentence;
   `FILES-LOG-CAP` is its own item.
5. Customers never see the log: reads go to `north_star_runtime` only, the contact role gets nothing (boot check),
   log photos are `internal`; sharing is an X14 published update written by a person.
6. Record page: Add log entry, Correct and Withdraw Tasks with no record `expectedRevision`; "Adding as {name}" from
   the server; the Work log as a timeline (L1), a choice input (L3) and a files input (L2).

## Controls declared (silent-harm only)

W1 server author and time (closed keys) · W2 append-only as table owner · W3 one correction per entry under
concurrency (two connections) · W4 correction stays on its record and block · W5 correction rule · W6 company
boundary on reads · W7 worker frozen after relink · W8 linked-only writes nothing for the unlinked · W9a cited photo
on this record and field, by the author · W9b one photo, one entry · W10 contact role cannot read · W11 text shown
as text · W12 replay returns the first entry, keys never cross · W13 archived refuses new entries · W14 order never
inverts · W15 no rules, no log · W16 each line once · W17 HUMAN only.

## Decisions

- Option C (platform capability) over a Customize line table (editable, client time, revision collisions), the trust
  audit as a log (not authored), and extending `time.entry/v1` (a log entry is not an interval).
- No revision or head tables: entries never change; "current" derives from one pointer with a unique index.
- Rules are per block, not tenant-wide; nothing about one record's log constrains another's.
- Archived record: no new entries; corrections and withdrawals allowed (Q4).
- The viewer-name value is shared with TIME-CLOCK T7 `myName`; whichever lands first owns it.
- Doors accepted on recommendation: server author and time (1); immutable, corrected once, nothing deleted (2);
  permanent IDs, one block per type (3); company frozen (4); author snapshot (5); staff-only (6); permanent
  categories (7); plain text ≤ 4000 (8); photos cited once by their uploader (9); rules always declared (10).

## Slices

1 add and see: capability, `addWorkLog`, L1 timeline, L3 choice, viewer name (Critical) · 2 correct and withdraw,
`setWorkLogRules` · 3 photos (L2, citations) · 4 drafter choice drafts and evals. Slice 1 after BOOKING-SLOT-UI
slice 1; not in parallel with a TIME-CLOCK slice editing the composition schema. Migrations `0141`-`0143` are
provisional; the orchestrator assigns them.

## Owner questions and one-way doors

One-way doors 1-10 (design §10) and questions Q1-Q11 (§11) each carry a recommendation. The design proceeds on them.

## Gates

- Prettier clean on both docs. `scripts/check-records.sh` run before push; docs-only, no executable or Critical path.

## Not verified

Minted `custom_` permission grant to non-owner roles and a step without `expectedRevision` (pinned first, shared
with TIME-CLOCK); a child dataset over a platform read; the drop-zone client inside a Task dialog; grants to
`north_star_contact` beyond a grep; no screen walkthrough.
