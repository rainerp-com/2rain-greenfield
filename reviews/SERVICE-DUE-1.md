Verdict: REVISE
bb559b90270542a970b9e875e177102e39ca73de

Third round. Read: the packet's own commits after 3e70da8eb (e5efc5b4e, f70ba901b, 558bf1656, 94260e365, 46fa45488, 0209d0b4a, bb559b902) and what the merge 190a033d5 changed by hand. Run with node: a port by hand of the count and of the write check, against a reference count of my own (below). No database, no test run, no browser.

One defect is left, in one line of B1. B2 and B3 are cured, and nothing went wider than ruled.

## Blocking

**B1, the rest of it. A drop nobody explained, on the very day it was last done, is passed over although the old meter's reading of that day stands beside it.**
`due-again-read.ts`, `fell` in `useSteps`: `n.day > b.last_day OR (n.day = b.last_day AND b.base >= n.last_value)`. The packet's reason is "else both are the new meter's". A third reading of that day can still be the old meter's.
- Stored before the block, no marks: 500 on day 1; on day 10 the machine comes back at 505, gets a new meter in the shop, and the service is finished at 3. The page says "502 since it was last done", with a rule of 250 "Overdue, 252 over", on the day it was serviced. Really 0. The same with a first figure on the plan line (3 on day 10).
- It stays. The next reading, 10 on day 12, is refused as lower than 505, with "say why, or say with New meter that the meter is new". Whoever ticks New meter gets 502 again, and 532 at 40 (really 37), until the next service.
- Written after the block this cannot be stored (the day is refused as one that cannot be told), so the page and the check disagree about the same day.
Direction: too early; too late only with two unspoken meter changes (293 of 710,171 in my model). It is still a wrong figure shown as known, from a drop the readings show plainly, which is what the ruling ("every figure that spans it") was to end.
Fix, one of the two:
- (a) simplest, and what I would take: every unexplained drop on that day counts, `n.day >= b.last_day`. In my model no wrong figure with a visible drop is left. The price: a new meter that began with the service itself reads "not known" until that one record is marked, which works (500, then 3 marked new, then 40: 37).
- (b) narrower: also when any reading of that day is not below `n.last_value` (carry the day's highest value with the drop). It cures the case above. It leaves the service that is itself the drop: 500, a service typed 45 for 545, then 560 reads "515 used", really 15.
Test: the three rows above as stored before the block, then the 10 marked new, then the way out the page and the refusal name (505 to day 9, the 3 marked new: 7 used on day 12). The control `due-unexplained-drop-that-day` follows the new line. Correct the matching point under "Decisions".

## The three of round 2
- **B1:** cured for every drop after the day it was last done, by the day, with a way out that works; both histories of the ruling come out right in my port (537 after marking; "not known" by the day of the 120). Left: the above.
- **B2:** cured. Refused on create and on edit by every way a record is written; an untouched old date is let through; a stored one reads "not known", names the field, also beside a finished job.
- **B3:** cured. The booked record itself and what is about it are both asked, and the first figures and the meters are narrowed by the same term.

## The reference count
Truth: run hours, several meters one after another, the true moment of each reading, several a day; shown: the port. "Visible" = the stored days alone show an unexplained drop since, or on, the day it was last done.
1. 400,000 histories stored without any mark, 400,000 with some marks, 400,000 with typing errors too. With a drop on a LATER day than the one it was last done, no wrong figure was shown as known. Every wrong one with a visible drop has it on that very day.
2. 400,000 histories, the first part stored before the block, the rest written through the check by a truthful person, at most one meter change a day, new meters starting lower: 710,171 figures shown as known, 6,528 of them wrong with a visible drop, all but 293 too high. With fix (b) 459 are left (two unspoken meter changes), with fix (a) none; (a) shows 633,228 as known.
3. Not visible by day, so not the packet's: a new meter that starts above the old one's last, and a change within one day with nothing lower than the day before.

## The other questions
- **The second statement:** same connection, same REPEATABLE READ read-only snapshot, inside the same role, after the same company check, with the same company, day, record and subjects, and only the rules whose lists are all open. The two cannot disagree; the meter's short name comes from one call. More than 20,000 drops give "took too long", in words.
- **The figure in a refusal:** asked with the writer's own rights on the write's own connection, for the list of the type being written, only when something is refused; any error means no figure. The rest of the sentence still tells that a higher reading exists, which it must.
- **After an exchange** the note takes the unit of the live booking, which is the one out now; the test exchanges there and back. By reading only.
- **Older tests and controls:** none weakened. The test of two people at one meter has a fixed order now and still holds both waiting. 35 controls: each text occurs once, each named test exists, each removes what it claims (by reading).

## Not blocking
- Speed: with 300 readings a machine on 10,000 lines 1.4 s became 3.0 s, and the new search alone takes about 1.6 of the 2 s one statement may take: a slower server says "took too long" there. With a new meter on every machine it already does. It is said, never wrong; the record is honest about it.
- "Say there that the meter is new" is also shown where the owner declared no such field. Say it only when there is one.
- The refusal of the first reading below an unmarked change offers "New meter" although the change was earlier. After the fix that is no longer wrong, only one step more.
- Left from round 2 and listed in the record: a unit not known and without a date is not mentioned beside its booking; withheld rules of other types are counted there.
- The generated histories all go through the check, so they never hold a row stored before the block. Let some of them be stored first; that would have found this.

## Join notes (BATCH-260)
- Tried in memory at today's tips. BATCH-259 (abbe3aae9): `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts` (regenerate), `repository-hygiene.test.ts`. FACTS-1: also `customize-screen.ts`, `projections.ts`, `apply/shared.ts`, `change-member.ts`, `targets.ts`, `ai-draft*.ts` and two unit tests. GREEN-TAG-1 and BOOKING-EDGES-1: also `surface-runtime.ts`, `module-runtime-interpreter.ts`, `compiler.ts`, `link-set-dependents.ts`; BOOKING-EDGES-1 `reader-rungs.ts` too. MERGE-RECORDS-1: `composition-root.ts` (two), `app-server.ts`, `plain-refusals.ts`, `surface-runtime.ts`, `composed-application-runtime.ts`, `serving-gateways.ts`.
- Reader 179 is free (163 is UNIT-EXCHANGE-1's, 172 HAPPENED-1's, 174 FACTS-1's, 176 to 178 and 183 to 185 promised). Two features on one number merge without a conflict: list all numbers once after the join. `due-older-runtime-refused` expects "179".
- Shards 266 to 268 are provisional, FACTS-1 has 267 to 275: they clash. 265 is missing here. Pack below 256.
- `module-runtime-interpreter.ts`: `requireMeterReading` stays right after `prepareMutationBody` and before `requirePostingRuleUnlocked`; it needs `grant`. FACTS-1 and HAPPENED-1 merge there without a conflict and keep it (looked at).
- `docgen-capability-executor.ts`: the wait for the open follow-up stays inside the per-record key and before the once-store. A record HAPPENED-1 or GREEN-TAG-1 makes by itself does not pass that button, so a second follow-up can be opened there: decide it.
- GREEN-TAG-1: a Return that opens a check in one transaction meets the meter check inside it; a lower reading refuses the whole Return, in words. Test once with one connection.
- BOOKING-EDGES-1: a move by the customer changes no reading, so the SQL mover needs no meter check. "Overdue unit handed out" belongs to its "warn" rule. Keep `resourceId`, `agreed.end`, `titles` and `slotBinding`.
- **MERGE-RECORDS-1, silent.** A reading or a plan line without stages blocks the merge by name. Finished jobs and closed returns do not: they stay on the duplicate, and its hours are lost to the kept machine. Kept machine: job at 100; duplicate: a closed return at 500. After the merge: "0 used, Not due yet" of 250, really 400. Refuse the merge while the duplicate has a finished follow-up or a reading of a declared meter, or say it in the preview; add the lines to `merge-points-at` and a test. Two customers: only when the meter is declared on the customer.
- `learn-tour.test.ts`: count the buttons again.

## Not verified
Nothing was run on PostgreSQL or in a browser: the PostgreSQL tests, the 35 red controls, the timings, the exchange. My port of the SQL is by hand. No live model, no phone, no full CI, no `check:reachability`.
