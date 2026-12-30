Verdict: ACCEPT
8ed56e9cd07e93b260db3b245ba51118a4d10e7c

Read with git only: `git diff 7c42a63440...8ed56e9cd0`, the record, the design with its reads, and the order. No test was run by this reader; what is said about tests and controls comes from reading them.

## Musts

None. What goes out is only what the signed plan of an open door releases, the host alone says whose page it is, and nothing starts the site. The points below are to be cured before a real site opens, not before this packet lands. If the lane pushes once more for the join, shoulds 1 to 4 are small and belong in that same push.

## Shoulds

1. **The site alone under its account.** `apps/api/src/staff-services.ts:98-158`: `runSite` already refuses beside other logins, and the runbook asks for an account of its own. The supervisor should hold the same rule: `site` in `STAFF_SERVICES` only by itself, and no setting accepts it otherwise. Batch 291 has the same rule for `room`; use one check for both. `test/unit/staff-services.test.ts:145` then says the new thing, and `test/unit/staff-provider-key.test.ts` starts `site` by itself.
2. **A closed list of settings for the site.** `staff-services.ts:178`: other services' database and provider settings are left out for the child; name instead what the site may have (its `SITE_*` settings, the two passkey domains, path and time zone files), so that a later setting of another service never arrives there by itself. `site-main.ts` should also refuse when it is started directly with a database setting that is not its own.
3. **A last catch.** `apps/api/src/site-http.ts:190`: `then(send, ...)` has nothing behind it. Add a catch that closes this one answer, and a unit test, so that an error while sending never concerns another visitor.
4. **The whole words for people outside.** `packages/canonical-model/src/form-words.ts:46`: where the words of a choice begin with its own code, the short form stays. That is right for staff. People outside should read the whole words, in the preview and on the site alike.
5. **What the owner signs.** `0413_outside_site.sql:89-94`: the terms name the choices of a choice field; the words of a text that a form offers as a choice stand in the digest and in the preview, not in the terms. Name them there. The record says already that the terms do not name the host; see the decisions below.
6. **`outside_site` asks once.** `0413_outside_site.sql:108-128`: the page, the records, one record and the picture ask the door again before they answer, this function does not. It gives only the company's name, the look and the first address, and every part is asked for afterwards, so nothing of a record depends on it. Let it ask again too, and give `outside_page` a test and a control for its second asking (lines 159-161); the readers of records have theirs.
7. **Two pictures with one label.** `apps/api/src/site-pages.ts:107-128`: pictures are found by their label, so of two with the same label only the first is drawn. Find them by their place.
8. **The link of a table row.** `apps/web/src/outside-parts.ts:290`: when the first column is left out in every row it goes, and with it the only link to the page of the record. Put the link on the first column that is shown. (Known since A8.)
9. **Two headers.** `strict-transport-security` is missing, and `script-src` can be `'none'` as long as there is no script.
10. **The key files.** `apps/api/src/site-main.ts:127-131`: say in one sentence at the start when the key file or the TLS key can be read by others than the account. `site-address.ts:59`: an old key ends at 00:00 of the day named; say so in the runbook or let that day count whole.
11. **Built-in date-times say UTC.** Correct, and strange to a visitor. Give them the zone of the company once it has one there.

## Conditions for C3

- `outside_read` stands whole in this migration. C3 states it again with all of it: `says`, the day alone, the hour where it was entered, the words of a choice, the left-out value that keeps its place, and the bounds of 24 records and 100 lines.
- "More" goes on by the record alone, with an address of its own purpose, so that an address of a record never reads as one of a next page and the other way round.
- An order or a narrowing works only on values that go out, and never tells by the number or order of rows what a left-out value holds.
- `outside_page` tells `alone` only by the lines of a view; when C3 gives records more reasons for a page of their own, preview and site change together.

## Conditions for C4

- Limits on connections in all and from one address, on the time for headers and for a slow reader, and on open requests. The address of a visitor comes from the connection or from our own proxy, never from a header the visitor can write.
- `query_timeout` in the pool beside `statement_timeout`, so that a database that does not answer at all ends in the same "shortly" page.
- `stop()` ends after a set time; today it waits for the last reader (`site-main.ts:161-167`).
- Behind a proxy the host goes on unchanged, and no store there keeps a page or a picture.
- Shoulds 1, 2 and 3, if they were not done here.

