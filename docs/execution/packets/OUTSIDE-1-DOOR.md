# OUTSIDE-1-DOOR — the door: an owner opens a company's outside pages with a passkey, any owner closes them

Status: BUILDING
CI tier: pull request

## FOR THE OWNER, one sentence each, checked against migration `0395_outside_door.sql`
- Rights of roles: none are added, none are wider.
- Tables: no login may read or write any of the three new tables.
- The passkey kind `openOutside`: an owner opens the pages of one company for one group of people, everyone or its customers.
- The installer's word `outsideDoor` is off, and without it nothing is offered, written down or opened.
- The staff login may run `outside_door_prepare`: an owner writes down exactly what is to be signed, and this opens nothing.
- The staff login may run `outside_door_close`: any owner closes at once, without a passkey.
- The staff login may run `outside_door_shown`: people of the company read whether its pages are open, who opened them, and what is left out and why.
- The identity login may run `outside_door_offered`: is the installer's word stored, yes or no.
- The identity login may run `outside_door_holders`: whose account holds which pages open, for the page that ends accounts.
- The worker's verifier login may run `outside_note_due` and `outside_note_write`: it writes down what a design that went live shows.
- `outside_suspend_lapsed`, run by the database alone (triggers on memberships, roles, grants and accounts), closes the door when its opener loses something it needs.
- `outside_suspend_archived`, run by the database alone (a trigger on the change documents), closes the door when its company is archived.
- Still closed: no login for outside, no function that gives a record, no process that serves a page.

**RULE ZERO.** Which blocks make this, and can a company build the same without us? The page and the view it signs are the blocks
"Outside page" and "Show outside"; signing is the general "read it and say yes" step. The engine names no record type, page or trade.

## What an owner sees and does
1. In the preview of an outside page: "Closed. Nobody outside was ever shown these pages." and "Open for everyone".
2. They press it, and read on Decisions: each page with its address, words and buttons; each view with its records, condition, stages,
   fields and choices; every amount once more; that what people or the company's own code write is seen at once; that the order can change.
3. They confirm with the passkey, and the worker opens it. The preview then says who opened it and when, and what is left out and why.
4. Any owner presses "Close now". A new design shows less at once and never more; more waits for a new yes.

## Where the design was left, and why
- The migration is 0395, not 0404: the runner and the list of migrations refuse a gap. It is renumbered at the join.
- Digests come from the worker's note, for only the application knows how the parts of a design hang together.
- Pictures, lines and linked records are not signed until their piece. A kind of part nobody named stays in, or makes no note at all.
- The number of records waits for piece 3, which has a reader. Without a restore number nothing opens.
- A view waits if no open page shows it. A button waits with its page; one to the other people's pages goes out while their door shows it.
- What a button and a heading say, and what the design fills a field with, belong to the digest.
- **An archived company** can exist (its ordinary "Archive"), so its doors are suspended in that commit, and a company that comes back
  opens nothing. It is also asked at each use, from the place the plan names. The real press is in `companies-together-rights`.
- `outside_out` is the one answer to "what goes out now"; piece 3 must read that and never a plan.
- That an owner is also of the company they open is asked, but no test can take it apart: an owner's seat always holds for all companies.
