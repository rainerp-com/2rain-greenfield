# TIMELINE-VIEW · A timeline (Gantt) of records, and a start page and favourites per person

Design (cloud lane, 2026-12-10, LIGHT: no separate design read; one code review after the build). Base `origin/main`
`506750fd6`. Inputs: the plan's building-blocks rule as the owner states it (`docs/design-notes/WORK-LOG.md:15`, "Building
blocks, not features"), `docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md` (on `packet/WALKTHROUGH-REAUDIT-1`), the X17
dispatch calendar (`docs/design-notes/X17-DISPATCH.md:23-25`, `X17-S4.md`) and the Calendar member
`addCalendarViewRevision` (`packages/customization/src/calendar-revision.ts:25-32`), ADR-0086 (board, calendar and
resource timeline).

**Owner rulings (2026-12-10, binding).** Generic Customize blocks: every block has a screen form and an AI drafter entry.
Go fast. **Orchestrator rulings (owner accepts recommendations)** are marked _OR_; section 9 lists the owner questions.

## 1. The problem in plain words

A fabrication shop built a **Project** type and a **Task** type in Customize, each Task linked to its Project, with
**Start** and **Finish** dates and a **% done** number. The owner wants one screen that shows, for each project, its
tasks as bars across the coming weeks; later, a filled part of each bar for % done, arrows from a task to the ones that
wait on it, and dragging a bar to move its dates. Separately, every person wants Monday morning to open on *their*
screen (the foreman: "Shop timeline"; the bookkeeper: "Open invoices"), with a short list of starred screens.

## 2. What exists (origin/main `506750fd6`)

| Fact | Where |
|---|---|
| A released layout `calendarResourceRows` on a Calendar surface: rows are records of a "resource" type, bars are records of the view's type. Two source kinds: `relatedInterval` (a many-to-one link plus a start/end pair) and 1-20 `bookingSlot` | `packages/canonical-model/src/resource-timeline-schema.ts:23-34`, `schemas.ts:2609` |
| The compiler's check for a related interval: the link is active, `manyToOne`, `joinEligibility: 'query'`, from the view's type to the row type; endpoints pass the Calendar's own checks | `packages/canonical-model/src/resource-timeline.ts:82-97` |
| Reader rung 79 (`RESOURCE_TIMELINE_READER`) already serves a related-interval timeline; 80 is the booking one | `resource-timeline.ts:16-24` |
| The gateway authorizes each dependency read (row list, row get, bar get, bar list with the link's relation) under the viewer's own grants and the working company | `packages/runtime/src/semantic-query-gateway.ts:1649-1700` |
| PostgreSQL reads 20 rows a page by record ID, then up to 512 bars that overlap the half-open window, by the link column; continuation and restart on change | `packages/postgres-provider/src/module-runtime-interpreter.ts:7573-7800` |
| The web renders rows, bars and the inclusive civil end; window 1-31 days (default 7 for a related interval) | `apps/web/src/calendar.ts:265-277`, `:383-404`; `packages/canonical-model/src/resource-window.ts:99-113` |
| A served oracle: the hand-built "Station schedule" (job → station, start/end day, inclusive) | `test/helpers/dispatch-definition.ts:326-345`; `test/postgres/dispatch-window.test.ts:823-850` |
| **The gap:** no Customize member writes a related interval. The only rows member is booking-only and refuses any other source | `packages/customization/src/resource-rows-revision.ts:684` |
| The Calendar member writes `calendar`, one source, no grouping; its body is digest-frozen | `calendar-revision.ts:25-32`, `packages/canonical-model/src/calendar-view.ts:47-64` |
| Progress, dependency, drag: no percent-on-a-bar binding, **no dependency block** (no member links a record to the records it waits on), no pointer gesture on a timeline (ADR-0086 line 25 binds drag to Booking's Change interval only) | grep of `packages/customization/src`, ADR-0086:25,33 |
| Per-person state: none. `/` renders the release's first workspace for everyone; no preference table exists | `apps/web/src/app-server.ts:432-445`; `db/migrations/` (last `0137`) |

**Reuse decision (_OR_).** The Calendar member does not fit: its body has one source and no rows, and changing it changes
a frozen digest. The rows layout fits exactly, and its runtime is built and served. A **new member** writes it, because
the existing rows member is a booking member (minted reads, set guards, a booking capability) whose every check would
need a branch. Both write the same surface bytes; the new member reuses the surface writer.

## 3. (a) Timeline view — member shapes

### 3.1 Slice 1: `addTimelineViewRevision` (read-only, grouped by a link)

```ts
TimelineViewRevision = SurfaceTimeline & {         // revisionId, predecessor, body, resultDigest
  kind: 'addTimelineViewRevision'; schemaVersion: 'v6'; version: 1;
  surfaceId: `${ns}:surface.custom_gantt_${uuid}`;  // disjoint from custom_timeline_ (booking rows)
  label: string; lifecycle: 'active' | 'retired';
}
body.sources = [{ kind: 'relatedInterval', version: 1, relationId,   // the bar type's link to the row type
  resourceEntityId, resourceListQueryId: `<row>_list`, resourceGetQueryId: `<row>_get`, resourceTitle,
  interval: { kind: 'pair', start, end, endConvention, boundaryRule: 'ADR-0083-A1' } }]
TimelineChoices = { linkFieldId, startFieldId, endFieldId, endConvention?, factFieldIds (≤3), axis }
```

- The bar frame (list, record, get, title, facts) comes from the bar type's List exactly as the Calendar offer builds it
  (`collectionOffer`); the endpoints from `calendarPoint`. Two dates default to `inclusiveCivil`; two instants must be
  `exclusive`. Axis defaults to the company's business calendar.
- The row source is the link's target as the link picker already finds it (`linkTarget`: `<row>_list`, `<row>_get`,
  the row title).
- **Nothing is minted**: no query, permission, capability or storage. A viewer sees a bar only with the bar type's read
  and a row only with the row type's read (the gateway's existing checks). Reader 79, no new rung, no migration.