## Before a real site opens: what has to be decided

1. **Which domain.** The code refuses a host on or below a passkey's domain. The design asks for more: a registrable domain that is neither the staff's nor the contacts'. Either the code gets that rule, or it is a line that the installer signs.
2. **A host that is let go.** Today another company here can have it at once. Decide a waiting time, that the old process is stopped and its certificate and keys are taken away first, and that a change of host needs a yes of the owner.
3. **Whether the yes names the host.** It opens a door; where that door stands is written by the installer. The owner should see the address in what is signed, or on the page of the door.
4. **The name of the company and its look** go out without a yes of their own. The terms say so. Confirm it.
5. **Five minutes for pictures.** A browser that has seen a picture for everyone may show it five minutes more after the door is closed. No store between may keep it. Confirm it.
6. **"Shortly" and "not here".** While a new design waits to be checked, the site says that it will be back; closed, it says the same as for a host nobody has. So "shortly" tells that a site is there. That is meant; confirm it.
7. The password of the login, the certificate, the operating-system account, who runs the process and who is told when it stops.
8. The first storing of `outsideDoor` for a company. Its own yes, as before.

## Checked and found right

1. **What goes out.** Records, values, labels, pictures, titles, words and buttons come only from the plan and from what is released of it now. The body of `outside_read` was compared line by line with 0412: company, archive, yes, stage, customer, links and lines are as they were. New are only `says`, the place of a left-out value, and how a day, an hour and a choice are said. A left-out value keeps label and kind for the reader; both are signed words, the page draws neither, and nothing says why it is left out. A code without words is left out. No internal ID stands on a page; addresses are enciphered and marked for one host and one purpose. Costs and all that tells them, and former proposals of price rules through every release and every copy, are refused by the billing rules, never by a name; there is a test and a control.
2. **One answer for not finding.** Wrong address, hidden record, closed door, other host, wrong restore number and any method but GET and HEAD: one page, one status, the same headers and size. A page that is hidden and one that does not exist take the same way in the database. An address that cannot be read is answered without the database; that tells only what its holder knows. An old key leads on only to what is still shown. A failure of the database gives the same page as "shortly".
3. **The host.** Taken from `Host` alone and compared whole with the one configured; forwarded headers, a trailing dot, another port and whole addresses in the request line change nothing. The database holds hosts in small letters only, one company each, and asks the passkey rule at every reading, whichever came first. The installer's command is the only writer, takes nobody's host over and needs a company that is live.
4. **The functions.** Two `SECURITY DEFINER` functions are new, with a fixed `search_path`, with tenant and environment emptied for the call; neither is told a company. The new table has forced row security and no right for anybody. All ten functions touched are taken from PUBLIC; only the two of `platform` are given, only to `north_star_visitor`. `outside_company` gains the name and nothing else. The triggers run in the right order by their names, and an ended door empties pages and look.
5. **The process.** A login that is itself, in no group and without power; five of its six connections; two seconds a question; 15 seconds a request; bound to 127.0.0.1 unless told otherwise. It loads nothing of the application for staff, and a test walks the closed list. It writes only the number of an error. Paths with dots or encoded slashes, ranges and other methods end in the one page or are ignored.
6. **The page.** Every word is escaped in text and attributes. No script, no cookie, no form, nothing from another host. Nobody can give a link, so there is none to check. The look comes from closed lists and one checked colour. Pictures are the small copies made by us as JPEG, without what the original file said of place and time.
7. **Caching.** Pages: not kept. Pictures for everyone: in the browser only, five minutes, then asked again. For customers: not kept.
8. **Closed.** Nothing in installer, compose, demo, seed or settings starts the site or writes a host. `outsideDoor` is stored for nobody outside the tests. The login has no password.
9. **Locks.** 0413 calls no advisory lock, and `lock-rights.txt` needs no line.
10. **Rule zero.** Only kinds of parts and fields. No page, record type or trade is known by name, and the site draws with the shared parts of the preview.
11. **Tests and controls.** All 13 new controls change a line that stands once, and each names the failure that its change brings. No test was made weaker. The older controls that quote moved text were adapted; each quote stands once. Not covered: shoulds 1, 3, 4, 6 and 7, a database that hangs, and a slow reader. No test elsewhere was found that still says the old thing.
12. **Texts.** Invented hosts and companies only; no names, no other products, no description of a present weak spot.
13. **The four conditions of the second A8 read** are met: the hour at the place, the day alone, the left-out value that keeps its place, the words of an offered text; preview and site are compared letter by letter. Former proposals are followed.

