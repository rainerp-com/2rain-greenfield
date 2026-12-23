Verdict: ACCEPT
25145c90f001458b205c139b0327513c0b51fb91

Round 2. Round 1 is kept as LINE-HOST-1.r1.md. I read 9ad415e43 in full; the tip then moved to 25145c90f, which changes only two test files and one line of the record. The branch holds batch 262 at 4b62de237. Batch 263 was read at dc09fbed5.

In short: both blocking defects are cured, the join with 262 lost nothing, and I found no new blocking defect in this packet. Batch 263 must still do four things before it goes out; two of them turn nothing red by themselves (1 and 2 below).

## Blocking defects

None in this packet.

## Round 1, point by point

- B1a cured. `lineHours` asks the binder's own list (`directlyWrittenEntityIds`). I went through every line type of the three-in-one company: the work lines and the sales order lines can be added up and the offer binds; supplier bills, customer invoices, credit notes and both slips say "cannot be added up" and offer nothing. All of these lines have a page of their own and stand in a table on their record, so "People open one line ... from its ..." is true there.
- B1b cured. "Shows" is said only when the total stands on the page or in the list. A total that stands nowhere is named, with the form that places it; that form lists it and placing it works. The same when clock and total go live together. No second total is drafted.
- S1 cured (typed "Actual hours", then "Clocked hours", and so on). S2 cured in the three forms. S4 cured: tried with other totals at 1, 50, 200, 2000, 5000 and 10000 lines; the offer binds each time.
- S3 cured, for the log too. No recorded live design is refused anew: the compiler refused the same types before, with the same list, whichever came first. Only the words are new.
- S5 done on the line's page and in the record's form, without a figure for a person who may not see the time. S7 has a PostgreSQL test. S6 and S8 done.
- Controls: 11. Each original occurs once, each kill is a full existing title, each expected text is in its test once. All 635 older mutations on the files this branch changes still match once.

## The join with batch 262

- J1: reader 192 is above every number in 262 and in 263 (highest 191). STEPS-2 also uses 191, which clashes with 262's own 191; that is STEPS-2's to change.
- J2: on this branch "only when nobody is clocked in" still does not see a clock on a line. It is no longer silent: the owner and the approver read "A rule that waits until nobody is clocked in on the Job does not see people clocked in on its Tasks yet", whether the rule or the clock came first.
- The repair in the provider's `time-clock.ts` is right. Inside a list of steps the clock no longer reads its record back, because that read needs a snapshot of its own. The write, the refusal and the clock's answer are unchanged, and a clock pressed by itself still reads back.

## Small points

- R1. `hoursAddedOn` (surface-composition.ts) does not look at a total's filter. With only a filtered total ("Hours on welding tasks"), the person who removes a painting task reads that the Job "no longer adds them up", though it never did. Skip totals with a filter or a window.
- R2. The refusal page for a second total says "Once this change is live", though everything is live already.
- R3. When the clock was first and somebody then lets others count the quantities, the refusal is about the clock ("People cannot clock in on ... yet"). Add that Time entries stand in the way of the count.
- R4. The removal words appear on the page and in the form only; a removal through the assistant does not say them. List it.
- R5. The repair in `time-clock.ts` has a browser test but no control. Add one (always read back = "Start" is refused).

## What batch 263 must still do

1. Take the sentence `notAsked` away. Since dc09fbed5 the wait and Close do see clocks on lines, so "does not see people clocked in on its Tasks yet" becomes untrue in the join. Git joins it without a conflict (guard-move.ts, line-hours.ts), and `line-host.test.ts` asserts the old sentence, so nothing turns red. Say instead that the rule also waits for people clocked in on the lines, and change that test.
2. Cure the read-back in the other engine buttons, or refuse such a list when it is saved. `docgen-bill`, `docgen-time`, `docgen-collect`, `docgen-capability-executor`, `inventory-posting-capability-executor` and `booking-capability-executor` still read their record back inside the list. Example: "Done" on a Job bills its lines in one press and works. The owner accepts "Hours of its lines". From then on every press of "Done" is refused and undone, with words that do not name the cause. It is loud and loses nothing, but the button is dead. The fault is 262's, for any total of clocked time; this packet's offer makes it likely. One red test first: a list with a bill step on a job that shows hours; then the same one-line cure as for the clock. Read, not run.
3. A PostgreSQL test and a control that Close, and a move with the rule, are refused while somebody is clocked in on a line, and pass after Clock out; also with the line archived. So far 263 has only a unit test of the words.
4. The race. A clock-in on a line locks the line only. Close can therefore read "nobody" while a clock-in on a line commits beside it, and the job ends closed with a running clock. The packet's own race test asserts exactly this (both kept), and stays green. Either take the record too, in the order of ADR-0094 point 9 (line first, then record), or write it down as accepted: the clock can always be stopped and its hours count.

Smaller for 263:
- The rule can be set only on a type with a clock of its own (`isClockedType`). A Job whose people clock only on its lines cannot have it; offer it there too.
- The number of people is told to whoever may read the time of the RECORD; the time of its lines is a right of its own. Tell the number only to a person who has both.
- Shards 300, 301 and 303 are taken in 263: take 304 or higher and run regen-shared. Text conflicts are only in ci.yml, package.json, expected-red-live-target.test.ts and reachability-producers.ts.
- Read by hand after the join: render.ts, ai-draft.ts, component-registry.ts, surface-runtime.ts, module-runtime-interpreter.ts, block-pairs.ts (counts) and three-in-one-setup.ts.
- A line as the target of a step over a link: one test, or refuse it.
- QUANTITY-1 and HAS-NOW-1 have newer tips than the ones in 263; look once more when they are merged.

## Not verified

No PostgreSQL, browser, gate or red run by me; the record still has its gates open. Run and green: line-hours-words (6), line-host (8) and time-clock-customize (13 of 14; the one failure is the isolated compile, which my copied folder cannot start). The unit tests bind the totals, they do not compile the whole three-in-one company with each clock. Stored older releases were judged by reading. The new line of the record "a record with live lines cannot be archived" was not checked.
