# BATCH-263 — one count of a line, who has what now, holds without the built-in orders, a clock on a line

Status: IN PROGRESS (four of five pieces joined; the lane's gates are running)
CI tier: pending full
Branch `packet/BATCH-263` from `origin/packet/BATCH-262` `4b62de237`, merged again at `813d56cfa` (its join review done, code final). Integrator lane: no new feature. Critical by content: money (what is billed), holds of stock, who may finish a record, one lock.

## Merges, each its own commit
1. QUANTITY-1 `4fd134554`, then `b315ac1d0` and `260fbb509` (record and shards only). 2. HAS-NOW-1 `e35be22e0`, then `4b4ce6c36` (record). 3. HOLDS-HOME-1 `6085ece26`, then `203fe36ec`. 4. LINE-HOST-1 `25145c90f`, then `09455879e`. **5. STEPS-2 is not joined:** no JOIN NOW line stood when this record was written; its review round 1 is open.

## Numbers
- **Migrations.** 0269 record_has_now (0263 in its lane; its copies of 0261 and 0262 are 262's 0263 and 0264 and went), 0270 holds_without_order_link (0263, then 0269 in its lane), 0271 line_clock_locks_record (new here: `time_apply` of 0256 whole with one block). `db/schema.snapshot.json` made anew on 271; its only order that differs in the sandbox, `attest_booking_approval`, stands as the test image sorts it. Next free: 0272.
- **Readers.** One new: LINE_TIME_TOTAL_QUERY **192**. All of the tree from 140 on listed once: 140 to 163, 165, 172 to 175, 179 to 192, each held by one name. What joins later takes 193 or higher, in every family.
- **Shards.** 685 files in 301 shards. 305 made one evidence download hold 33 (its limit is 32), so four light shards were emptied into others; no shard of several files is above 480 s. New files: `has-now` 277, `has-now-finish` and `-money` 276, `has-now-lists` 301, `holds-equal-figures` 286, `-ordered-for-removed` 252, `-without-shipment` 236, `line-account` and `-advice` 286, `-cases` 159, `line-host` 300, `-automation` 301, `-clicks` 146, `three-in-one-line-hours` 144.
- Tables 330, CLASSIFIED 1815.

## Built here, because no piece has both sides
- **(a) A clock on a line counts on its record.** Close, and an action with the rule "nobody is clocked in", are refused and say on which line. Of lines no number of people is told: their time is a right of its own.
- **(b) HAS-NOW-1 beside STEPS-1.** A Return that also moves the job is named as the way back when the job stands where it can be moved (or was moved already); with no job named it is not. A step that may stay undone hides nothing. A slip, a bill or a booking step beside it may refuse, so nothing is promised then: that finish is silent (listed). One press that gives back, moves the job, stops the person's own clock and closes works; somebody else's clock still counts.
- **(d) STEPS-1's clock on a line** works from the line's own action and from another record that links to the line, both on PostgreSQL. **(e)** A record a step opened lets go of its unit when it finishes, and what an end hands on to the record it opens is not asked back. **(c)** waits for STEPS-2.

## Binding notes, answered
- **QUANTITY-1.** `suppliedClaims` is the sixth argument in both readers; `slip` and `revision` both stand in the page's SQL. STEPS-1's edits in `line-stock-hold.ts` and `block-pairs.ts` stand beside it.
- **HAS-NOW-1.** 1 numbers above. 2, 3, 4, 5 are (b), (e) and the clock above; also the reviewer's narrower silent finish (a unit already back that stands elsewhere) is cured. 6 `clocksStopped` reads `hasNow`: lines count, a forgotten clock or one of a closed account stops nothing. 7 the random test runs again with lists of up to three steps, both directions. Of two ways back the shorter is named. `parts` are left out for bookings only.
- **HOLDS-HOME-1.** 0270 with its control, comments, record, snapshot. The exit list has the one new step on the cost wire; the three rental steps are no wire and are not on it (the right is named by its ID). Its own lane had put them on the list: not taken over. One assertion that could not fail now can; the list says that one wire stops all, and what is left without both modules compiles.
- **LINE-HOST-1.** 1 the untrue sentence is gone and its test turned round. 2 the dead button: a read inside an action's write is no snapshot, so clocked hours are left out there as for a person who may not see them. Cured where every read passes, so the packet's own exception in the clock went. Tested on records that show hours: a slip, a made record, a bill, clocking in and out, in a list and by themselves; the stock and booking buttons are not steps of a list yet. 3, 4 tests and controls; the race is 0271 (the packet's race test asserted the old way and was changed). Clocking out takes no new lock. 5 NOT offered on records whose people clock only on lines (owner, 23 December): open. 6 merged.
- **From 262's join review.** No new outcome word and no new way to open a record came in.

## Found at the join
- **FACTS-1 beside HAS-NOW-1:** a finishing action with the owner's clock rule told everybody how many people are clocked in. Such an action now leaves the clocks to the rule. The test of a clock on a closed job clocks in after the close, because a job no longer closes with a running clock.
- **In batch 262 already:** the test E10b looked for a readable column name and could never pass; two billing unit files could not load alone (a constant read while two files import each other); two unit files stood in two CI parts. All cured here.
- **The general rule (nothing stricter for a recorded change), each piece looked at:** no compile check became stricter. QUANTITY-1 reads only; HAS-NOW-1 refuses at the press; HOLDS-HOME-1 accepts more; LINE-HOST-1 allows clocks and a total refused before, and its refusals existed with other words.
