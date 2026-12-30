Verdict: REVISE
04943a585263cf88798c1df66ca3770eaa0b370d

Read with git only: `git diff 8ed56e9cd0..04943a5852`, the record, the order, and sections 5, 14, 16 and 17 of the design. Nothing was run by this reader; what is said about tests, controls and times comes from reading them. Two musts, both small. Nothing that is hidden goes out, and everything stays closed.

## Musts

### 1. The order of the records takes the place of the order of the fields
- **Place:** `db/migrations/0414_outside_more.sql:118`, with lines 201, 203, 219 and 230. The plan of a view already has a key `order` since the migration of the lines (`0412_outside_customer.sql:300`): the place of each part among the fields. `outside_plan_seeks` writes "in the order of" under the same key, so the older one is gone. Line 230 then finds no place and puts all own fields first and all fields of linked records behind them.
- **Harm, an example:** a view shows "Machine, name" (through a link), "Day" and "Remark", in this order. The company adds "in the order of Day". From then on the site shows Day, Remark, Machine: another heading over each record, another word that carries the link, other columns. The preview still shows the order that was chosen. So the owner sees one page and strangers another, against the order ("preview and site stay the same, letter by letter"). It happens for customers' views too. No value goes out that was not signed.
- **Cure:** a name of its own for the new key, for example `sorted`, in the trigger and in the three places of `outside_read`. No other key of the plan is used twice; I compared them all.
- **Test:** in `outside-more-preview.test.ts` and `outside-more.test.ts` a view with a field of a linked record before and between its own, once without and once with an order, up and down: the fields stand in the order of the design, the same in both. No test today has a linked field and an order in one view, which is why all are green. One control puts the old key back.

### 2. While a rush lasts, the one place must go round
- **Place:** `apps/api/src/site-limits.ts:77-84` and `118-145`.
- **Harm, by arithmetic:** in a rush that lasts, pages get one place. By the record a page takes about 0.15 to 0.2 seconds, so that place gives 300 to 400 pages a minute for everybody. One network may ask for 600, and one address may have ten questions standing in a queue that goes by who came first, while everybody else is sent away after one second. A page of many lists can hold the place longer than that second by itself (`site-http.ts:77`: two seconds, and then the last question). So the allowance of a single visitor is larger than what is left for all, and the others read "Too many at once". The design asks for the opposite (section 17, "One visitor shuts the shop for all": C4), and the control that is there proves it only for the time before the rush lasts. The rule that protects the staff is right and stays.
- **Cure:** when there is a place, it goes in turn: first to a network and an address that had none lately, or that used the least time of the database in this minute, and only then to one that has more waiting. An address that already has a question running or waiting stands behind every address that has none. Whoever comes new waits longer than the longest question can take, for example three seconds, or one place is kept for addresses that have nothing running. The time of one page stays under the two seconds of the design, all its questions together. For pictures the same.
- **Test:** with the clock of the test, a rush that lasts, one address and then one network that ask all they may, with pages of 0.2 seconds and with one of two seconds; beside them another address asks once in two seconds: it gets its page every time, or at least nine times of ten. The number of questions at once stays one of each kind. One control gives the places again by who came first.
- **Not asked:** protection against thousands of addresses. That is the work of a server in front, as section 5 says.

## Shoulds

1. **Between two designs the site is "not here" for a moment.** `0414:104-107`: when the plan was written anew between the two askings and the door is open, the answer is `none`, and an open site says 404. Say `shortly` there, or ask once more.
2. **The longest address.** `site-http.ts:79`: over 4,000 letters everything that was asked is dropped without a word. Four choices, eighty letters of a search and an address to go on from can come near it in scripts whose letters take nine signs each. Work the number out from the limits of labels and options, or say that it was too long.
3. **The staff beside the hardest questions.** `measure-outside-site.ts` calls the first page of a small shop. Measure once more beside searches over 5,000 records from many addresses. The bound of one place makes a good result likely; it is the case the bound was made for.
4. **The words of a search stand in the address.** The runbook asks that a server in front writes no addresses of visitors that are not needed. Add the words after the question mark.
5. **The notice "no staff worker".** `staff site` alone prints it, though it says nothing to whoever runs the site. Batch 291 leaves it out for `room`; take both from `SERVICES_ALONE`.

## 1. The points of the last read, by number