- Refusals, one sentence each: no List on the type; the link is not a single link from this type (`manyToOne`);
  endpoints not two distinct dates or two instants; an inclusive end on instants; more than 3 facts; identity or
  predecessor changed; the digest does not match the choices; the compiler's own `timelineProblem` (final gate).
- Retire by digest (the Calendar rule). Replay: identity check only for a superseded revision.
- Screen form: **Customize → Add view → Timeline**: type, "Group by" (its single links), Start, Finish, up to three
  facts. Drafter entry `addTimelineViewRevision` with a target catalog (types, their single links, date pairs, facts,
  existing timelines); defaults: the first link, the first two compatible endpoints.

### 3.2 Slice 2: progress bar (`progress` binding, new reader rung)

`body.progress?: { fieldId, fieldType: 'decimalFieldType' | 'integerFieldType', scale: 'percent0to100' }`. A new
binding kind on the body takes its own reader rung (ADR-0086:80), the next scalar above main at merge. The bar get
selects the field; the reader clamps to 0-100 and a missing value draws no fill (never 0 %). Text "40 % done" for screen
readers. The member's version becomes 2; version 1 revisions keep their digest.

### 3.3 Slice 3: dependency arrows — designed both ways

- **Without a dependency block (today):** no arrows. The timeline shows nothing it cannot prove. Nothing in slices 1-2
  depends on this.
- **With a dependency block (a separate generic block, `addDependencyLinks`, its own packet):** a record lists the
  records of the same type it waits on (finish-to-start only, ≤ 16, no cycles, checked on write). The timeline then binds
  `body.dependencies?: { relationId }` (another rung) and draws an arrow only when both ends are on the page; an arrow to
  a bar off the page reads "waits on T-14 (not shown)". Arrows never move dates (no scheduling engine).

### 3.4 Slice 4: drag to reschedule (later)

