# OUTSIDE-1-C3 — limits of the public site, and more, order, narrow and search

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-C3` from `packet/OUTSIDE-1-C1` 8ed56e9cd0. Pieces C4 and C3 of `docs/design-notes/OUTSIDE-1-SITE.md`, and the points of the read of C1 and C2. Critical: outside access, company separation, migration.

## FOR THE OWNER, checked against migration `0414` (its number is provisional)
**Everything stays closed.** The login has no password, no installation starts the process, no host is written, and the word `outsideDoor` is stored for no company, seed or demo. Tests alone start the site.
- **No new right for any login, person or role, and no new table.** The visitor's login has the same five functions. One of them, `outside_records`, is stated again with one thing more it can be asked: `asked`, the words of a search and what was chosen. The one without it is gone. The role that reads the records got nothing.
- **Helpers in the database, which no login may run:** `outside_offered` (names in the terms what a field can say), `outside_plan_seeks` (writes into the plan of a door how a view is ordered, narrowed and searched), `outside_searchable`, `outside_narrows`, `outside_told_narrows` (what of it a page is told) and `outside_asked` (turns what was asked into conditions for the reader).
- **Stated again:** `outside_read` (new: the order, the conditions for what was asked, and that "on from a record" means its place of now), `outside_window` (hands on what was asked), `outside_page_now` (tells what can be chosen and searched), `outside_site_now` (asks the door again), `outside_decision_terms` and `outside_said_beside` (the words of a text offered as a choice; what no yes covers).
- **New setting, only for the site's process:** `SITE_PROXY_ADDRESSES`, our own servers in front, which alone may say who asks. No new command.
- **What an owner signs** says now that by which shown fields people order, narrow or search the records needs no other yes, as with the order of the parts: it shows nothing more.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** "Show outside", widened by four choices: in the order of, the last first, people may choose by, people may search. No new block or kind of change. Proved on made-up types.

## Built
- **The read's shoulds 1 to 10.** (1) `site` runs alone under its account and no setting accepts it otherwise: one list, `SERVICES_ALONE`, says so with the reason. `room` of batch 291 has its own check for the same; at the join it becomes one line of that list, and its check goes. (2) A closed list of settings; started by hand the site refuses any other database setting. (3) A last catch, and an error while sending ends that answer alone. (4) Whole words for people outside. (5) The terms name the words of such a choice. (6) `outside_site` asks twice; test and control for it and for `outside_page`. (7) Pictures by their field. (8) The link moves to the first column that is there. (9) `strict-transport-security`, `script-src 'none'`. (10) The site says when others can read a key file; an old key reads until the end of its day.
- **C4, limits.** 120 pages and 600 pictures a minute for an address, 600 and 3,000 for an IPv6 network of 48 bits; four pages and two pictures at once in the database, and one of each in a rush that lasts (more than three seconds of its time, of which half a second comes back each second); 50 wait a second, ten pages of one address among them; 500 connections, 50 of one address; ten seconds to ask, a minute to take an answer; a stop ends in ten seconds; a database that is silent gives "Back shortly". Over it: 429, "Too many at once. Try again in a minute.", the same page for everything. Counts are in memory and gone after their minute.
- **C3.** Order by a shown text, number, amount, day or time; up to four shown choices or yes-or-no fields; a search of up to five words in eighty letters in the shown texts of the record itself; "Show more" with an address of its own purpose. All without script. A value that is left out is treated as an empty one.

## Differs from the design, and why
- "Five addresses use up the last half of a company's figure" and "questions counted by the guest alone" have no control here: they are about sending, questions and guests, for which there is nothing to count before C5, C7 and C8. In their place: one address does not fill the queue of everybody.
- Search and choices are for pages for everyone alone; a view for customers takes an order. The function of customers is not widened, for that would be a right.
- Texts of linked records are not searched. One view of a page is looked further in at a time.
- An index was not made: a search has to read every text, and no single index serves an order that each company chooses (times below).
- The bound for a rush that lasts is not in the design: without it 10,000 calls from a thousand addresses made a staff page take twice as long.
- Time in the database is bound by the visitor's login (two seconds) and by the worker's job, as before; a function cannot shorten the time of the question it runs in.
- Date-times that are built in still say UTC (should 11).

## Open, the owner's: before a real site opens (from the read of C1; none is decided here)
Which domain, neither the staff's nor the contacts', by a rule in code or by a signed line · how long a host that is let go waits, and who says yes to a change of host · whether the yes names the host · that the company's name and look go out without a yes · five minutes for pictures after a door is closed · "shortly" telling that a site is there · password, certificate, account, who runs the process and who is told when it stops · the first storing of `outsideDoor`.

## Ran and passed on the last text (sandbox, Node 22.22.2, PostgreSQL 16)
- **PostgreSQL, 26 files, 237 cases**, at most three at once: all sixteen `outside-*`, two of them new (`outside-more` 7, `outside-more-preview` 4), `application-grants`, `migrations`, `trust-substrate`, `staff-chat-deployed`, `staff-housekeeping`, `staff-housekeeping-work`, `staff-worker-link`, `staff-worker-link-w2`, `staff-worker-wake`, `three-in-one-service`. After most of them only `site-limits.ts` changed (the rush that lasts); the files that start the site and serve its pages ran again after it.
- **The browser** (`outside-site-browser`, installed Chromium, no script allowed): more, a choice and a search by the form alone, at 1,280 and 360 points.
- **Unit and integration files that name a changed file**, 54 files, 715 cases: 713 green at once, two cured and green since (a list of the form's fields; a test of a slow reader that read too early). `site-limits` 12 is new.
- **Architecture suite:** all 55 files. Red as known: three in `dependency-boundaries` and one in `repository-hygiene`, which need a real Docker, and two in `test-lock-observability`, for this sandbox runs as root. Four others were red and are cured: three of `general-blocks` (three words of an address entered under `general`) and the numbers of the shards.
- **Controls, 74, each red for its own reason and back:** the 15 of this packet; 37 of the older pieces whose quoted lines moved to `0414`; 22 whose test or code file changed.
- Both parts of the types, lint whole, prettier of the changed files, the schema snapshot made anew and compared, the application and demo release checks, language coverage, `regen-shared --check`, `check-expected-red.sh` (8,881), new document names, `ci-checkout`.

## Times, middle and 95 of 100, in ms, 5,000 records in one view (target of section 14: the server within 300, six at once)
| | one at a time | six at once |
|---|---|---|
| Database: page, next page | 53 (79), 75 (88) | 98 (134), 112 (153) |
| Database: a search that finds a few, or nothing | 120 (147), 144 (181) | 160 (243), 201 (327) |
| The site: page, next page, search | 144 (194), 164 (214), 200 (248) | 195 (346), 212 (386), 251 (475) |

**The target is met in the middle and not in 95 of 100 with six at once**, on this sandbox of four processors where the test, the site and the database share the machine. Six at once without a pause are a rush that lasts: 301 to 333 in the middle, up to 859.

## Staff beside visitors (the list of machines, the site as a process of its own, 10,000 calls in a minute)
Alone 135 to 140 (164 to 186) ms. Beside calls from one address 142 (180), from a thousand addresses 142 (172): one to three of 100 slower; the design allows ten. Of the calls 120 and 744 were answered, the rest read the sentence. `scripts/dev/measure-outside-site.ts` measures both.

## Not checked, and known
- On a slow machine a rush that lasts can turn away one of six honest visitors for a minute's try again, for nobody waits longer than a second. The figures are to be looked at again on the server of a real site.
- Loading on a slowed phone and a screen reader (C13); a server in front of the site was only played by a header from a named address.
- More than 5,000 records in one view.

## For the joiner
The number of the migration, the shards 867 and 868 (taken on 290 and 291), `SERVICES_ALONE` with `room`, and `value-words.ts` with `form-words.ts`, whose words are whole now: staff's short form stands in `field-value-format.ts`.

## Next
One read by somebody else.
