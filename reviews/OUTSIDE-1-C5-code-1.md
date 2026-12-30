Verdict: ACCEPT
dd5de45bbcf83516c78de4af6a6463ef89d97d65

Read with git only: `git diff ca0f59743a..dd5de45bbc` with the record, the order, the design (`OUTSIDE-1-SITE.md`, which is on `packet/OUTSIDE-1-SITE` and not on this branch) and the three earlier reads. No test, control or measurement was run by this reader; what is said about them comes from reading them. `0415` below is `db/migrations/0415_outside_guest.sql`.

## Musts

None. A guest's key finds the basket of that guest at the site of that company and nothing else, the new login reaches nothing beyond baskets and what the public page shows, and everything stays closed.

One judgment for the orchestrator to check: the order asks for a test with each condition. The condition on the two logins is cured in the code and its list of settings is tested, but the refusal of a wrong login in the guest's setting has no test (should 1). I count that as a should, for the code is right and six lines close it. Whoever reads the order to the letter does it before the join.

## Shoulds

Shoulds 1 to 4 are small and belong in one push, at the latest with the join.

1. **A test that the guest's setting takes the guest's login alone.** `apps/api/src/site-main.ts:117` asks it. The test in `outside-site.test.ts` ("the site starts with the visitor's login alone") tries wrong logins for the visitor only; with line 117 taken out nothing turns red. Test: start the site with the visitor's login, an application login and the installer's in `SITE_GUEST_DATABASE_URL`, and with the guest put in a group; each time it does not start and names `north_star_guest`.
2. **"Empty and forget me" whose answer was lost** says "Nothing was kept or changed" (`site-http.ts:387`), though it may be done. Cure: the sentence "We cannot tell whether that was done", with the same press again. Test beside the one for `ECONNRESET` in `site-guest.test.ts`, with `empty` failing.
3. **The day's counter of new guests** (`site-limits.ts:298-301`). A new timer of 24 hours starts each time the counter stands at nought, also after one was taken back. So several timers can run, and an older one sets the count of the next day back too early; the rule "a tenth above half" is then weaker than said. The 2,000 a day in the database hold all the same (0415:153). Cure: one timer for each day, started once. Test: begin, take back, begin again some hours later, and the count ends once, at its own time.
4. **The owner's list, three sentences** (part 9).
5. **A basket that cannot be read cannot be emptied by its page.** `guest_kept` reads all lines in one go, and an error or the two seconds of one line end all of it (0415:203-209); the page is then the general "Back shortly" without any button (`site-http.ts:324`). Cure: that page holds "Empty and forget me" when a key came along. Test: a reader that fails; the page has the button, and the press empties.
6. **The third delete statement to its end.** `architecture-boundaries.ts:511` compares it up to `'90 days'`, so what follows in the same statement is not looked at. The other two are whole. Cure: compare up to `SKIP LOCKED);`. Test: the same statement with a further condition behind the 90 days is refused.
7. **Three tests of things that are right today:** a price that changed after it was kept is shown with the new price (only a record taken off is tried); "Empty and forget me" while a press of the same guest is under way; and two presses of one guest where the first is held open before its commit. The last is tried only with two calls at the same time (`outside-guest.test.ts:326`), which can pass by luck, and no control takes away the lock of 0415:128.
8. **The tenth above half forgets with a restart,** for the site counts in its memory (said in the record). When guests may send (C8), take the count from the database.

## 1. The conditions for C5

