# OUTSIDE-1-C1 — the pages of an open door, by host and address, and `staff site`

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-C1` from `packet/OUTSIDE-1-A8` 7c42a63440. Pieces C1 and C2 of `docs/design-notes/OUTSIDE-1-SITE.md`. Critical: outside access, company separation, migration.

## FOR THE OWNER, checked against migration `0413` (its number is provisional)
**Everything stays closed.** The login has no password, no installation lists or starts the process, no host is written, and the word `outsideDoor` is stored for no company, seed or demo. Tests alone start the site, on a port of their own machine. Opening a real one stays a yes of its own.
- **New table** `outside_sites`: which web address belongs to which company, and its language. No login may read or write it; only the installer's command does.
- **Two new functions for the visitor's login**, and no other right for anybody: `outside_site` (is this site open; its company's name, look and first page) and `outside_page` (title and parts of one page of an open door). Neither is told a company: the host says it. `north_star_visitor_sessions`, which cannot sign in, holds that login's rights and so these two as well, as before with its three.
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

DRAFT_TESTS
