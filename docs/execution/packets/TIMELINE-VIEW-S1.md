# TIMELINE-VIEW-S1 · A timeline (Gantt) of any record type, one row per linked record, built in Customize

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48466207240

LIGHT mode (owner, 2026-12-10). Base `origin/main` `506750fd6` + `packet/TIMELINE-VIEW-DESIGN`; branch
`packet/TIMELINE-VIEW-S1`. Design `docs/design-notes/TIMELINE-VIEW.md` §3.1 and the slice-1 row of §6. No migration, no
reader rung (served reader 79), no PostgreSQL shard, no Critical path.

## Claims
1. New member `addTimelineViewRevision` (`timeline-view-revision.ts`): writes the served `calendarResourceRows` layout
   with one `relatedInterval` source; surface `custom_gantt_<uuid>`; revise by predecessor, retire by digest.
2. The body equals the hand-built, PostgreSQL-served "Station schedule" (`dispatch-definition.ts`) exactly (U).
3. Mints nothing: queries, permissions, capabilities, operations, entities, fields and relations are unchanged (U, C1).
4. Rows come only from a single (`manyToOne`, `reference`, query-joinable) link of the bar type itself (U, C2); the
   compiler's `timelineProblem` is the final gate.
5. Screen form **Customize → Add view → Add Timeline view** (one row per, start, finish, facts) and drafter entry
   `addTimelineViewRevision` (targets: links, dates with their kind, facts, existing timelines) draft the same bytes (U).
6. Plain diff sentence: "Adds the timeline “…” to Task: one row per Project, each Task a bar from Start date to
   Finish date (inclusive). … It adds no permissions" (U). Replay on a new base names a retired link (U, upgrade case).
7. The rows member's surface writer is factored out (`writeRowsSurface`) and shared; its bytes are unchanged (its 12
   tests pass).

## Controls (`test/evidence/TIMELINE-VIEW-S1.expected-red.json`, 3)
`timeline-view-s1-mints-nothing`, `-link-owner`, `-retire-digest`.

## Gates
- CI: full green at `96dd22a85` (run 48466207240), first attempt.
- Local: typecheck, `tsc -p tsconfig.build.json`, eslint, prettier clean; `test:unit` 1397/1398 then 1398 after the eval-case exception (gates file 11/11);
  `customization-timeline-view` 9/9 (includes a compile in the isolated worker); controls reproduced locally.

## Test it yourself
1. `node --import tsx --test test/unit/customization-timeline-view.test.ts` (9 tests, about 15 s).
2. `corepack pnpm dev`, open Customize. Add record types **Project** (Name) and **Task** (Name, Start date, Finish
   date); add a link on Task to Project. Publish, then add two projects and three tasks with dates this week.
3. **Customize → Add view**, choose Tasks, **Add Timeline view**. One row per: Project. Start: Start date. Finish:
   Finish date. **Draft timeline**: the preview says one row per Project, each Task a bar. Approve and activate.
4. Open **Tasks → Tasks timeline**: a row per project, each task a bar over its days. Set Days to 31.
5. Or ask the assistant: "Show tasks on a timeline by project." The draft is the same timeline.
6. **Edit … → Draft removal**: the tab goes; the tasks stay.

## Decisions (one line each)
- Rows are every Project the viewer may read, 20 a page by record ID (the served reader; owner question 1-2).
- Two dates default to an inclusive finish; two date and times must end exclusive (refused otherwise).
- The axis is the company's business calendar (the form offers no zone; the drafter keeps a revised view's axis).
- A retired link is checked before the final gate, so replay names the link rather than the surface.
- No real-model eval case added (the scored outcomes are per member; owed with slice 2).

## Owed
- Slice 2 (% done, rung), 3 (dependency block, arrows), 4 (drag), 5 (start page and favourites, migration).
