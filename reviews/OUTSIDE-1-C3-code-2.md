Verdict: ACCEPT
ca0f59743a1fa7a6936b006725f1b082325e7b4d

Read with git only: `git diff 04943a5852..ca0f59743a`, with the record, the first read of this packet and section 14 and 17 of the design. Nothing was run by this reader; what is said about tests, controls and times comes from reading them. Both musts are cured, shoulds 1 to 4 are done, nothing new goes out and everything stays closed.

## Musts

None.

## 1. The two musts of the last read

**Must 1, the order of the fields: cured.**
- The order of the records is kept as `sorted`, written in one place and read in three (`0414_outside_more.sql:120, 203, 205, 222`). `order` is again only the place of each part among the fields (line 232, written by 0412). No other key of the plan has this name.
- The tests have a view with fields of a linked record before and between its own, without an order, up and down: in the reader (`outside-more.test.ts`) and letter by letter against the preview, as a table and as cards (`outside-more-preview.test.ts`). The control puts the old name back and is red at the first ordered case, by the labels.

**Must 2, the one place goes round: cured for one address and one network, pages and pictures.**
- Who is next: an address with nothing else running or waiting; then the network, then the address, that used the database least in this minute; then who came first. A running question counts, and its time is added before the next place is given, so whoever asks all they may is behind a newcomer at once.
- A full queue sends away the last of the network and address with the most in it, no longer whoever comes new.
- A newcomer waits 3 seconds. All questions of one answer share 2 seconds, connection included, and the database itself ends a question when they are over. So a place that is given back is really free, and whoever is next gets it in time.
- The test: a rush that never ends, one address and one network, pages and pictures, of 0.2 and of 2 seconds, evenly and all at once, sixteen cases. The second visitor gets at least 54 of 60, and one question of a kind runs at a time. The control gives places by who came first and is red by the number of answers.
- **Pictures:** one picture at a time was tested. A page with 24 of them gets them one after the other in a rush, and those that wait over 3 seconds are missing until the page is loaded again. The record says the first half; see should 2.

**Can the new turn be used against others?**
- *To hold them up:* not by one address or one network of 48 bits. People who share an address or such a network share its turn, as they already shared its number of calls. A neighbour who asks a lot puts them behind all others, only while a rush lasts, and at most until the minute ends.
- *Many networks together:* each new address has a turn like anybody new, so the one place is shared among all of them, and the turn by itself does not protect honest visitors from many networks. That is better than before, but it is not the work of this process: a server in front has to hold it, and its limits are measured with pages of the longest time, for the longer a page takes, the fewer addresses it needs. An IPv4 address is a network of its own here, as the record says. See the conditions.
- *Memory:* bounded. The times stand beside the counts, 50,000 at most and gone with the minute; the queue holds 50 of each kind; `open` holds only who runs or waits. An address that finds the 50,000 full is not counted, so it always looks like a newcomer: bounded by the queue and the places alone, as before.
- *The work of sorting* is over 51 questions at most, and for a refused call done only when the queue overflows.
- *The staff:* one page and one picture at once in a rush, unchanged. The bound of two seconds for a whole answer is tighter than before, when each question had its own.
- *Nobody waits for ever:* while somebody waits, one of that kind runs, and its end gives the next place. A stop or an error gives the place back as well.

## 2. Shoulds 1 to 4 of the last read

1. **Done** for the site itself: "shortly" while the pages of an open door are written anew, `none` for one that was closed, with a test that stands exactly between the two askings. It tells nothing new, for the site is open at that moment. A page or a list asked for in that moment is still "not here" once; the record says so.
2. **Done.** The longest address is worked out from the limits of names, choices, search and "on from"; a test holds it against the real limits of labels and choices, and the header of the server is made to fit. It comes to 19,734 letters, not 19,738 as the record says; the runbook says 20,000, which is right.
3. **Done.** Staff beside searches over 5,000 records from a thousand addresses, the site and the callers as processes of their own.
4. **Done**, in the runbook.

Should 5 is the joiner's, below.

## 3. The times as told now

- **The site, six at once, 95 of 100, target 300 ms.** With two seconds of quiet: page 172, next page 182, search 238. Without a pause, which is the figure for section 14: 232, 277 and **366**. So it is met for pages and missed for a search, and the record says exactly that. The runs without a pause are nearly wholly in the lasting rush, each call from an address of its own, so no refusal hides in them.
- It also says that this machine was faster than the first one, so the two rounds cannot be compared. That is fair. It has to be proved on the server of a real site.
- **Staff beside visitors.** Alone 71 to 76 in the middle and 86 to 92 at 95 of 100. Beside searches 73 (86): no difference. Beside the first page from a thousand addresses 76 (97). The record calls the largest difference "8 of 100 over the quickest run alone": that is the middle. At 95 of 100 it is 13 over the quickest run alone and 5 over the slowest. That is within what the runs alone differ among themselves, but the sentence should say which figure it means.