A drop prepares the **bar record's own update operation** with the two date fields changed, and opens its Task for
review; the person confirms; the operation's guards, grants and expected revision apply (ADR-0086 Execution rule).
Form path first (Change dates on each bar), pointer second (the board's script). A bar's dates are offered only if
the viewer may run that operation and both endpoints are editable on it.

## 4. (b) Start page and favourites, per person

- **Storage (one platform migration, the next number at merge; 0138 on main today):**
  `platform.person_start_pages (tenant_id, environment_id, principal_id, surface_id text, updated_at)` PK
  `(tenant, env, principal)`; `platform.person_favourites (tenant, environment, principal_id, position 1..20,
  surface_id text, record_id uuid NULL, label text ≤ 80)` PK `(tenant, env, principal, position)`,
  UNIQUE `(tenant, env, principal, surface_id, record_id)`. Both FK `staff_accounts` (the work-log pattern,
  `db/migrations/0134_work_log.sql:43`). RLS by tenant/environment and `principal_id = current principal`; the
  application role gets select/insert/update/delete on own rows only (preferences are not business data, so a removed
  favourite is a delete).
- **Not a release member** (_OR_): a person's choice is not authored by the owner and does not survive a lineage reset
  as part of the app. Surface IDs are stable across releases.
- **Scoping:** a person sees only their own rows. On read, each surface is checked against the active release and the
  person's grants; a retired or forbidden one shows "This screen is no longer available" and is skipped for the start
  page (the release's first workspace opens instead). A favourite record opens only if the record read allows it.
- **Surface:** a star on every screen header ("Add to favourites"); a "Favourites" group at the top of the menu; on
  each screen, "Make this my start page". Forms work without script.
- **AI:** the assistant may propose "make X your start page" as a person-confirmed action; it never sets it silently.

## 5. Tests and expected-red controls

Silent-harm claims only (AGENTS.md §5).

| Claim | Test | Expected-red control |
|---|---|---|
| S1 mints nothing: no query, permission or capability added (no wider grant) | unit: queries/permissions/capabilities equal before and after | `timeline-view-s1-mints-nothing`: push a copied query in apply |
| S1 binds only a single link from the bar type (wrong rows otherwise) | unit: a link from another type, and a line table, are refused | `timeline-view-s1-link-owner`: drop the owner check |
| S1 equals the served oracle (Station schedule) under an ID map | unit: body equals `dispatchDefinition().ordinary` body | - |
| S1 retire keeps the predecessor's body (no silent rebind) | unit: retire with changed body refused | `timeline-view-s1-retire-digest`: drop the digest check |
| S2 a missing % draws no fill | unit render | when built |
| (b) one person never reads or writes another's rows | PostgreSQL: two principals, RLS | when built |

## 6. Slices

| Slice | What | Migration / rung | Test it yourself |
|---|---|---|---|
| 1 | `addTimelineViewRevision`, screen form, drafter entry, preview sentence | none / 79 (served) | below |
| 2 | % done fill | none / next rung | a task at 40 % shows a 40 % fill |
| 3 | dependency block (own packet), then arrows | block: its own / next rung | T-2 waits on T-1: an arrow |
| 4 | drag to reschedule via the record's update operation | none | drag T-2 a day; review; confirm; stale tab refused |
| 5 | start page and favourites | next number (0138 today) | star two screens; set a start page; sign in again |

**Slice 1, Test it yourself (≈ 5 min).** `node --import tsx --test test/unit/customization-timeline-view.test.ts`.
Then in Customize, build Project (Name) and Task (Name, Start date, Finish date, a link to Project); add two projects
and three tasks. **Add view → Timeline**, type Task, group by Project, Start, Finish; publish. Open **Tasks → (the
timeline)**: one row per project, each task a bar over its dates; set Days to 31. Remove the view: the tab goes, the
records stay.

## 7. One-way doors

None in slice 1 (no storage, no rung, a new member kind is additive). Slice 2 and 3 each take a reader rung (renumbered
at merge). Slice 5's tables are platform storage, re-baselined under pre-tenant mode (ADR-0066) if they change.

## 8. Decisions (one line each)

- D1 new member, same `calendarResourceRows` layout; not the Calendar member (no rows, frozen digest) (_OR_).
- D2 surface prefix `custom_gantt_` keeps the booking rows member's guards (`custom_timeline_`) untouched.
- D3 rows are every record of the row type the viewer may read, 20 a page, by record ID (the served reader's order).
- D4 favourites are personal platform state, not a release member (_OR_).

## 9. Owner questions (recommended answers)

1. Should a project with no task in the window still show a row? **Recommend yes** (the served reader does; an empty
   row means "nothing scheduled", which is useful).
2. Rows sorted by name instead of record ID? **Recommend later** (needs a reader change and a rung; slice 2 can carry it).
3. Dependencies: only finish-to-start? **Recommend yes** for the first version; the others are rare in small shops.
4. Drag: may it move both dates at once (keep the length)? **Recommend yes**, through the record's update operation.
5. Favourites: screens only, or single records too? **Recommend both**, capped at 20.
