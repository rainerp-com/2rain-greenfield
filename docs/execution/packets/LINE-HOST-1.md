# LINE-HOST-1 — people clock in and keep a log on one line of a record, and the record shows the hours of its lines

Status: PARTIAL (built on 261; 262 to be merged)
CI tier: pending full
Branch `packet/LINE-HOST-1` from `packet/BATCH-261` b6ec2c682. Critical by subject (hours that go missing are money not billed). No migration, permission kind, role, grant, Customize change kind, AI exception or dependency. Query reader 192 (provisional: above 191, the highest of any family). PostgreSQL shards of its own (provisional).

## Start
- **Exists:** a line has its own company, page, one-record read and rights (`apply/line-table.ts`). The clock and the log read only the type they are given (`0256`, `0134`). A total of clocked time and a total of those totals add seconds, round once and are Hidden as a whole (TIME-TOTALS-1).
- **Found by clicking, before anything was built:** no way led to a line. The table of lines printed text and no link at all (a table with a clock, booking or stock on its record), or only "Select" (a plain one). The page, opened by its address, worked: the clock, the log and "Hold Tool" were on it, its heading was the line's number, and nothing led back to the record.
- **Missing:** the way in, two `isLine` refusals, one sentence in `line-totals.ts`.
- **Slice:** (a) the way in, (b) one host question, (c) the hours of the lines. (d) waits for batch 262 and HAS-NOW-1.

## Claims
1. **"Open line".** Every row of an owner-built line table opens the line's own page, and that page leads back to its record by name. The page makes both links from the stored relation: no stored design changes. The link shows only when the page is read under the same right as the list that showed the row; the record is named only to a person who may read it. A booking on a line can now be reached.
2. **One question.** `blockHost(definition, entityId)` (`canonical-model/block-host.ts`) says what a block needs and who the parent is, from the stored relation, never from a name. The clock and the log ask it; their two copies are gone. `addTimeEntries` and `addWorkLog` take a line as they take a record.
3. **Hours of the lines.** A total of clocked time over the lines is allowed, and no other total of totals over lines. It uses the reader and the SQL that exist: seconds added, rounded once, each entry by the type it was clocked on.
4. **Hidden, never smaller.** Without the right to the lines' time, without the right to read the lines, or with a line of another company, the total and every sum that reads it are withheld.
5. **Customize says it.** Beside a new clock on lines, and to the approver: the hours are not shown on the record yet, an automation on the record does not hear these clocks (one on the lines does), and the time has no pay rate and is not billed. "Hours of its lines" is offered until the record shows them; it is never added by itself.
6. **Refused in words, whichever came first:** pay rates and billing of time on a line. The billing form says why these lines are not in it; so does the approver's text when a record with clocked lines starts to bill its time or gets pay rates.
7. **Nobody is locked in.** Clocking out works on an archived line of an archived record.

## Decisions
- The link reads "Open line", not "Open": the three-in-one journey stopped at a purchase order whose own action is called Open, with two controls of one name.
- The note beside the total says "removed lines are not counted": a line taken off the record leaves its total, as a linked record does today. Its entries are kept.
- The top bar and "My time" call a record by its declared name field; a line was called by its number.
- "Merge duplicate" is not shown on a line's page: the merge refuses a line anyway ("a line belongs to its record").
- The assistant: `addTimeEntries` and `addWorkLog` stay two of the six frozen exceptions, for lines as for records that exist. It is told which lines are clocked and can draft their total (`addDerivedValue`).
- Locks: the clock locks the line only. Close and a clock-in on a line at one moment (two connections, the clock-in held at its server clock): neither waits, both are kept, and it reads as a clock-in after the close.
- Edited outside the topic, small: `surface-composition.ts` (the row link, one heading, one note), `component-registry.ts` (trail, merge link), `document-generation.ts` (one sentence), `time-clock.ts` of the provider (names).

## Left, listed
- **(d)** `record_has_now` with a clock on a line, the words that name the line, and `clocksStopped`: HAS-NOW-1 and batch 262 are not in this base. Until then a record with a lifecycle closes while somebody is clocked in on a line, as it does today for its own clock.
- STEPS-1's "Clock in" and "Clock out" for a line: decided at that merge.
- The record's Time LIST with the entries of its lines; costs, approval and prices on a line; a line as the target of a linked step; an automation on the record that hears its lines' clocks.
- Lines the server writes itself (invoice lines, slip lines) take a clock, but the total over them is refused in words, as any total there. Lines that count others refuse the clock, as today.
- Merging two records leaves the duplicate's lines, and so their hours, with the duplicate, as before.
