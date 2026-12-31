# OUTSIDE-1-B1 — "Try it": one question of an engine, answered on a page of the company

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-B1` from main `f8fca1f721`. Design: `OUTSIDE-1-SITE.md`, sections 7 and 16 (row B1), `OUTSIDE-1-PRICE.md`, sections 4 and 5 (4b).
**RULE ZERO.** Which blocks make this, and can a company build the same without us? The company's own page (`declareFirstPage`) with one more kind of part. Yes, by hand and by talking. No page of ours, and no shipped code names a type.

## FOR THE OWNER, checked against the schema picture (`db/schema.snapshot.json`: two texts differ, nothing else)
- **No new function, table, login, role, right, grant or setting.**
- Two functions that exist are stated again with one line more (migration `0420`, number provisional): `staff_member_closed_part` and `staff_part_waits` now also keep a page that asks a question closed in the real sign-in.
- **What a person can do with it, once it is opened:** staff choose a thing, how many, from and until, on a page your company made, and read one of three sentences that your company wrote: yes, no, or "ask us". Nothing is saved, held or booked. If your company lets people ask for more than 1, asking for 1, 2, 3 and so on finds how many there are, up to that number; the form and the approver's text say so.
- **What stays closed:** all of it. The word is `asks` of "A page of your own"; no name opens it, and that kind of change waits for its own review anyway. Nothing opens for people outside: the block stands on no page for them, by the list of readers and by the schema.

## What carries it, and what is new
- **Used again:** the page, its form and its script; the count `booking.availability`, through the query gateway as the person who asks; its "first free" for things with working hours; `restsAsker` for rights; `recordChoices` and the reads behind names for what may be chosen; the boxes and the shape of a button's questions (`StepAsk`, moved to `asked-shape.ts`, which both read). Looked at and not enough: the sources of `engine-readers.ts` and the source conditions of 290 list what is saved; none can be given something.
- **The catalogue has a third kind of entry, the QUESTION** (`engine-sources.ts`): what it is given once and for each line, and one yes or no for each line. **One change to the design:** it is an entry of its own and not a source with `given`, so no list, report, file, workflow or record page can ever be offered one, and no reader has to leave it out. All there are stand in `engineQuestions`; a new one is one row. Our only row is "Is it free", for each type that can be booked and has no rule about who may have it.
- **One door for every answer** (`engine-questions.ts`). The page's part in the running release says what is asked, how many at most and in what words; the address says none of that. Each record that is named is read first as this person in this company; one they may not read never reaches the engine and is answered as one that is not there. Lines about one thing are counted together. An engine that gives a number, a name or a reason instead of yes or no is told as "ask us"; which of the three answers it was stands nowhere beside the sentence, not in the page's source either. Of what was typed wrong an engine names the box alone: the sentence there is the catalogue's (`refused` of that ask), and a box there is none of reads "ask us". B2 widens this door for amounts.
- **The part `try`** (staff pages, four on a page): question, heading, three sentences, highest number (1 unless the company says more). Reader rung 309, provisional.
- **"Pages open to people outside"**, an ordinary source over the function the preview reads: for whom, since when, by whom, why not, what is left out. It rests on no new right: whoever works in the company sees the same in the preview.
- **Customize** has one new control for forms, `groups`: the same few boxes several times. Any kind of change can use it.

## Decisions, one line each
- A thing with working hours is asked for one and for at most 31 days, because the read that knows the hours takes no more; else "ask us". A plain count would have said "free" at night.
- A time that has begun or is over reads "ask us" for every thing, by the clock the count itself went by (`asOf`); the booking refuses it too.
- Half a thing, or finer than a pool is counted, reads "ask us", also as two halves on two lines. So does a day beyond the calendar.
- The question rests on the right to read the type as well as to ask what is free: who lacks one of them does not meet it.
- A question that is emptied in the form keeps its place, so the others keep the number they are placed by.
- A kind or pool that nobody ever counted, and a count the engine gave up, read "ask us", not "no".
- The form is an address (GET): it works without a script, and a reload asks again. A question that asks for something private is refused by the catalogue.
- A time the clocks pass twice is the earlier one (ADR-0083).

## Controls (`test/evidence/OUTSIDE-1-B1.expected-red.json`, 11), each red for its own reason and back
`outside-b1-` `bare-number`, `words-of-an-engine`, `which-answer`, `time-begun`, `highest-number`, `lines-of-one-thing`, `record-not-theirs`, `right-to-ask`, `closed-kind`, `closed-set`, `closed-worker`. 21 older evidence files quote the restated text of `0415` and point to `0420` now.

## Test it yourself (in the local demo; the real sign-in keeps it closed)
Customize, "A page of your own", New page: a name, who sees it, under "Question 1" choose "Is it free: …", write your three sentences, place "Question 1", save and activate. Open the page, choose a thing that is booked and one that is not, press "Ask".

## Times, in the sandbox, over HTTP (ten readings each; half under, and the longest)
| Page of the company | Time |
|---|---|
| words only (before: no page could ask) | 60, 69 ms |
| with the form of one question | 68, 74 ms |
| one thing asked | 100, 115 ms |
| ten things asked, the most there can be | 276, 311 ms |

A page that asks nothing makes no read more; the pinned numbers of `own-pages-speed` stand.

## Where this stands: the read at 2f2aa2b362 is answered
Musts 1 to 3 and shoulds 1, 3, 4, 5, 6 and 9 are cured, each with its test; 2, 7 and 8 stand under Limits. Nothing merged, C7 not begun. **Ran on this tree:**
- PostgreSQL, 10 files, at most three at once, green: `try-it` (18), `try-it-count` (5), `try-it-clicks` (2), `own-pages` (20), `own-pages-clicks` (20), `own-pages-talk`, `own-pages-speed`, `first-page`, `booking-availability`, `outside-door` (34).
- Unit and integration: the 72 files that name what changed, with the size of the assistant's first call: 1,200 tests, green. Both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`.
- The 8 controls over the changed files, each red and back. The three `closed-*` were not run again: their lines and files did not change.
- Preflight: 18 of 19 steps green. The one red, `lock-observability`, is two cases that need a folder nobody may write to, and this sandbox works as root; without root's right to pass over file permissions both are green. No file of theirs is touched.
- Not run again: the whole of test/architecture beyond preflight, and the times above.