- **Shoulds.** 1 done: `site` alone, no setting accepts it, with test and control. 2 done: closed list of twelve settings, and a refusal when started by hand beside another database setting. 3 done: an error while sending ends that answer alone. 4 done: whole words outside, short form for staff kept. 5 done: the terms name the words, on lines and through links too. 6 done: `outside_site` asks twice; both second askings are tried with a door that closes in that very moment, each with a control. 7 done: pictures by their field, gaps kept. 8 done: the link moves to the first column that is there. 9 done. 10 done: said at the start, and the last day counts whole. 11 stays, as ordered.
- **Conditions for C3.** `outside_read` stands whole; line by line with 0413 only the order, the asked conditions, "on from" and the numbering of rows are new. Its owner, bounds of 24 and 100, `says` and the kept places are there, but see must 1. "Next page" is a purpose of its own; an address of a record is none, and the other way round, with test and control. Order and narrowing work only on what goes out. `alone` is unchanged, and the preview draws by the same file.
- **Conditions for C4.** Connections, slow asking, slow taking, a silent database and a stop have their bounds and tests. The host goes on unchanged and nothing is kept in front: in the runbook. Fairness: must 2.

## 2. The address of a visitor, and the limits

- **It cannot be written by a visitor.** It is that of the connection. Only when that is one of our own servers, named by address in the settings, `X-Real-IP` counts; twice, empty or no address gives "shortly" and one word for whoever runs it. `X-Forwarded-For` and `Forwarded` are never read. The staff's sign-in uses the same function now, with the same refusals as before.
- An IPv6 house counts as one, and its network of 48 bits beside it. An IPv4 address written as IPv6 is the same one.
- The counts are in memory, end with their minute, and are bounded to 50,000. No address goes to a log or a table. A refused question is not counted against the neighbours.
- The place is given back before the answer is sent, so slow reading holds no question of the database. Whoever went away while waiting is not read for.
- 500 connections, 50 of one address, 150 of one network of 48 bits: a few networks together can use them up. This belongs to the server in front; see the conditions.
- **The sentence** is the same page, status and size for every address, host and method, and does not name the company. It tells that the site is busy, and nothing else.

## 3. Search, order, narrow and more

- **Left-out values.** A text like an ID, an amount without a readable currency, a time without its hour, a choice that nobody signed: each is nothing for order and search, by the same conditions by which it is left out, and stands with the empty ones at the end, by the number of the record. The test changes those values and compares every page, every find and every "more" letter by letter. Good.
- **Fields not shown:** not in the plan, so not offered, found or ordered by. A field that waits for a yes drops out of all three until it is signed. A name that is not offered is not looked at; a word that nobody signed finds nothing.
- **A hidden record between two pages,** one of another view or company, one that never was, a changed address: one answer, "This list has changed", from the beginning. "On from" is the record's place of now, asked in the same moment as the list.
- **Counts and messages:** never a number, only "Show more", worked out over shown records. "Nothing fits" is said by what was asked alone.
- **Prices:** only stored fields that are shown to everyone; none differs by person. Customers get an order and neither search nor choices.
- **Words:** 80 letters and five words, bounded in the site and again in the database. A letter is a letter: no wildcards, no pattern. Everything asked reaches the statement as a value or by a name that the plan knows. Odd shapes of the question do no harm.
- **Time:** every condition on what is hidden costs less than the search and has no error of its own. Time tells roughly how much there is, as before, and nothing of a value.
- **Bounds:** two seconds by the login, 25 rows read at the end, one place at a time in a rush that lasts. A search has to read every shown text; no index would help, and none was made.
- **Staff in the preview** who do not see a field: not ordered, offered or found by it, and the band says so.

## 4. Functions, rights, closed

- Against the snapshot: six new functions in `north_star_internal`, all of the installer alone, none with its owner's rights: `outside_offered`, `outside_plan_seeks`, `outside_searchable`, `outside_narrows`, `outside_told_narrows`, `outside_asked`. One new trigger, `outside_plan_seeks`, which runs after the two older ones. Stated again: `outside_read` (owner unchanged), `outside_window`, `outside_records`, `outside_page_now`, `outside_site_now`, `outside_decision_terms`, `outside_said_beside`. The older forms of the first three are dropped, so none stays beside the new one.
- `outside_records` takes one thing more and is given to the visitor's login alone, as before. No new login, table, column, command or lock. The record says the same; it is right.
- One new setting, `SITE_PROXY_ADDRESSES`, in the list, the runbook and the refusal of what is no address.
- **Closed:** no password, no host, no `outsideDoor` stored, nothing in installer, compose, demo or seed.

