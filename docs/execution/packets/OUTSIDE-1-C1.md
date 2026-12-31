# OUTSIDE-1-C1 — the pages of an open door, by host and address, and `staff site`

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-C1` from `packet/OUTSIDE-1-A8` 7c42a63440. Pieces C1 and C2 of `docs/design-notes/OUTSIDE-1-SITE.md`. Critical: outside access, company separation, migration.

## FOR THE OWNER, checked against migration `0413` (its number is provisional)
**Everything stays closed.** The login has no password, no installation lists or starts the process, no host is written, and the word `outsideDoor` is stored for no company, seed or demo. Tests alone start the site, on a port of their own machine. Opening a real one stays a yes of its own.
- **New table** `outside_sites`: which web address belongs to which company, and its language. No login may read or write it; only the installer's command does.
- **Two new functions for the visitor's login**, and no other right for anybody: `outside_site` (is this site open; its company's name, look and first page) and `outside_page` (title and parts of one page of an open door). Neither is told a company: the host says it. `north_star_visitor_sessions`, which cannot sign in, holds that login's rights and so these two as well, as before with its three.
- **Helpers in the database, which no login may run:** `outside_host_apart` (no passkey's domain stands above a host), `outside_door_at` (the open door of a host), `outside_site_now` and `outside_page_now` (what the two functions do inside), `outside_pages` and `outside_says` (what the plan holds of pages, and how a value is said), `outside_plan_says` (writes both when a plan is made), `outside_decision_words` (the sentence about the look). Written again: `outside_read`, `outside_company`.
- **New command `staff site-host`**, for the installer: writes the host of a company. It refuses the host of another company and one below a domain of passkeys.
- **New command `staff site`**: serves the pages with the visitor's login alone. It writes nothing.
- **New settings, only for that process:** `SITE_ORIGIN`, `SITE_RESTORE_NUMBER`, `SITE_VISITOR_DATABASE_URL`, `SITE_TLS_KEY_FILE`, `SITE_TLS_CERT_FILE`, `SITE_KEY_FILE`, `SITE_BIND_ADDRESS`.
- **New in the plan of a door:** two columns of `outside_plans`, the pages and the look.
- **Changed for what goes out once a door is open:** a company's own date with a time can now be shown, with the hour of its place; a text that a form offers as a choice goes out in its words and never by its code; a field that ever held a proposal of a price rule, or a copy of one, stays kept off. The words an owner signs now say that the look is not covered by the yes.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** "Outside page", "Show outside" and "Look", as Customize has them. No new block, page, engine or kind of change. Database, reader and process know kinds of parts and of fields only; proved on made-up types.

## Built
- **C1.** The plan of a door now holds its pages, made with it from the worker's note: parts in their order, words that stand twice, cards or table. `outside_page` tells a part only while it goes out, and asks the door again before it answers. `outside_site` answers nothing for an unknown host, a wrong restore number, or a host on or below a passkey's domain.
- **The four conditions from the read of A8.** (1) The reader gives the hour of the place, as it was entered, and says which date-times are a day alone. (2) What it leaves out stands there with label and kind, without a value. (3) A text offered as a choice goes out in its words; a code without words is left out. (4) Built, for it was a small change: the walk over former costs also follows where a price rule kept its proposals. The preview and the site draw the same page from the same record, compared letter by letter but for the addresses.
- **C2.** `apps/api/src/site-*.ts`, started from a file of its own, so that nothing of the application for staff is loaded; a test compares its imports with a closed list. Addresses, key file, headers and the browser's five minutes for pictures as sections 2 to 4 of the design say. Every page works without script.

## Differs from the design, and why
- `outside_page(host, address)` is not given the restore number: the site asks it with `outside_site` at every request, and a door of an old number is dark by itself.
- `none` and `shortly` tell the language alone, not the company's name. A wrong address, a hidden record, a closed door and another host get one page, the same to the byte.
- A button to a page for customers is not told: those pages have no address yet.
- One process serves one host. A page shows its pictures before its other values, and every picture loads when it comes near the screen, not the first two at once.
- The site's own words on the two pages from memory are English until C13.

## Ran and passed on this text (sandbox, Node 22.22.2, PostgreSQL 16)
- **PostgreSQL, 24 files, 240 cases**, at most three at once: all fourteen `outside-*`, two of them new (`outside-site` 13, `outside-site-browser` 1), `application-grants`, `migrations`, `trust-substrate`, `staff-chat-deployed`, `staff-housekeeping`, `staff-housekeeping-work`, `staff-worker-link`, `staff-worker-link-w2`, `staff-worker-wake`, `three-in-one-service`. After most of them only this moved: the two pages from memory are drawn by the shared part. The four files that draw a preview, and those of the site, ran again after it.
- **The browser** (`outside-site-browser`, installed Chromium, no script allowed): both pages, one record by the keyboard, pictures, 1,280 and 360 points wide; nothing is asked of another host, no trouble in the console, no cookie, under 150 KB before the pictures.
- **Unit and integration files that name a changed file or hold a list this packet touches**, 29 files, all cases. `logistics-discovery` was red once on the full machine (a compile over its 90 seconds) and green alone. New: `site` 12.
- **Architecture suite:** 55 files. 54 of them: 516 cases green, four red as known, for they need a real Docker (three in `dependency-boundaries`, one in `repository-hygiene`). `test-lock-observability`: 18 green, and the two known ones red, for this sandbox runs as root; two of its cases, scans of all sources, take minutes here, on the base commit as well.
- **Controls, 43, each red for its own reason and back:** the 13 of this packet (every one named in rows C1 and C2, a host below a passkey, the former proposal); 22 of CUSTOMER, LINES, PICTURES, VISITOR and WHOLE whose lines moved from `0412` to `0413`; one of HARDEN-1 that quoted the list of services; seven whose test changed.
- Both parts of the types, lint whole (after it only the files changed since), prettier of the changed files, boundaries, the schema snapshot made anew and compared, release, lineage, demo release, language coverage by `preflight-language-coverage.ts`, `regen-shared --check`, `check-expected-red.sh` (8,866), new document names.

## Times, middle and 95 of 100, in ms (target of section 14: the server within 300, six at once)
| | one at a time | six at once |
|---|---|---|
| Database: page, records, one record, picture | 11 (13), 20 (22), 22 (26), 10 (11) | 23 (28), 41 (67), 43 (59), 20 (31) |
| The site: first page with 24 cards | 38 (42) | 72 (126) |
| The site: a page with three views | 84 (93) | 148 (174) |
| The site: one record; a picture | 30 (38); 17 (20) | 56 (65); 33 (41) |

## Changed in older tests
What the reader leaves out now stands there without a value, so the tests of VISITOR, LINES and PARTS expect its label and kind where they expected nothing, and still that no value is told. The closed lists of rights name the two functions. The refusal of a company's own date with a time in a view became its proof.

## Not checked, and known
- Loading on a slowed phone (C13), many visitors at once and limits (C4), a screen reader. "More" is a sentence until C3.
- The terms an owner signs do not name the host, for it may be written later than the yes. To be decided before a real site opens.
- A former price proposal is found in the releases that were live. What a person typed over from it elsewhere nobody can know, as with costs.
- In a table a picture stands before the other values, also where the design puts it later.
- A company that moves to another host leaves its old one free for another company at once.

## Next
One read by somebody else, then C3 and C4.