## For the joiner

- **A8 comes first.** It is on none of main, 290 and 291. Between A8 and main there is no difference in any migration.
- **The number.** 290 uses 0413 to 0415, 291 also 0416 to 0419, and another open packet (BANK-LINK-1) has a 0414 of its own with tables named `outside_*`. This migration takes the next free number after what is on main then. Its name stands in the six expected-red files of OUTSIDE-1 (C1, CUSTOMER, LINES, PICTURES, VISITOR, WHOLE).
- **No function in two.** Neither 290 nor 291 states an `outside_*` function, changes `staff_decision_kinds` or touches 0408 to 0412. `outside_read` and `outside_company` have their last text here.
- **Conflicts by hand** against 291: `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`, `tenant-completeness.manifest.json`, `expected-red-live-target.test.ts`, `general-blocks.baseline.json`, `staff-main.ts`, `staff-services.ts`, `field-value-format.ts`, `surface-composition.ts`, `surface-runtime.ts`, `date-time-field.ts`, and the record of batch 289.
- **`field-value-format.ts`.** 290 moved the words of a choice to `packages/runtime/src/value-words.ts`; this packet moved the same rule to `packages/canonical-model/src/form-words.ts`. Keep one: `value-words.ts` asks `choiceWordsOf`. Do not bring the old function back beside them. The control on it must quote where it then stands.
- **`staff-services.ts`.** `room` and `site` both stand in the list of services; `room` is not in the list of those that face the internet, `site` is. The control in `HARDEN-1.expected-red.json` that quotes the end of that list needs the text with `site`.
- **`date-time-field.ts`.** Keep both new lines of `ADMITTED`.
- **`outside-view.ts`** merges by itself; look that both calls of `linkedChoices` have the new argument.
- **Counts made anew:** tables (291 has 394, so 395 with this one), `CLASSIFIED`, the snapshot, the lists of CI. Shard 866 is taken on 290 and 291 (up to 877): give the new file the next free one.
- **`outside-visitor-rights.txt`** gains two lines; main reads the file with `rightsListed` now, so keep main's test and this packet's list.
- **Formulas.** 290 widens the formulas. This packet follows costs through `hiddenWith`, the way staff rights go, so there is no second list to widen; run the tests of costs outside once with a formula of the new kind.

## For the owner, in one sentence each

- **Table `outside_sites`:** which web address belongs to which company, and in which language the fixed words are.
- **Two columns `pages` and `look` on `outside_plans`:** the signed pages of a door and how they look, ready to be drawn.
- **`platform.outside_site`** (new right of the visitor's login): asked with a web address, it says whether a site is there, and gives the company's name, its look and its first page.
- **`platform.outside_page`** (new right of the visitor's login): asked with a web address and a page, it gives the title and the parts of that page that are released now.
- **`outside_host_apart`:** says no to a web address where staff or customers have passkeys.
- **`outside_door_at`:** finds the open door for everyone at a web address.
- **`outside_site_now` and `outside_page_now`:** the work behind the two functions above; nobody may call them directly.
- **`outside_pages` and `outside_says`:** put the pages, and how a value is said, into the plan of a door.
- **`outside_plan_says`:** does that by itself whenever a plan is written.
- **`outside_decision_words`:** adds to the terms an owner signs that the look is not covered by the yes.
- **`outside_read` (stated again):** says dates, hours and choices as people read them; it reads no more records than before.
- **`outside_company` (stated again):** also knows where the company's name stands.
- **Command `staff site`:** starts the public site of one company as a process of its own; nothing runs it today.
- **Command `staff site-host`:** the installer writes down a company's web address; it opens nothing.
- **Wider rights:** the visitor's login may call two functions more, and nobody else gets anything.
