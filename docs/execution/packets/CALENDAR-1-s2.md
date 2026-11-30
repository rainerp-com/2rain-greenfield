# CALENDAR-1 slice 2 · Calendar

Built on `packet/CALENDAR-1-s2`. Surface reader 75 follows the reader at `55b430f36` (surface reader 74).
- **Rule change (UX grammar):** the closed archetype set grows from seven to eight with Calendar (slots title, savedViews, dateNavigator, calendarEntries; compact = date-grouped agenda). Reason: ADR-0086 slice 2 ships the Calendar archetype and requires the grammar pin to change in the same commit as its renderer. Applied by the lane lead to .agents/skills/ux-grammar/SKILL.md (Codex cannot write .agents).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46469200144
PR: #172 https://github.com/rainerp-com/2rain-greenfield/pull/172

- A tenant can compose a read-only Calendar over any governed record collection whose query selects its title, time source and up to three facts and supports its scope, filtering, ordering and paging.
- Customize → Add view → Calendar and AI drafts share versioned choices, a plain diff, preview, predecessors, retirement and structural replay.
- Day, Monday-start week and month show half-open windows, full endpoints, Unscheduled records, interval diagnostics and a 390 px agenda. The assistant reads the same authorized page.
- Pages stop at 42 civil days and 100 entries. Captured appointments use their verified index. Ordinary points and pairs use a bounded scan that marks incomplete days.
- One source per view. CUSTOMIZE-5 supplies typed timestamp points. Typed date-only intervals await its interval member. Booking awaits its authorized owner-collection query. No migration.
- Test it yourself by adding a Calendar on Locations → Status changed, choosing Vancouver, drafting, approving and activating. Switch periods and open Unscheduled on a phone.
- Absence paging and the prior-reader check passed. Two grammar gates reported the protected pin. Assistant coverage, language coverage and other selected architecture checks passed. [Initial PostgreSQL](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46301040589) · [Grammar conformance](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46300964773) · [Grammar skill and assistant](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46301455298)
- Three runs reproduced the typed-field compiler refusal. The fix admits the pinned Calendar point and display positions. [Typed appointment](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46302267883) · [Location](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46302503206) · [Company axis](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46302797779)
- Architecture and integration passed after the fix. The served PostgreSQL test passed after it asserted Location’s declared Code title and selected Name fact, including both DST paths and the continuation budget. [Architecture and integration](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46302908798) · [Final PostgreSQL](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46303471926)
- Before first tenant, run full CI including the script-off compact browser journey and measure launch-shape timing.
- Fix round: review finding 1 (continuation marks) and fail-closed company scope. The grammar checker now recognizes both Calendar slots in the plan. Ordinary date sources still apply the 513-row ceiling before window filtering.
- Full-run fixes: Moved CivilCalendar from domain billing to the shared canonical model so runtime and billing use the same ADR-0083 A1 resolver. The draft gate pins Calendar conflicts as repairable, and F08 scores a new Locations calendar on its source field and zone.
- The continuation test reads page 2 as the principal who fetched page 1, because the cursor is principal-bound.
- Moved the Calendar test to PostgreSQL shard 31 after main added taxed posting to shard 38. Shard 31 totals 325 seconds against its 480-second budget.