## What ran at the first CODE FINAL (2f2aa2b362)
- **PostgreSQL, 20 files, each green, at most three at once:** new `try-it` (12), `try-it-clicks` (2, in a browser, once without any script), `try-it-count` (3: with three free and with two, the same answer to the byte); `outside-door` (34, one new), `outside-preview`, `own-pages`, `own-pages-clicks`, `own-pages-talk`, `own-pages-speed`, `first-page`, `booking-availability`, `role-choices`, `approval-steps-closed`, `staff-finished-goods-closed`, `staff-open-kinds`, `staff-open-sets`, `staff-signin`, `application-grants`, `migrations`, `trust-substrate`. `own-pages-talk` was red once beside the controls (15 seconds ran out) and green with two others beside it.
- **Unit, compiler, integration, web:** 145 files that name what changed and all of `test/compiler`, with `try-it` (8), the language coverage and its ledger: green. The compile budget wants an idle machine and is green alone.
- **Architecture, whole:** green but for five cases this sandbox cannot run: the three "matrix ..." in `dependency-boundaries`, "matrix lock and legacy-process waits" in `repository-hygiene` (a real Docker), and "a job whose tests name an older commit" in `ci-checkout` (this clone is shallow).
- Both type projects, eslint and prettier of changed files, document names, `regen-shared --check`, `check-expected-red.sh`; the schema picture made anew: two texts differ; that of a fresh installation came out the same.

## Limits
- **A kind that all companies share and that holds things of one company:** only the shared things are counted, so the page may say no where an order of that company would get one. The ordinary availability list does the same.
- **Clocks and calendars:** an hour the clocks skip or pass twice is settled by the page (ADR-0083) and refused by the booking; and the page reads a time in the company's calendar, the booking in the installation's. No company can have another today; that must change first if one ever can.
- **A hold that ran out and was not swept yet** still counts for things with working hours: "no" until the sweep, while a booking is accepted. An older weakness of the engine.

## Not done, not checked
- Whether a door that closes by a trigger may be told by `engine-facts`: left for a piece of its own, as the design says.
- A thing asked by its name and one of its kind in the same question are two things here; the order's own booking decides under its lock.
- For C6 and C7: `try` needs its own kinds of part for outside; the highest number and the one door are ready, the limits by guest are not here.
- `scripts/check-records.sh` wants older commits than this shallow clone has. The full run is GitHub's.