## 4. Anything new

- **Functions, rights, settings: none new.** The snapshot differs in three functions stated again, `outside_plan_seeks`, `outside_read` and `outside_site_now`, with the changes named here and no others. No grant, login, table, column, setting or lock. The record says the same.
- The site sets the time of a question on its own connection before each one, always at most two seconds. The login may do that by itself, and the bound of its role stands behind it.
- Closed as before: no password, no host, no `outsideDoor` stored, nothing in installer, compose, demo or seed.
- The quoted lines of all controls on the changed files are still there. The one on ten thousand calls was moved to the new line and still tries the same thing. One changed test expected that a full queue refuses a newcomer; it now expects the opposite, as asked.
- Rule zero: nothing here knows a type, a trade or a page. Names in the tests are invented.

## Shoulds

None of them holds the packet up.

1. The sentence about the staff (part 3) and the 19,734 in the record.
2. **Pictures of one page in a rush** (`site-limits.ts`, `waitMs`): try a page of 24 pictures from one address beside one that asks all it may, and write down how many come. If many are missing, let pictures of an address that already waits there wait longer than a page does. This can be done with the measurement for a real site.
3. **The end of an answer's time** (`site-main.ts`, `siteReader`): setting the time runs under what the last answer left on that connection, which can be a few milliseconds. Close a connection after an answer that had less than, for example, 50 left, so that the next visitor never meets it. And an answer that asks nothing any more can give its connection back whole instead of closing it. Both are very rare.
4. The preview for staff has the usual 16,000 letters for a header, less than the longest address of the site. Only four choices with the longest names in some scripts, all chosen, come near it. Nothing to do now; say it in the record.

## Conditions for C5, the guest's basket

Those of the last read stand. From this round they become:

- **The turn.** With a key of a guest, "nothing else running" and "least time" count by the guest **and** by address and network together, never by the guest alone: somebody who makes many guests must not get many turns. A test like the sixteen cases, with one address and a hundred guests beside a second visitor.
- **Places of its own.** What a guest does with the basket has its own hall, with its own number at once in a lasting rush, so no rush of visitors shuts a basket and no basket the pages. All halls draw on the same three seconds of a rush, and each new hall is one more question at once beside the staff: measure the staff again with all of them full.
- **Two seconds** hold for a whole answer. What *writes* must not be cut in the middle without an answer: one statement, one transaction, and a second press finds what the first one did.
- **"Too many" and "shortly"** for something that was sent say plainly that nothing was kept, and the page keeps what was typed.
- **The key of a guest** never stands in an address, a log or a next page, and a page that knows a guest is kept nowhere. The page for everybody stays the same with and without a key.
- **A name for each thing in the plan.** Must 1 came from one key used for two things. Whoever adds to `outside_plans.reads` compares the names with all that are there and has a test with the old thing and the new one in one view.
- `SITE_SETTINGS` stays a closed list; the login of guests is named there by itself, and the check that the site holds one login is changed openly.

**Before a real site opens** (C13): a server in front that bounds connections and calls from many addresses together, measured with the slowest page; the times of section 14 without a pause, the search above all; the staff beside all of it; pictures in a rush; and the open decisions that the record lists.

## For the joiner

- **Numbers.** Batch 291 is on main now, up to 0419. The two migrations of the site take the next two free ones, in their order; the expected-red files, tests and comments that name `0413_outside_site.sql` and `0414_outside_more.sql` go with them.
- **Counts.** `CLASSIFIED` is 2805 here and 2822 on main: count it anew, do not add by hand. The same for the snapshot, the shards and the lists of CI. `run-commit-check` has 2 for `site-main.ts` and a new sentence: take this branch's.
- **`staff-services.ts`.** Main has the check for `room` and `isDatabaseSetting` in this file. `room` becomes a line of `SERVICES_ALONE` with its reason and the older check goes; `isDatabaseSetting` is taken from `database-settings.ts` and stands once. The notice "no staff worker" is left out for `room` and `site`, from that same list. The control `c3-site-beside-another-service` runs again after it.
- **The words of a choice** (`value-words.ts` and `form-words.ts`) and **E1** (answers for the table `outside_sites` and for the columns `pages` and `look` of `outside_plans`): as in the last read. This round adds nothing to either; `sorted` is a key inside `reads`, which E1 knows already.
- After the join, run again the sixteen `outside-*` files, the grants, the migrations and the controls of files that both sides changed. The unit test of the limits meets nothing on main.