| Condition | In the code | Test |
|---|---|---|
| Pages and pictures count by the guest, all of one address bounded; keeping counts for both | `site-limits.ts:226-243` | yes: "a guest is counted as themselves", and "whoever makes up keys is counted by the address" with a control |
| The turn goes by address and network first | `site-limits.ts:172-196` | yes: the thirty-six cases, a hundred guests of one address among them; control `c5-turn-by-the-guest-alone` |
| Places of its own | own hall (`site-limits.ts:128`), own login and pool (`site-main.ts:250-253`) | yes: "no rush of visitors shuts the basket"; control |
| Staff measured with all halls full | done, see part 7 | a measurement |
| One statement, one transaction, a second press finds what the first did | 0415:146-185 | yes: "a second press finds"; see should 7 |
| "Too many" and "shortly" say that nothing was kept and hold what was typed | `site-http.ts:298-312` | yes, on the site and in the unit test, also for "nobody can tell"; but see should 2 |
| The key in no address, page or log | `site-guest.ts:30-60`; no words of an error are written | yes: the pages and the written lines are searched for the key |
| A page that knows a guest is kept nowhere; all others are the same with and without a key | `no-store`; the key is read outside `/b/` only to count (`site-http.ts:414`) | yes: four addresses compared whole, headers too |
| A new name in the plan, old and new in one view | `basket` meets no name that is there | yes: one view with order, choices, search and basket (`outside-site-world.ts:93-99`) |
| `SITE_SETTINGS` closed, the guest's login named, the check changed openly | `site-settings.ts:12`, `site-main.ts:93-117`, and the record says so | the list yes; the refusal for the guest's login no: should 1 |

## 2. The login `north_star_guest`

- **From the migration:** no group, no table, nothing owned, no special power, no password, four connections (0415:10). It may run `guest_begin`, `guest_keep`, `guest_kept`, `guest_empty`.
- **By other ways:** the test compares everything it can do, whatever way it came, with a closed list (`outside-guest-rights.txt`); reading PostgreSQL's own catalogue is left out of it, as for the older logins. The list is that of the visitor's login, already accepted, but for the platform functions: the visitor's five are gone and these four are there. No temporary tables, no schema of records, no internal schema.
- **The four functions** run as their owner with a fixed search path, set tenant and environment to nothing at the start, and find company and guest from host and key. A view, a record or a number is only used after the plan and the one reader were asked (0415:132-141). None gives out the number of a guest.
- **What it can learn:** what the public page of a view with this choice shows, and the company's name. **What it can change:** its own basket, and new guests within the day's number.
- The one role that inherits its rights is `north_star_visitor_sessions`, which cannot sign in and owns the job that ends sessions. That is the way the two older logins have it.

## 3. The key

- **Made** by the server from 256 random bits, only when something was pressed (`site-guest.ts:31`). A key that the browser brings and the database does not know is never taken over: a new one is made (`site-http.ts:353-357`). So nobody can fix one in advance, and `__Host-` keeps a sibling host from setting one.
- **Kept** as a digest alone. It is looked up by that digest; with 256 random bits there is nothing to guess and no comparing by time to fear.
- **Ended** by "Empty and forget me", after 30 days, by a new restore number, and when the room is used up. The database row loses the digest, so the old cookie finds nothing.
- **Presses from elsewhere:** the host must be this one, and the origin that the browser names must be it as well; a page that names none counts only with `same-origin` (`same-origin.ts:8-17`). It is the rule of the staff's sign-in, moved word for word into one place. A sibling host, another site and `null` are tried for both presses, with a control. For that the pages with a button now tell this host alone where a press comes from; no other site learns anything.
- **Caches and logs:** `no-store` on each page; parameters of this login are not logged; the site writes the number of an error alone; the runbook tells whoever runs the server in front to write no cookies and no bodies.

## 4. What a basket shows

- Each line is read now, by the one reader, with the same place as the public list, inside the company of the door; plan and door are asked again at the end (0415:199-213). So nothing older or wider than the public page is told: no price is kept, and the lines and pictures of a record are not told at all.
- A record or view that is taken off, a choice taken back or the word taken away: "This is not shown any more" and "Take out", without a name.
- **Refusals:** a record of another company, a hidden one and one that never was give the same word, `gone`. A closed site gives the page that every wrong address gives. A key of another company or a made-up one reads an empty basket. After a backup the visitor reads that we had to start again, which tells only the holder of that very key.

## 5. Two at once, twice, and in the middle

