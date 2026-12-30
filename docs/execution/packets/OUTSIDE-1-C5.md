# OUTSIDE-1-C5 — a guest's basket on the public site

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-C5` from `packet/OUTSIDE-1-C3` ca0f59743a. Piece C5 of `docs/design-notes/OUTSIDE-1-SITE.md` (section 6). Critical: outside access, a new login, company separation, migration.

## FOR THE OWNER, checked against the schema picture of migration `0415` (its number is provisional)
**Everything stays closed.** No login has a password, no installation starts the site, no host is written, and no company, seed or demo has the word `outsideDoor` or the new word `outsideBasket`. Tests alone start it.
- **New login `north_star_guest`:** keeps baskets for the public site. It is in no group, owns nothing, reaches no table, has four connections, and may run four functions:
  - `guest_begin`: the first thing somebody keeps makes the guest and the basket, both or neither;
  - `guest_keep`: keeps one more thing, changes how many, or takes it out;
  - `guest_kept`: shows the basket, with what is shown of each record now;
  - `guest_empty`: "Empty and forget me".
- **New table `outside_guests`:** one row for each browser that kept something: a digest of its key, the company, the restore number and dates. After 30 days or "forget me" only the dates are left, and they go 90 days after the last use.
- **New table `outside_begun`:** what a guest kept: which record of which view, and how many. No words, no price, no name.
- **New right of the staff worker's clean-up login:** `outside_guests_empty` empties baskets after 30 days, after a backup was put back, and the oldest ones above 256 MB for one company.
- **New word `outsideBasket`**, stored by the installer alone: without it the database offers, keeps and shows nothing. **New setting `SITE_GUEST_DATABASE_URL`**, for the site alone; without it no basket is offered.
- **New choice in Customize**, under "Show outside": "People may keep these in a basket". Drafting "Show outside" is itself closed in the real sign-in. What an owner signs now says that no yes covers this choice, as with search and order: it shows nothing more.
- **Helpers no login may run:** `outside_guest_days`, `outside_guest_of`, `outside_keepable`, `outside_basket_place`, `outside_site_told`, `outside_plan_takes` (writes the choice into the plan of a door). **Stated again:** `outside_site` (also names the views people may keep from), `outside_sessions_end` (also ends sessions of the new login), `outside_decision_words`.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** "Show outside", widened by one choice; it works on any record type. No new block or kind of change. Proved on made-up machines, jobs with lines, and zibbets.

## Built
- **The basket** at `/b/`, without script: "Keep" on cards, in tables and on the page of a record; how many; "Take out"; "Empty and forget me"; how long it is kept, as the database says it. The preview shows where the button stands.
- **The key** is 256 random bits in a `__Host-` cookie, read at `/b/` alone and otherwise only to count. Every press must name this very host.
- **The conditions of the reads.** Guests count for pages and pictures as themselves, all of one address together within a bound, and in the basket for the address too; only a key the database knows counts. In a rush the turn goes by address and network first, and by guest only among those of one address. The basket has a hall and connections of its own. Each press is one statement, and a second one finds what the first did. A failed press says that nothing was kept and holds the same press again; where the answer was lost it says that nobody can tell. Every other page is the same with and without a key. `basket` is a new name in the plan, beside order, choices and search in one view. The check of the site's logins names both.

## Differs from the design, and why
- "Empty and forget me" stands on the basket's page, one press from every page, and not on every page: the read wants those the same with and without a key.
- The 30 days begin with the last use of the basket, not with the last page looked at, for the same reason.
- No dates, forms or answers yet: nothing asks for them before C6 and C7. New guests are counted by address in memory, gone with the process; the 2,000 a day also in the database. The 2 MB a day for an address are not counted: at 20 new guests an hour and 50 lines each the 256 MB hold instead. Staff are not told at half of a figure.

## Times, middle and 95 of 100, in ms
- A page of 24 without baskets 56 (70), with them 55 (74). First thing kept 20 (39); a press 14 (29); a basket of one line 33 (58), of fifty 107 (147).
- **Staff beside all three halls full** (searches over 5,000 records, pictures, baskets of fifty lines, 10,000 calls a minute, three runs of 30 seconds): alone 83 (104), beside 88 (121), each the mean of the runs. **The middle is 6 of 100 slower, within the tenth of the design; at 95 of 100 it is 17 slower, over it.** To be proved on the server of a real site (C13).
