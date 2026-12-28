# OUTSIDE-1, slice 5 · The window, the two logins, opening and closing

Status: DESIGN, 28 December 2026, not read by anybody else yet. Nothing is built and nothing was run. Tier: **Critical** (outside access, company separation). Read on `packet/OUTSIDE-1` 2033ef3df0; batch 283 on
ca55169412, not merged. `pp` = `packages/postgres-provider/src`, `cm` = `packages/canonical-model/src`, `rt` = `packages/runtime/src`; four digits and a line = `db/migrations`.

## 1. In short

- **No copy of the records.** The window is a narrow way through, not a second set of data: one database function gives the chosen fields of the chosen records as they are now. Only small pictures are copies. This
  changes rule 2 of `OUTSIDE-1.md`; section 6 says why, and what it costs.
- **A door** for each company and audience (everyone, customers). An owner opens it with a passkey over the exact list of what goes out; any owner closes it with one press. Today's design can show **less** than was
  signed at once, and **never more**.
- **Two new logins** without a right to any table: each may run its own few functions. **No new tick for roles.** Only an owner opens.
- **First piece:** a field that once held a cost is refused. No login, no migration. It closes the gap named in `OUTSIDE-1.md`, section 6.

## 2. What the repository has today

| Needed | Today | What follows |
|---|---|---|
| A login that may only run functions | `north_star_contact`: no table, its functions one by one (`0116:3-7`, `:248`, `:478`). Its process checks at the start that it is that login, is in no group and has no special power (`apps/api/src/staff-main.ts:680-694`) | The same, twice |
| Asking the sender again at each read | `contact_live_grant` (`0116:172-193`): account, right, record, release, time | The same questions, but **without its locks** (`:178-185`), and not its clock, which every caller takes in turn: visitors must not queue with staff |
| A link after a new design | It ends: release and fence must be the same (`0116:188-190`) | Too strict for a site that stays open (section 4) |
| A person's signed yes that goes on | Standing authority (`0245`): signed by its holder, a list of rights, one live at a time; suspended when the holder loses a right, the seat or the account (`:168-180`, `:283-301`), never live again by itself; any owner ends it (`:376`) | **Copy this pattern.** The table itself hangs on a schedule and a robot, so it is not reused; its two questions about the holder are (`:148`, `:154`) |
| A passkey over exact terms | A list of kinds, each with its reader of terms and its consumer (`0092:3-16`). Emails to customers came in that way (`0284:417-421`). The staff worker applies the yes | One more kind |
| The right to share | On the owner's seat only for fields of a customer link (`0233:16-40`); a role has it for papers (`0379:229-238`) | Neither fits. Here the **signed list** is the permission |
| Which fields are kept from somebody | Agreed prices and costs are known only to the application (`rt/agreed-prices.ts:430`; the database says so itself, `0379:269-274`), which leaves a note under a release and a version of rights (`0379:275-315`) | The application leaves a note for each release too |
| Company separation inside such functions | Row security of the record tables names only the staff login (`pp/module-storage-materializer.ts:2328-2378`). The functions of today run as the installer, so they rest on their own conditions | The reader gets an owner that row security does hold (section 3) |
| The cost of looking up the design | A list of fifty links took twelve seconds, because each looked up design and tables again (`0393:3-6` in batch 283) | A stranger's read must never open the design: a **plan** is made once for each release |
| Rules that were taken off | `formerStarts` knows only starting values (`pp/former-starting-values.ts:166`), not what a button, a fill, a step or a bill to an own company copied (`cm/outside-view.ts:267`) | It is **not enough** for costs. Section 8 |

## 3. The tables, and the two logins

Every table carries tenant, environment and company, has forced row security, and gives nobody a right to it. Functions alone reach them.