- **Two at once:** the row of the guest is held until the commit, and the lines are read after that; both count.
- **Twice:** keeping what is there changes nothing, a number is set and not added, taking out what is gone is done already.
- **Two first presses at once,** both without a cookie: two guests, and the browser keeps the key that came last. The other basket is out of reach and goes after 30 days. Harmless; the record says it for a lost answer, and may say it for this too.
- **Answer lost:** the key goes along, and "nobody can tell" is said only when the question was sent and the database gave no number of its own. An error by number means the one statement was not done. Right.
- **A stop in the middle:** guest and basket come in one commit or not at all.
- **The day it expires:** the question itself asks for the 30 days, so it does not wait for the worker.
- **A restored backup:** each row carries the restore number and each question asks it; the worker empties what came back, also what somebody had already forgotten.
- **"Empty and forget me" beside a press:** one waits for the other, at most a second. A press that comes after it finds nobody and begins a new guest. The worker leaves out a row that somebody holds.

## 6. The exception to the check against deleting

It names three statements by their words, in this one migration and in the snapshot of the schema, and only two tables: `outside_begun` and `outside_guests`. None of them is a record of a company, and no other table can be meant by them. In the function that a guest runs, the row is found by key and company first. The test tries four other statements in the allowed files and all seven in another one. The third statement is compared by its beginning only: should 6.

## 7. Load

- **Guests:** 20 an hour for an address, 60 for a network, 2,000 a day for a company, held under a lock in the database too; 50 lines; 256 MB, the oldest first. One address cannot shut the others out: above half of the day each has a tenth of its number, and in the basket's hall an address has its turn like any other. Many addresses together can use up a day of new guests, as the design accepts; looking goes on, and who has a basket keeps it.
- **Not built, and said:** 2 MB a day for an address, and telling staff at half. At this piece's size the first is held by the other numbers. Telling staff belongs to the piece in which strangers can send (C8).
- **Staff:** no lock that staff wait for. In a rush that lasts there are now three questions at once beside them, before this piece two.
- **The seventeen of a hundred at 95 of 100: rightly later, not a must here.** Nothing can be opened by this piece, the middle is 6 slower and so within the tenth, the figure comes from three runs of 30 seconds in a sandbox whose runs alone already differ by several of a hundred, and the condition was to measure it, which was done and said openly. **But it is a gate for opening:** C13 measures on the server of a real site and names which figure the tenth means; if 95 of 100 is still over it, the places of all halls together in a rush that lasts get one bound. C7 adds one more place: see its condition.

## 8. RULE ZERO

Kept. It is one more choice of "Show outside", for any record type; the plan carries it by view, and neither the migration nor the site knows a type, a trade or a page. The basket's own page stands on the platform's side as the sign-in does: it draws whatever records the views offer, by the same parts as every page. The design makes the basket a kind of part in "Ask outside" at C6; see the condition. A company can do all of it in Customize without us.

## 9. The owner's list against the migration

From the migration: one login; its use of one schema; its settings; one role that becomes a member of it; two tables; eleven new functions (`outside_guest_days`, `outside_plan_takes`, `outside_basket_place`, `outside_site_told`, `outside_guest_of`, `outside_keepable`, `guest_begin`, `guest_keep`, `guest_kept`, `guest_empty`, `outside_guests_empty`); one trigger; three functions stated again; two rights given. The snapshot agrees. **Every login, table and function is on the list.** To add or put right:
- "After 30 days or 'forget me' only the dates are left": the row also keeps the company, the restore number and a random number of its own. Say "the dates, the company and two random numbers".
- "The owner of the job that ends sessions, which cannot sign in, becomes a member of the new login, and so could run its four functions as well."
- "A company gets at most 2,000 new guests a day."

## 10. Tests and controls

- **Types made up in the test:** machines, jobs with lines and zibbets, two companies, two hosts. No type of ours.
- **The seventeen controls** were read one by one: each takes away the very thing its claim names, and the message it expects fits that cause. One, `c5-another-guests-basket`, expects `'gone'`, which depends on which row the database finds first; it is red either way, but the message could differ one day. All five that the design asks for are there: another guest, another company, an old restore number, a guest as a person, a sibling host. The guest as a person is tried on every table with a number and on every function that is told a person.
- **The older controls** that moved quote the function where it stands last; the one on who came first keeps its meaning.
- What is not proved by a test: shoulds 1, 2 and 7.

