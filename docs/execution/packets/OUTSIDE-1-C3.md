# OUTSIDE-1-C3 — limits of the public site, and more, order, narrow and search

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-C3` from `packet/OUTSIDE-1-C1` 8ed56e9cd0. Pieces C4 and C3 of `docs/design-notes/OUTSIDE-1-SITE.md`, and the points of the read of C1 and C2. Critical: outside access, company separation, migration.

## FOR THE OWNER, checked against migration `0414` (its number is provisional)
**Second round, after the read of 04943a5852: no new right, login, function, table or setting.** `outside_plan_seeks` and `outside_read` keep the order of the records under a name of its own, `sorted`; `outside_site_now` says "shortly" while the pages of an open door are written anew.
**Everything stays closed.** The login has no password, no installation starts the process, no host is written, and the word `outsideDoor` is stored for no company, seed or demo. Tests alone start the site.
- **No new right for any login, person or role, and no new table.** The visitor's login has the same five functions. One of them, `outside_records`, is stated again with one thing more it can be asked: `asked`, the words of a search and what was chosen. The one without it is gone. The role that reads the records got nothing.
- **Helpers in the database, which no login may run:** `outside_offered` (names in the terms what a field can say), `outside_plan_seeks` (writes into the plan of a door how a view is ordered, narrowed and searched), `outside_searchable`, `outside_narrows`, `outside_told_narrows` (what of it a page is told) and `outside_asked` (turns what was asked into conditions for the reader).
- **Stated again:** `outside_read` (new: the order, the conditions for what was asked, and that "on from a record" means its place of now), `outside_window` (hands on what was asked), `outside_page_now` (tells what can be chosen and searched), `outside_site_now` (asks the door again), `outside_decision_terms` and `outside_said_beside` (the words of a text offered as a choice; what no yes covers).
- **New setting, only for the site's process:** `SITE_PROXY_ADDRESSES`, our own servers in front, which alone may say who asks. No new command.
- **What an owner signs** says now that by which shown fields people order, narrow or search the records needs no other yes, as with the order of the parts: it shows nothing more.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** "Show outside", widened by four choices: in the order of, the last first, people may choose by, people may search. No new block or kind of change. Proved on made-up types.

## Built
- **The read's shoulds 1 to 10.** (1) `site` runs alone under its account and no setting accepts it otherwise: one list, `SERVICES_ALONE`, says so with the reason. `room` of batch 291 has its own check for the same; at the join it becomes one line of that list, and its check goes. (2) A closed list of settings; started by hand the site refuses any other database setting. (3) A last catch, and an error while sending ends that answer alone. (4) Whole words for people outside. (5) The terms name the words of such a choice. (6) `outside_site` asks twice; test and control for it and for `outside_page`. (7) Pictures by their field. (8) The link moves to the first column that is there. (9) `strict-transport-security`, `script-src 'none'`. (10) The site says when others can read a key file; an old key reads until the end of its day.
- **The read of this packet.** Must 1: with an order of the records the fields stand in the order of the design, those of linked records among them, on the site as in the preview. Must 2: a free place goes in turn: an address with nothing else running or waiting comes first, then whose network and whose address used the database least in this minute, then who came first; out of a full queue goes the last of the network and address with the most in it. Whoever comes waits three seconds, and all questions of one answer share two seconds, which the database itself keeps. Shoulds 1 to 4: "shortly" between two designs; the longest address (19,738 letters) is worked out from the limits of names, choices and search, and fits the header; staff measured beside searches; the words after the question mark in the runbook. Should 5 is the joiner's.
- **C4, limits.** 120 pages and 600 pictures a minute for an address, 600 and 3,000 for an IPv6 network of 48 bits; four pages and two pictures at once in the database, and one of each in a rush that lasts (more than three seconds of its time, of which half a second comes back each second); 50 wait three seconds, ten pages of one address among them; 500 connections, 50 of one address; ten seconds to ask, a minute to take an answer; a stop ends in ten seconds; a database that is silent gives "Back shortly". Over it: 429, "Too many at once. Try again in a minute.", the same page for everything. Counts are in memory and gone after their minute.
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

## Ran and passed on the last text of the second round (sandbox, Node 22.22.2, PostgreSQL 16)
- **PostgreSQL, 18 files**, at most three at once: all sixteen `outside-*` (the browser with the installed Chromium among them), `application-grants`, `migrations`. The others of the first round (`trust-substrate`, `staff-*`, `three-in-one-service`) touch nothing that changed and did not run again.
- **Unit:** seven files that name a changed file.
- **Architecture suite:** all 55 files. Red as known: three in `dependency-boundaries` and one in `repository-hygiene`, which need a real Docker, and two in `test-lock-observability`, for this sandbox runs as root. One other was red and is cured: `run-commit-check` counts the single questions that a file sends to a pool, now two in `site-main.ts` and not three, for the questions of an answer stand on a connection of their own.
- **Beside a rush that lasts** (`site-limits`, the clock of the test, two minutes each): one address and one network that ask all they may, evenly or all at once, pages and pictures, of 0.2 and of 2 seconds: whoever asks once in two seconds got 60 of 60 in all sixteen cases, with one question of each kind at a time. By who came first they do not.
- **Controls, 27, each red for its own reason and back:** the 17 of this packet but `c3-ordered-by-a-field-not-shown` and `c3-site-beside-another-service`, whose files did not change; new are `c3-order-of-records-over-fields` and `c4-whoever-came-first`; and the twelve of C1 on the site.
- Both parts of the types, lint whole, prettier, the schema snapshot made anew, the application and demo release checks, language coverage, `regen-shared --check`, `check-expected-red.sh` (8,883), new document names.

## Times, middle and 95 of 100, in ms, 5,000 records in one view (target of section 14: the server within 300, six at once)
| | one at a time | six at once | six at once without a pause |
|---|---|---|---|
| Database: page, next page | 34 (39), 31 (45) | 48 (65), 54 (73) | |
| Database: a search that finds a few, or nothing | 51 (72), 76 (93) | 85 (128), 97 (140) | |
| The site: page, next page, search | 77 (92), 72 (93), 114 (129) | 101 (172), 108 (182), 131 (238) | 94 (232), 102 (277), 126 (366) |

Two seconds of quiet stand between the sixes of the middle column; without a pause they are a rush that lasts, and that is the figure for section 14: **met for a page and a next page, missed for a search.** This machine is faster than the one of the first round, so the two rounds cannot be compared, and what the new turn costs or gains is not shown by them. It is to be proved on the server of a real site (C13).

## Staff beside visitors (the list of machines, the site as a process of its own, 10,000 calls a minute, 30 seconds each)
Alone 71 to 76 (86 to 92) ms. Beside calls for the first page from one address 73 (90), from a thousand 76 (97); **beside searches over 5,000 records from a thousand addresses 73 (86).** The design allows a tenth more; the largest is 8 of 100 over the quickest run alone. Answered were 120, 723 and 294 of 5,000. `scripts/dev/measure-outside-site.ts` measures both.

## Not checked, and known
- An IPv4 address is its own network, so many IPv4 addresses of one owner count as many visitors; thousands of addresses are for the server in front.
- An address that asks for several pictures of a page at once gets them one after the other behind those who have none, in a rush.
- A page or a list (not the site itself) asked for in the moment a design is written anew is still "not here" once.
- Loading on a slowed phone and a screen reader (C13); a server in front of the site was only played by a header from a named address.
- More than 5,000 records in one view.

## For the joiner
The number of the migration, the shards 867 and 868 (taken on 290 and 291), `SERVICES_ALONE` with `room`, and `value-words.ts` with `form-words.ts`, whose words are whole now: staff's short form stands in `field-value-format.ts`.

## Next
One read by somebody else.