| Table | Holds | Emptied |
|---|---|---|
| `outside_doors` | Company, audience, holder, state (prepared, live, suspended, ended), **what was signed**: pages, views, each part with its label, stages, condition; the rights the holder needs; proof; restore number; who stopped it and why. One live row for each company and audience | Never: it is the record of who opened what. It holds no data of a record |
| `outside_notes` | For one release: the fields that ever held a cost, and the rights each view rests on. Written by the staff worker once the release is verified | With its release |
| `outside_plans` | For one door and one release: what may go out **now**, with the names of tables and columns; and what was left out, with the reason | Replaced by the next; gone when the door ends |
| `outside_names` | A random name of 128 bits for a record in one view (later also a picture), made the first time it is shown: the only thing a visitor's read writes, once for each shown record. **The record's own number never goes out** | 30 days after its door ended |
| `outside_pictures` (piece 4) | Small copies, by the digest of the picture they were made of | When no name leads there; all of a company when its doors end |

Nobody can write a plan. A function makes it itself, from the verified release, the signed list and the note; it takes no name of a table or column from a caller. The holder's signature stands over the list, so a
fault in the staff application cannot widen it either.

| Login | May run, and nothing else |
|---|---|
| `north_star_visitor` | `outside_records(door, view, after)` · `outside_record(door, view, name)` · `outside_lines(...)` · `outside_picture(...)` |
| `north_star_customer` | The same four, each with the session of the signed-in person (section 7) |

- **What a page may send:** the name of the door, of a view, of a record, and where to go on. Never a company, customer, field, order or condition. The functions set tenant and company themselves from the door and
  ignore what the connection carries. The process also gives the restore number, as contacts do (`0116:480-488`), so a backup from before a closing cannot open the door again.
- **A mistake in a page** meets a login without tables, in a process that knows no other login. Even somebody who can send any command as this login reads only what the open door shows. They could make the server
  slow; section 10 says what limits that.
- **Two layers inside.** The outer function asks the door, the holder and the plan. The inner one builds the read from the plan. It is marked as read-only, and is owned by a new role nobody can sign in as, a member
  of the staff storage role as in `0027:9-10`, so that row security holds tenant and environment there too. Company and customer stand in the condition. *This would be the first function here with another owner; if
  piece 3 shows that row security does not hold it, that is reported before anything goes on.*
- **Passwords.** The migration makes the login without one, as today (`0116:3`). Whoever runs the installation sets it on the server and gives it to that one process, as `CONTACT_READER_DATABASE_URL` today
  (`docs/operations/staff-signin.md:191`). Each service gets only its own setting (`apps/api/src/staff-services.ts:24-38`); both new ones join the list of those that face the internet (`:49`). The repository holds none.
- **Limits:** at most 6 connections for the login and 4 in its process, 2 seconds for a statement and 5 for a page, 24 records or 100 lines at once, one page after another without a total count. The limit for each
  address belongs to slice 6: there is no address before.
- **The answer** is empty for a wrong name, a closed door, another company's record and one that is not shown any more, with the same words.

## 4. Opening and closing

- **Who opens.** A person on the owner's seat (`standing_is_owner`, `0245:148`; never a robot or the assistant). No role can get it now; a tick could come later as a yes of its own.
- **What the passkey stands over** (new kind `openOutside`, one door at a time): company, audience, release, each page with its words, each view with its type, the label of every field, link and line field, every
  amount named once more, the stages, the yes-or-no field, and since when the site was closed. Beside it, not signed because it changes by the hour: how many records that is now, and a link to "See it as it stands
  now". The terms are read again when the yes is applied; if they changed, nothing opens.
- **The closed door before the owner's yes.** Three locks, each enough by itself: the kind answers only after the installer has stored the word `outsideDoor` for this company's installation, with the owner's ruling
  (as `stockDifferences`, `0299:22-25`); the logins have no password; and until slice 6 no process serves a page.