## 5. The times

- **Fairly told, and not met.** The record says that the target (300 ms in 95 of 100, six at once) is missed: 346 for a page, 386 for a next one, 475 for a search. It also says that quiet of two seconds stands between the sixes, and gives the figures without it: 301 to 333 in the middle, up to 859.
- The quiet is right for measuring the program and hides nothing, for both figures stand there. But "six at once" of section 14 means six people who go on. With six who go on the site is in its lasting rush, so the figure for section 14 is the one without quiet. It has to be proved on the server of a real site, in C13, with must 2 cured: the longer wait changes it.
- `outside-site.test.ts` measures eighteen calls for its "95 of 100": that is the slowest of them. It asserts nothing by it; read it as a hint.
- **Staff:** 142 (180) and 142 (172) against 135 to 140 (164 to 186): within the tenth that the design allows. The site and the callers were processes of their own. See should 3.

## 6. Rule zero, tests, controls

- "Show outside" got four choices. No new block or kind of change, and no type, trade or page known by name. Proved on made-up types.
- The 15 controls each change a line that stands once, and each names its own failure. The quoted lines of the older ones stand once too, and none quotes a function that is stated again later. No test was made weaker: the one that accepted `site` beside others now refuses it, as asked.
- Not covered: must 1 and must 2 (no view with a linked field and an order; no second visitor while a rush lasts), and should 1.
- Texts: invented names and hosts; no other products.

## Conditions for C5

- The gate counts by address and network. When a guest has a key, pages and pictures count by the guest **and** what the address may use in all stays bounded; questions, keeping and sending count for both.
- What a guest may ask of the database has places of its own, so that no rush of visitors shuts a basket, and no basket the pages.
- The guest's key never stands in the address of a next page or a search, and never in a log.
- A page that knows a guest is kept nowhere, and the page for everybody stays the same with and without a key.
- `SITE_SETTINGS` stays a closed list; the login of guests is named there by itself, and the check that the site holds one login only is changed openly, not widened by the way.
- Before a real site opens: a server in front that bounds connections, or limits of our own measured there; the times of section 14 without quiet; and all eight decisions of the last read, which the record copies as open.

## For the joiner

- **The service of its own.** Batch 291 has a check of its own for `room` in `assertSeparateWorkerAccount`. Keep one: `room` becomes a line of `SERVICES_ALONE` with its reason, and the older `if` goes. The new sentence begins as the old one, so `test/integration/code-room-away.test.ts` stays green ("will not start the room beside another service"). `room` stays out of the list of those that face the internet, `site` in it. In `staff-provider-key.test.ts` both are started by themselves. The control `c3-site-beside-another-service` and the one of `HARDEN-1` on that list quote text that both branches change.
- **`isDatabaseSetting`** moved to `database-settings.ts`. Take the function out of `staff-services.ts`, or it stands twice.
- **Numbers.** Main has 0413 to 0415 now, 291 goes to 0419: the two migrations of the site take the next two after that, in their order. The snapshot, the count of tables, `CLASSIFIED`, the lists of CI and the shards (866 to 868 here, up to 877 on 291) are made anew. The expected-red files of OUTSIDE-1 name `0414_outside_more.sql` in many places.
- **The words of a choice.** `value-words.ts` (290) and `form-words.ts` (here, whole words since this piece): one list of words, and the short form for staff is made once, where staff read it. Papers read through `value-words.ts`, so they keep the short form.
- **E1 (`packet/OUTSIDE-1-E1`)** needs from the site, or its test of all tables and columns turns red and its nights stand still:
  - an answer for the table `outside_sites` (`host`, `language`): no value of a record;
  - the two new columns `pages` and `look` beside `asks company left_out reads shown` of `outside_plans`: what a design shows, no value of a record. C3 itself adds no column and no table;
  - its own migration is a 0413 as well. Shared files: `normalize.ts`, `role-reads.ts`, `staff-main.ts`, `surface-runtime.ts`, `general-blocks.baseline.json`, `staff-kind-fields.json` and the usual lists;
  - for E2, nothing to do here: a "Show more" on an erased record begins again, its page is not here, and a browser may keep its picture for five minutes.