## For the joiner

- **Number.** Main has 0415 to 0419 taken. The three migrations of the site take the next free ones in their order. The controls, comments and tests that name `0415_outside_guest.sql` go with it; the check against deleting goes by the name behind the number.
- **Functions written whole again here:** `platform.outside_sessions_end` (last in 0412), `platform.outside_site` (last in 0413), `north_star_internal.outside_decision_words` (last in 0413). No migration on main after 0412 states them. Whoever states one again takes the text of here, or the guests' sessions, the baskets or the sentence for the owner are lost. `outside_decision_words` replaces words inside the sentence of `outside_decision_terms`: when that sentence changes, the replacing finds nothing and says nothing; the two tests that hold the whole sentence turn red then.
- **The trigger** `outside_plan_takes` runs after `outside_plan_seeks` by its name; a new one on `outside_plans` must not come between them by accident.
- **Shards:** 867 to 869 are taken on main. **Counts:** `CLASSIFIED` (2816 here), the 394 tables, the snapshot, the lists of CI and `test` are made anew, never added by hand.
- **`staff-review-kinds.ts`** and `staff-open-kinds.ts`: main added parts in the same lists; keep both, `outsideBasket` beside `outsideDoor`.
- **`staff-services.ts`:** as in the earlier reads; the site has two settings of the database now.
- **E1** needs an answer for `outside_guests` and `outside_begun` (its column `lines` names records by ID and holds no word of one) and for the key `basket` inside `reads`, which needs none of its own.
- After the join: the seventeen `outside-*` files, the grants, the migrations, the architecture file on boundaries, and the controls of files that both sides changed.

## Conditions for C6 and C7

**C6, "Ask outside":**
- The basket becomes the lines of a form that was not sent. There stays one basket: the parts `form`, `dates` and `basket` write through `guest_keep` or its successor, and the page of today is drawn by the same part, not beside it.
- `outside_begun` has no revision yet. As soon as answers or dates are kept, a press names the state that it saw, and two windows of one browser do not overwrite each other without a word. With a test of two windows.
- What somebody typed (name, phone, email) is kept 24 hours, not 30 days: a time of its own for it, asked in the question and not only by the worker, with a test like that of the 30 days. "Empty and forget me" takes it along.
- Words that are typed are values: no log, no error, no page for somebody else; and the sentence "no word" on the owner's list changes.
- The size of 64 KB is held by the table; an answer that is too long is refused with a sentence and what was typed stays on the page.
- The choice of the basket shows nothing more and needs no yes. A form collects, so it does.

**C7, the desk:**
- The desk asks key, host and restore number itself, through `outside_guest_of` or the same conditions, and holds no row of a guest while it works out an answer.
- Each line is asked again whether its view shows it and offers it now; a line that is not shown any more gets no answer and says no more than it does today.
- "For whom" is nobody. The number of a line can be 999 now; the highest number that may be asked is held by the desk, not by the basket.
- Questions count for the guest and for the address, in a hall of their own, and **the places of all halls together in a rush that lasts are bounded**, so that this one is not a fourth beside the staff. Measure the staff again and give the figure at 95 of 100.
- A lost answer is no "Ask us", and a repeated question changes nothing.

**Before a real site opens (C13):** what the last read lists; the staff at 95 of 100 on that server; and that the staff worker runs there, for without it nothing is emptied in the database.

## What could not be checked

- That the tests, the seventeen controls and the older ones run as the record says; the times; the memory that 50,000 known guests take.
- That the database with its real settings logs nothing of a press: the settings of the login are right, those of a server are its own.
- How the pages look and sound; the pictures of the browser run were not seen.
- The join itself: main was looked at only for the numbers and for functions stated twice.