| What happens | What the site does |
|---|---|
| An owner presses "Close" | Closed with that commit, without a passkey and without the worker. Every read that begins later gets nothing |
| The opener loses the seat, the account, the company or a needed right | Suspended in the same commit, and it stays so when the right comes back. Another owner opens it |
| A new design is approved | Dark from the switch until the worker has checked it and made the plan. Then open again **by itself** with what stands in **both**: signed, and in today's design |
| The design shows less: a field, stage, part of a page or view is gone | Gone at once |
| The design shows more, or another audience, link or condition | The new part waits for a signature; a view with another audience, link or condition shows nothing until then. Staff see "2 changes wait for your yes" |
| A backup is put back | All doors closed: another restore number |

Where staff see it: on the pages of Customize that already preview a view and a page: open since when, by whom, what was left out and why, and Close. Customize is the platform itself, so no page is made by hand. Two
entries for the shared catalogues follow in piece 6: doors as something that can be listed (`engine-sources`), and "a site was closed" as something that happened (`engine-facts`), so a company can be warned by its
own rule. **The opener leaves:** nobody can be warned after the fact. The page that ends an account says it first: "The site of this company closes with it."

## 5. When something changes

| Change | Read live (advice) | With a copy |
|---|---|---|
| A record, its stage or its yes | The next read shows it | The commit that changes it must also mark the copy, whoever writes |
| Merged, archived | Gone with that commit: the condition asks for it | A copy to remove in the same commit |
| A field is hidden: from a role of staff, or from the holder | From a role: nothing, the site goes by the holder. From the holder: the door is suspended | The door is suspended; the copies must also go |
| A linked record changes | The next read shows it. Archived: "not available" | Every copy that names it must be found and made again |
| A price with a date | A stored price is shown as it stands. What it costs on a day is a question of slice 4, never a value here | The copy is old at midnight although nothing changed |
| **The worker stops** | Records go on. A new design keeps the site dark: "Back shortly" | The window ages; past a limit "ask us" |

## 6. Is a copy worth it?

| | A copy | Live, through a narrow function |
|---|---|---|
| A mistake in a page | Reaches only the copy | Reaches only what the open door shows. **Equal** |
| A mistake in our function | **Better:** the function has no way to a record table; the maker of copies has | One function builds a read of record tables. Smaller than a maker of copies, but asked by strangers |
| Something stays visible too long | The main danger: records are written by the application (`pp/module-runtime-interpreter.ts:17464` and others) **and** by functions of the database (`0127`, `0203`, `0264`, `0317` ...), so each shown table, its lines and its linked tables need a trigger, on tables that tenants share | **Better:** there is nothing that could be old |
| Load from outside | **Better:** small, with its own index | The staff database does the work, under the limits of section 3 |
| Values worked out when read | **Better:** the ordinary reader gives them all | Totals and formulas are worked out in the application (`rt/calculated-display.ts:57`, `pp/module-runtime-interpreter.ts:27496`). They are **refused at opening** until piece 6. Stored calculations work (ADR-0094) |
| Customers | Needed a live reader anyway, or all orders of all customers a second time | The same reader |
| To build and run | A worker that reads as an absent person; door, rows, queue, triggers, worker, cleaning, **and** a live reader for customers | Door, plan, one reader |

**Advice: live, for both.** It is as safe against a mistake in a page and safer against the likelier fault, that something withdrawn is still there. It is weaker in two things: load, and a fault in the reader
itself. The first is measured before piece 3 is done, on 100,000 records with 200 shown: if a page takes over 50 ms, the shown yes-or-no field gets an index. If that is not enough, or the shop moves to a server of
its own, a copy can be put **behind the same function**, and door, plan and pages stay. It would hold the values as written text, the name and never the number, and also the release, the version of rights and its age.

## 7. Customers

- **How a person belongs to a customer.** A contact's account stands for one record in one company (`0116:15-23`). Either that record **is** the customer (it is of the type the views belong to), or one link leads
  there, declared once for the design: the idea of `PORTAL-KIOSK.md`, 3.5. The customer is written down when staff let the person in. Each read asks again whether the link still says the same. If not, that person's
  access ends, and staff decide anew: whoever moves to another firm sees neither. A customer who was merged counts as changed.
