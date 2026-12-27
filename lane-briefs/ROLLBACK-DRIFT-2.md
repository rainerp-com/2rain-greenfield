# ROLLBACK-DRIFT-2: after taking a change back, every company can go on

Binding, read first: RULE-ZERO.md, OWNER-RULES-1225.md, CI-RULES-1227.md in this folder; AGENTS.md; ADR-0011; the record docs/execution/packets/ROLLBACK-DRIFT-1.md at a1bc7d4e4 and its review (reviews/ROLLBACK-DRIFT-1.md on origin/claude/review-ROLLBACK-DRIFT-1); FIELD-MEANING-1.md in this folder, only its FAULT, FIRST list, JOB and PROVE (its base, its gates and its money case are out of date).

Branch `packet/ROLLBACK-DRIFT-2` from `origin/packet/BATCH-281`. Critical: the storage checker (`module-storage-materializer.ts`) and what an old value means (money). It must land before the first customer.

## The fault
A company adds a text field to a record type, puts it live and takes the change back. The column stays, as it should. From then on NO change that needs storage can go live, in that company AND in every other company on the same database: "managed catalog is not attributable". It was found and cured on 22 December (ROLLBACK-DRIFT-1, reviewed ACCEPT at a1bc7d4e4) and then never joined, because two additions were owed first. WRITTEN-AT-APPLY-1 met it again today. This lane brings the cure in with the first; the second is mostly on main already (slice 4).

## Slice 1: bring it in
Merge a1bc7d4e4 into your branch. The materializer merges by itself; about a dozen lists, records and evidence files conflict: take BATCH-281's side for generated lists and run `node scripts/regen-shared.mjs`. Do not trust the clean merge: STORAGE-ON-1 and 25 batches landed since. Compare every hunk of a1bc7d4e4 with what stands there now, and run the packet's own tests and controls. Its migration, if any part still brings one, is not needed twice: say what you found.

## Slice 2: D1, the date and time field
The check that ties a date-time field's nine columns together is compared as a set only for live and never-live designs. Build that set from every past plan (`pastSearch`, renamed). Tests: a date-time field on a live type, and a record type with one, each taken back; a link too; then a change of the same company AND one of another company go live.

## Slice 3: a choice or a stage taken back (N4)
Taking back a change that added a choice to a list that was live, or a stage to a lifecycle, still stops every later storage change. Reproduce both first. Cure it by the same principle: a stored plan of a release that was once live explains what it left; real drift stays refused; nothing is dropped, and a live rule is never made wider than the live design says for NEW values. If a saved record still holds the choice taken back, say what the person sees and what may be saved. If this needs more than the checker, push slices 1, 2 and 4 first and write the design in 20 lines.

## Slice 4: what old values mean when a field comes back
The money case is CLOSED on this base: `returnedAmountProblem` (label-key.ts, EXT-FIELDS-1) refuses "Deposit" in USD after a "Deposit" in CAD, in words. Prove with one test that it still refuses after OTHER changes went live in between (which slice 1 makes possible for the first time), also for a whole record type and for line fields. Do not rebuild it.
Open from FIELD-MEANING-1, build only these: (a) the same question for meanings that are no measure: a choice code that returns under another label, a link to another record type, a date that is another date. List what is refused, what takes a fresh identity already, and cure only a silent one. (b) When a field comes back with the same meaning, the review says in one sentence that values typed before return. Meeting point: WRITTEN-AT-APPLY-1 (IDs are pinned, a stored change keeps its bytes): what is decided is stored with the change when it is drafted and never decided again.

## Slice 5: N2, a busy table
A table held for four to five minutes ends an approved go-live for good. Waiting for a busy table must not count as a failure: it stays approved, the page says "Waiting for the database, tried again by itself", and it goes live later. Look first at what GO-LIVE-WAIT-1 and STORAGE-ON-1 already do on this base; if it is cured there, a test says so and nothing is built.

## Not in this lane
No page, no new block, no role, no permission, no dropping of a column or a table, no weaker check: whatever no stored plan explains stays refused. If a migration or a new permission seems needed, stop that slice and write exactly why. Meeting points with WRITTEN-AT-APPLY-1 (`customization-service.ts`, `stored-release-proof.ts`): name them.

## Proof
Red first on the base for each slice, through the Customize service, for two companies. Controls (stock, money, company separation): real drift is still refused; an object of another shape is never taken over; another company's name is never in a message; an old amount never returns under another currency. PostgreSQL in your sandbox: the recipe is in CLOUD-POSTGRES.md if it stands in this folder, else in FIELD-MEANING-1.md ("POSTGRES IN THE SANDBOX", "INSTALLS").

## Ending
Push after each slice. "CODE FINAL", then "BUILT", each in the commit's first line. Record docs/execution/packets/ROLLBACK-DRIFT-2.md, at most 80 lines, with "Blocks that exist near this one" and "Test it yourself". No PR, no workflow dispatch, never main, never force. Never end your turn while something still runs.
