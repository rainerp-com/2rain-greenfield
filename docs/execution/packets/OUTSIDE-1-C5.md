# OUTSIDE-1-C5 — a guest's basket on the public site

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-C5` from `packet/OUTSIDE-1-C3` ca0f59743a. Piece C5 of `docs/design-notes/OUTSIDE-1-SITE.md` (section 6). Critical: outside access, a new login, company separation, migration.

## FOR THE OWNER, checked against the schema picture of migration `0415` (its number is provisional)
**Everything stays closed.** No login has a password, no installation starts the site, no host is written, and no company, seed or demo has the word `outsideDoor` or the new word `outsideBasket`. Tests alone start it.
- **New login `north_star_guest`:** keeps baskets for the public site. It is in no group, owns nothing, reaches no table, has four connections, and may run four functions:
  - `guest_begin`: the first thing somebody keeps makes the guest and the basket, both or neither;
  - `guest_keep`: keeps one more thing, changes how many, or takes it out;
  - `guest_kept`: shows the basket, with what is shown of each record now;
  - `guest_empty`: "Empty and forget me".
- **New table `outside_guests`:** one row for each browser that kept something: a digest of its key, the company, the restore number and dates. After 30 days or "forget me" only the dates, the company and two random numbers (the restore number and one of the row's own) are left, and they go 90 days after the last use. A company gets at most 2,000 new guests a day.
- **New table `outside_begun`:** what a guest kept: which record of which view, and how many. No words, no price, no name.
- **New right of the staff worker's clean-up login:** `outside_guests_empty` empties baskets after 30 days, after a backup was put back, and the oldest ones above 256 MB for one company.
- **The owner of the job that ends sessions** (`north_star_visitor_sessions`), which cannot sign in, becomes a member of the new login, and so could run its four functions as well.
- **New word `outsideBasket`**, stored by the installer alone: without it the database offers, keeps and shows nothing. **New setting `SITE_GUEST_DATABASE_URL`**, for the site alone; without it no basket is offered.
- **New choice in Customize**, under "Show outside": "People may keep these in a basket". Drafting "Show outside" is itself closed in the real sign-in. What an owner signs now says that no yes covers this choice, as with search and order: it shows nothing more.
- **Helpers no login may run:** `outside_guest_days`, `outside_guest_of`, `outside_keepable`, `outside_basket_place`, `outside_site_told`, `outside_plan_takes` (writes the choice into the plan of a door). **Stated again:** `outside_site` (also names the views people may keep from), `outside_sessions_end` (also ends sessions of the new login), `outside_decision_words`.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** "Show outside", widened by one choice; it works on any record type. No new block or kind of change. Proved on made-up machines, jobs with lines, and zibbets.

## Built
- **The basket** at `/b/`, without script: "Keep" on cards, in tables and on the page of a record; how many; "Take out"; "Empty and forget me"; how long it is kept, as the database says it. The preview shows where the button stands.
- **The key** is 256 random bits in a `__Host-` cookie, read at `/b/` alone and otherwise only to count. Every press must name this very host.
- **The conditions of the reads.** Guests count for pages and pictures as themselves, all of one address together within a bound, and in the basket for the address too; only a key the database knows counts. In a rush the turn goes by address and network first, and by guest only among those of one address. The basket has a hall and connections of its own. Each press is one statement, and a second one finds what the first did. A failed press says that nothing was kept and holds the same press again; where the answer was lost it says that nobody can tell. Every other page is the same with and without a key. `basket` is a new name in the plan, beside order, choices and search in one view. The check of the site's logins names both.

## The last push, after the read (ACCEPTED at dd5de45bbc, no musts; shoulds 1 to 8)
No migration, right, login or setting changed. Each new test was red on the code or the wrong text before it.
- 1: the site does not start with the visitor's, an application or the installer's login in the guest's setting, nor with the guest in a group; it names `north_star_guest` (red with the check taken out).
- 2: "Empty and forget me" whose answer was lost says "We cannot tell whether that was done", with the same press and the way to the basket; the browser keeps its key for it.
- 3: a day of new guests has one timer and ends once. 4: the three sentences stand in the owner's list above.
- 5: a basket that cannot be read, by an error or while the site says "Back shortly", has the button "Empty and forget me" where a key came along.
- 6: the third statement that may delete is compared to its end; one with a further condition is refused.
- 7: tests for a price that changed after it was kept, for "forget me" while a press is not committed (and the other way round), and for two presses where the first is held open. New control `c5-second-press-takes-the-first-away` takes the lock on the guest's row away. The made-up machines of the tests show their price in that view for it.

- **Ran on the last text of this push:** PostgreSQL `outside-guest` (16), `outside-site` (18), `outside-site-browser`, `outside-more`, `outside-more-preview`, `outside-parts`, `outside-lines-preview`; unit `site-guest`, `site-limits`, `site`, `outside-page` (69 tests); architecture `dependency-boundaries`, `repository-hygiene` (red as known without a real Docker: three and one) and `expected-red-live-target`; both parts of the types; lint and prettier on what changed; `regen-shared --check`; `check-expected-red.sh` (8,901). **28 controls, each red for its own reason and back:** the 18 of this packet and ten older ones on the changed files of the site. The section "Ran and passed on the last text" below is of the push before.

## Differs from the design, and why
- "Empty and forget me" stands on the basket's page, one press from every page, and not on every page: the read wants those the same with and without a key.
- The 30 days begin with the last use of the basket, not with the last page looked at, for the same reason.
- No dates, forms or answers yet: nothing asks for them before C6 and C7. New guests are counted by address in memory, gone with the process; the 2,000 a day also in the database. The 2 MB a day for an address are not counted: at 20 new guests an hour and 50 lines each the 256 MB hold instead. Staff are not told at half of a figure.

## Times, middle and 95 of 100, in ms
- A page of 24 without baskets 56 (70), with them 55 (74). First thing kept 20 (39); a press 14 (29); a basket of one line 33 (58), of fifty 107 (147).
- **Staff beside all three halls full** (searches over 5,000 records, pictures, baskets of fifty lines, 10,000 calls a minute, three runs of 30 seconds): alone 83 (104), beside 88 (121), each the mean of the runs. **The middle is 6 of 100 slower, within the tenth of the design; at 95 of 100 it is 17 slower, over it.** To be proved on the server of a real site (C13).

## Ran and passed on the last text (sandbox, Node 22.22.2, PostgreSQL 16)
- **PostgreSQL, 21 files**, three at once: all seventeen `outside-*` (the browser among them: keep by keyboard and by click, close, come back, change, take out, forget; wide and phone), `application-grants`, `migrations`, `trust-substrate`, `three-in-one-service`. After them the migration changed in the line breaks of one statement; `outside-guest`, `migrations` and `application-grants` ran again. The new file's database takes 106 MB at most.
- **Unit:** 85 files that name something changed, and `customization-upgrade`.
- **Architecture suite, all 55 files.** Red as known: three in `dependency-boundaries` and one in `repository-hygiene`, which need a real Docker, and two in `test-lock-observability`, for this sandbox runs as root. Found and cured there: the statements that may delete, two controls, the language decision.
- **Controls, 51, each red for its own reason and back:** the 17 of this packet, and 34 older ones on what changed. Three were repaired: `c4-whoever-came-first` quotes the turn where it stands now; the two on ending sessions stand at the function's new place.
- Both parts of the types, lint whole, prettier, the schema snapshot made anew, the application, demo and lineage checks, language coverage, boundaries, `regen-shared --check`, `check-expected-red.sh` (8,900), new document names.

## For the reader to look at
- **A rule got an exception:** the check against deleting allows three statements more, by their very words, in this migration alone, with a test: what empties a basket, and the bare rows after 90 days. The design asks for it; nothing of it is a record of the company.
- The turn: a guest never counts alone (`site-limits.ts`), tried in 36 cases, with a hundred guests of one address among them.

## Not checked, and known
- While the worker is away nothing is emptied in the database, though the site shows none of it after 30 days.
- Two first presses at once, both without a cookie, make two guests; the browser keeps the key that came last, and the other basket is out of reach and emptied after 30 days.
- The rule "a tenth above half of the day" forgets with a restart, for the site counts in its memory; when guests may send (C8) the count is to come from the database.
- Somebody whose first answer was lost and who presses again without the cookie gets a second guest; the first one is emptied after 30 days.
- A site started anew counts a guest by the address until they open the basket once.
- Loading on a slowed phone and a screen reader (C13).

## For the joiner
The number of the migration (the controls, `outside_guest` in the check against deleting goes by name), shard 869, `CLASSIFIED`, the count of tables, and for E1 an answer for `outside_guests` and `outside_begun`: no value of a record.

## Next
Nothing more here: the packet is whole. C6 and C7 are orders of their own; their conditions stand in `reviews/OUTSIDE-1-C5-code-1.md`.