- **One function, one question.** `customer_records(door, session, view, after)` asks in this order: session, not ended, right restore number; the account and its current passkey; access not taken back; contact and
  customer not archived; still the same customer; the door for customers open, holder and plan good; then the records of this view **whose link names this customer**, in the shown stages. `customer_record` and
  `customer_lines` ask all of it again and then for one name. "What waits for you" is a question of its own in slice 7, not a filter of these.
- **Lines and linked records** (visitors too): lines come only through their record, after it was found, by their number, at most 100. A linked record is one step away, in the same tenant and in this company or
  shared by all, and not archived; only its chosen fields come along, never its number.
- **Whose rights.** The holder's, never the customer's: a contact has no role. The note of a release says which rights each view rests on: read the type, its lines, its linked types and files, and the price lists
  where the field is an agreed price. The database asks at each read whether the holder has them all. A person who sees only their own records of a type cannot carry a view of it.
- **What stays for slice 7:** inviting somebody without a sent paper (today an invitation needs one, `0116:35`), the sign-in itself, how long it lasts, and a line in the record of accesses for each record a customer
  opens. Strangers' reads are not written down.

## 8. Costs

1. **Today's design:** what tells a cost is never offered (`cm/outside-view.ts:305`), and the compiler refuses such a view.
2. **What was once a cost.** Every release that was live is walked in order. Known costs go along; to them come the costs of that release and all it makes of them (starting values, formulas, copies by button, fill,
   step, exchange, own-company bill). What was in the list stays in it. So a field filled under a rule of last year is known, also when a later rule passed it on. Refused with the name of the rule and the release:
   in Customize (piece 1) and at each plan (piece 2), where it is left out and said, never shown.
3. **A price with a mark-up** stays offered, unless the same field once held the bare cost. Emptying a field does not clear it; a company makes a new one.
4. **Not known, ever:** a cost somebody typed, a company's own code wrote, or that stands in a text. There the signature stands over each amount by name.

## 9. Pictures

- **Never the original.** A small copy (longest side 800 points) is made from the pixels, so the place and the device that a phone writes into a photo do not go along. Today a picture is sent as it was put in
  (`OUTSIDE-1` record, Limits).
- `jpeg-js` is already here and reads JPEG (`pp/document-content.ts:2`, `:76`); it can write them too (*not tried*). PNG is only checked here, not turned into pixels: until piece 4 has a way without new software,
  such a picture is left out, and staff are told. The staff worker makes the copies, never a visitor's request; until one is there, its place is empty.
- **The address** is a random name from `outside_names`: no record, file name or company in it. Another photo has another name. Each request asks the door and whether the record still shows this picture. What a
  browser already has stays there: kept five minutes at most, and nobody can call that back.

## 10. What can go silently wrong

Each line about permission or company separation gets a break-it control in its piece; the test must fail for that reason alone.

| Danger | What stops it | The control takes out |
|---|---|---|
| Open although closed or suspended | Each function asks the state first | the state |
| Open under somebody who lost the right | Suspended in that commit, and asked again at each read | the trigger; then the question |
| Another company's records | Company from the door, in every condition, also of lines and linked records | the company, once for each of the three |
| Customer A sees B | The customer from the access, compared with the record's link and the contact's link | each comparison |
| A login may do more than it should | Compared with a closed list of **effective** rights, what everybody may do included. The test of today sees tables only (`test/postgres/application-grants.test.ts`) | adds one grant |
| More goes out than was signed | Plan = signed and today's design, in both | takes today's design alone |
| The yes was for something else | The terms are read again when it is applied | that comparison |
| A former cost | The note is needed for a plan; without it the site is dark | the list of the note |
| A backup opens a closed door | Restore number | that comparison |
| An error, or an unknown choice, tells something | An unknown stage or choice is left out, never its number. Errors reach the page as "not available", values stay out of the server's log (as `0116:5-7`) | test only |
| Work from outside holds up staff | The new logins share no lock with staff: piece 3 gives each login only the lock functions it needs | test only |
| Slow for staff | Limits of section 3, measured in piece 3 | test only |

## 11. The pieces

Sizes are estimates, code and tests apart. One read by somebody else after each from piece 2 on, and one full run at the join.

| # | What there is at the end | Migration | Size | Proof |
|---|---|---|---|---|
| **1** | **"This field once held what an item costs"**: refused under "Show outside", for a field, a line and a linked record, with the reason; a view that stands already is named in the preview | none | 250 + 300 | A made-up type: rule on, record saved, rule off, view refused; the same through a button, a fill and two rules in turn. A price with a mark-up stays |
| 2 | **The door**: an owner signs, sees "open", any owner closes. Nothing can be read through it, no login | doors, notes, plans, the kind | 800 + 700 | Real passkey path; right, seat and account lost; two owners at once; new, narrower and wider design; backup |
| 3 | **The visitor's login** reads records of a view for everyone: plain and stored fields. Only tests use it | login, names, reader, lock functions | 600 + 700 | Signed in as that login: every other function and table refused; two companies, two tenants; time on 100,000 records |
| 4 | Lines, linked records, small pictures | pictures | 500 + 500 | Record not shown gives no lines; archived link; changed photo; place data gone |
| 5 | **The customer's login** and its three questions; access and sessions, made by tests until slice 7 | login, access, sessions | 600 + 700 | A and B in one company; contact moved, merged, archived; passkey replaced |
| 6 | Totals and formulas of a record; doors in the two catalogues (after batch 283) | reader widened | 500 + 500 | The same figure as staff see, to the cent |

- Then slice 6 can put an address before pieces 3 and 4, and slice 7 a sign-in before 5 and 6. The link from contact to customer is a new sentence of the design; it comes with slice 7, before a real person signs in;
  piece 5 takes the case where the contact is the customer.
- **RULE ZERO.** No engine here names a record type, page or trade; the proofs are on made-up types. No fifth catalogue.
- **What batch 283 changes for this.** Its migrations end at `0393`; ours take their numbers at the join. It repeats the functions that judge a customer's link (`0393`), so nothing here changes those. `0245`, the
  services, the outside reader, `agreed-prices.ts` and `former-starting-values.ts` are the same there.

## 12. For the owner

1. **Reading live instead of from a copy.** You were told a stranger reads only a copy. *Advice: yes, read live through the narrow way.* Something you take off is then gone at once.
2. **Two new logins to the database** for the outside, without a table, and the new passkey step "Open the site". *Advice: yes, built and tested, not used.*
3. **Only an owner opens; any owner closes with one press.** *Advice: yes. No tick for roles until a company asks.*
4. **If the owner who opened it leaves, the site closes** until another owner opens it. *Advice: yes; the page that ends an account says so first.*
5. **A changed design:** less is shown at once, more waits for a new passkey. *Advice: yes.*
6. **How long a customer stays signed in** without the passkey (slice 7). *Advice: 30 days after the last visit; paying, approving and signing always ask.*
7. Later, each by itself: the word `outsideDoor` for a real company, and the moment its site opens.

## 13. Not verified

- That today's functions pass row security as the installer (inferred: no migration gives a function another owner); whether it holds one with another owner, and whether the installer may give it one.
- Whether six connections and two seconds are right for real visitors; every size in section 11; the speed of any read; how long the walk through old releases takes for a company with hundreds (it is kept for each process, as today).
- How the plan function reads the outside part of a release: today's reader knows three parts, not the surfaces (`0325:165`).
- Whether a company can hide a field from the owner's own seat. If so, the note must name it as a right that is missing.
- Writing JPEG here; which code takes a database lock by itself as a staff login (53 lines of the application name one).
