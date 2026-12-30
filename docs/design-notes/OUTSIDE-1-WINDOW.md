# OUTSIDE-1, slice 5 · The window, the two logins, opening and closing

Status: DESIGN, 28 December 2026. An independent security read said "change first"; this is the corrected text. Pieces 1 to 4 and 6 are built, and what building them taught is written in here. Tier: **Critical** (outside access, company separation). Read on `packet/OUTSIDE-1` 2033ef3df0; batch 283 on
ca55169412, not merged. `pp` = `packages/postgres-provider/src`, `cm` = `packages/canonical-model/src`, `rt` = `packages/runtime/src`; four digits and a line = `db/migrations`.

## 1. In short

- **No copy of the records.** The window is a narrow way through, not a second set of data: one database function gives the chosen fields of the chosen records as they are now. Only small pictures are copies. This changes rule 2 of `OUTSIDE-1.md`
  (section 6). What staff type into a shown field, or mark as shown, is public at once.
- **A door** for each company and audience (everyone, customers). An owner opens it with a passkey over the exact list of what goes out; any owner closes it with one press. A changed design can show **less** than was signed at once, **never more**,
  and what it once dropped does not come back without a new passkey.
- **Two new logins** without a right to any table: each may run its own few functions. **No new tick for roles.** Only an owner opens. **First version:** pieces 1 to 3 of section 11; the first refuses a field that once held a cost.

## 2. What the repository has today

| Needed | Today | What follows |
|---|---|---|
| A login that may only run functions | `north_star_contact`: no table, its functions one by one (`0116:3-7`, `:248`, `:478`). Its process checks at the start that it is that login, is in no group and has no special power (`apps/api/src/staff-main.ts:680-694`) | The same, twice |
| Asking the sender again at each read | `contact_live_grant` (`0116:172-193`): account, right, record, release, time | The same questions, but **without its locks** (`:178-185`), and not its clock, which every caller takes in turn: visitors must not queue with staff |
| A link after a new design | It ends: release and fence must be the same (`0116:188-190`) | Too strict for a site that stays open (section 4) |
| A person's signed yes that goes on | Standing authority (`0245`): signed by its holder, a list of rights, one live at a time; suspended when the holder loses a right, the seat or the account (`:168-180`, `:283-301`), never live again by itself; any owner ends it (`:376`) | **Copy this pattern.** The table itself hangs on a schedule and a robot, so it is not reused; its two questions about the holder are (`:148`, `:154`) |
| A passkey over exact terms | A list of kinds, each with its reader of terms and its consumer (`0092:3-16`). Emails to customers came in that way (`0284:417-421`). The staff worker applies the yes | One more kind |
| Which fields are kept from somebody | Agreed prices and costs are known only to the application (`rt/agreed-prices.ts:430`; the database says so itself, `0379:269-274`), which leaves a note under a release and a version of rights (`0379:275-315`) | The application leaves a note for each release too |
| Company separation inside such functions | Row security of the record tables names only the staff login (`pp/module-storage-materializer.ts:2328-2378`). The functions of today run as the installer, so they rest on their own conditions | The reader gets an owner of its own, with a policy of its own (section 3) |
| The cost of looking up the design | A list of fifty links took twelve seconds, because each looked up design and tables again (`0393:3-6` in batch 283) | A stranger's read must never open the design: a **plan** is made once for each release |
| Rules that were taken off | `formerStarts` knows only starting values (`pp/former-starting-values.ts:166`), not what a button, a fill, a step or a bill to an own company copied (`cm/outside-view.ts:267`) | It is **not enough** for costs. Section 8 |

## 3. The tables, and the two logins

Every table carries tenant, environment and company, has forced row security, and gives nobody a right to it. Functions alone reach them.

| Table | Holds | Emptied |
|---|---|---|
| `outside_doors` | Company, audience, holder, state (prepared, live, suspended, ended), **what was signed**: pages, views, stages, condition, each part with its digest (section 4); **what was struck since**; the rights the holder needs; proof; restore number; who stopped it and why. One live row for each company and audience | Never: it is the record of who opened what. It holds no data of a record |
| `outside_notes` | For one release: each item it shows with its digest, the fields that ever held a cost, and the rights each view rests on. Written by the staff worker once the release is verified, on its own login (the verifier's), one release after the other | Never: a later plan may need it |
| `outside_plans` | For one door and one release: what may go out **now**, with the names of tables and columns; and what was left out, with the reason | Replaced by the next; emptied when the door ends |
| `outside_pictures` (piece 5) | Small copies, by the digest of the picture they were made of | By the worker, when no shown record has that picture; all of a company when its doors end |

Nobody can write a plan. A function makes it itself, from the verified release, the signed list and the note; it takes no name of a table or column from a caller. **The digests are made in the worker, not in the database:** only the application knows how a
design's parts hang together. So the note is trusted, and the login of the staff application may not write one: a fault there cannot widen what was signed.

| Login | May run, and nothing else |
|---|---|
| `north_star_visitor` | `outside_records(door, view, after)` · `outside_record(door, view, record)`, with its lines · `outside_picture(door, view, record, field)` |
| `north_star_customer` | `customer_records(door, session, view, after)` · `customer_record(door, session, view, record)`, with its lines (section 7) · `customer_picture(door, session, view, record, mark)` (section 9) |

- **What a page may send:** the name of the door, of a view, a record, a field with a picture, and where to go on. Never a company, customer, order or condition. The functions take tenant and company from the door, ignore what the connection carries,
  and leave neither behind on it. The process also gives the restore number, as contacts do (`0116:480-488`).
- **The record's own ID, and no table of names.** So a stranger's read writes nothing, and an ID opens nothing: every read asks again whether the record is shown. Looked up where IDs are made: the forms make random ones
  (`apps/web/src/document-editor.ts:443`), a button works one out from the random key of the press (`pp/docgen-capability-executor.ts:193`). **An imported record's is not random:** it is a digest of tenant, environment, company, type and the *whole
  row*, columns that are not shown included, so that the same file finds it again (`pp/record-file-import.ts:363-372`). Such an ID must not stand bare on a public page. **Therefore** the site's process (slice 6) writes every ID enciphered, with a key
  from its own settings: still no table, no write.
- **A mistake in a page** meets a login without tables, in a process that knows no other login. Somebody who can send any command as this login gets **from the records** only what the open door shows. PostgreSQL's own catalogues show every login
  more: names of logins, tables and functions, the text of functions, how many rows a table has by estimate. Names of our tables and columns are digests (`packages/compiler/src/storage.ts:3511`) and tell no word of a company. The text of functions
  and the estimates can be withheld by taking the catalogue's columns from everybody and giving them to the logins that need them; piece 3 tries it (*not verified*) and nothing rests on it: no secret stands in a function, a name or a comment.
- **Three steps inside.** The outer function refuses any isolation but "read committed" (as `0050:386`), asks door, holder and plan, calls the inner one, and **asks door and plan again** before it answers. The inner one builds the read and cannot
  write; only the outer may call it.
- **Its owner** is a new role that cannot sign in, `north_star_outside_reader`: its own right to read and its own policy on each record table, made by the materializer, and **not a member of the staff storage role**. The check of the storage compares
  every policy exactly (`pp/module-storage-materializer.ts:4326`), so it learns both, and the tables that exist get them in the same step. **Tenant and environment then have two layers, the policy and the condition. Company and customer have one, the
  condition**; for it stand the controls "another company's records", "customer A sees B" and "a linked record of B" in section 10. *It is the first function here with an owner of its own; if the policy does not hold it, piece 3 stops and says so.*
- **Passwords.** The migration makes the login without one, as today (`0116:3`), and the repository holds none. Whoever runs the installation sets it on the server and gives it to that one process, as `CONTACT_READER_DATABASE_URL` today
  (`docs/operations/staff-signin.md:191`). Each service gets only its own setting (`apps/api/src/staff-services.ts:24-38`); both new ones join the list of those that face the internet (`:49`).
- **Limits that hold:** 6 connections for the login, set by the server; 24 records or 100 lines at once, set in the function; and a job on the server that ends sessions of the two logins that are open longer than 5 minutes, idle in a transaction for
  10 seconds, or busy for 5. The login can change its own time limits, so those (2 seconds) are only manners, not protection. The job runs with the staff worker; if that stops, the 6 connections remain. A limit for each address comes with slice 6.
- **The answer** is empty for a wrong ID, a closed door, another company's record and one that is not shown any more, with the same words.

## 4. Opening and closing

- **Who opens.** A person on the owner's seat (`standing_is_owner`, `0245:148`; never a robot or the assistant). No role can get it now; a tick could come later as a yes of its own. Today's rights to share are for links and papers (`0379:229-238`).
- **What the passkey stands over** (new kind `openOutside`, one door at a time): company, audience, release, each page with its words, each view with its type, stages and condition, every amount named once more, and since when the site was closed.
  For **each part a digest of what it is**: kind, label, type, choices with their words, the calculation and all it is made of, **what the design fills it with** (a starting value, a copy by a button, fill, step, exchange or bill, or a value that a step or a button holds itself), the target of a link, the stages;
  of a button and of a list of records also the words people read there. What a person or the company's own code writes into a field is not followed, and the terms say so, as in section 8. Each page's address stands in the terms in words. **The order** of parts and fields and the company's name at the head of a page are not signed, and the terms say so in the same sentence. How many records that is now, which would stand beside it unsigned, needs a reader of records and
  comes with piece 3; until then the owner looks at the preview, from where they come. Pictures, lines and linked records are **not** in the signed list before their piece, so each needs a new yes then. The terms are read again when the yes is applied; if they changed, nothing opens.
- **Any difference in a digest makes that part wait** for a new passkey. A view waits as well when no page that goes out shows it, and a button when the page it leads to does not go out. A button to a page for the *other* people goes out only while their own door, of the same company, is open and shows that page. A kind of part that nobody named here stays in. This is needed: a choice can be added to a field that is shown (`addChoice`, `packages/customization/src/patch.ts:174`).
- **What a design drops is struck from the signed list for good**: a field, stage, view, page or choice. A field that is made again can get its old identity (`packages/customization/src/label-key.ts:12-13`), and would otherwise be public again
  without a yes. The worker therefore looks at **every** release since its last plan, in order, not only at the newest. Striking a choice leaves the rest of its field open; when it comes back, its
  field waits, as for any choice that was not signed.
- **The closed door before the owner's yes.** Three locks, each enough by itself: the kind answers only after the installer has stored the word `outsideDoor` for this company's installation, with the owner's ruling (as `stockDifferences`,
  `0299:22-25`); it is asked again at each read; the logins have no password; and until slice 6 no process serves a page.

| What happens | What the site does |
|---|---|
| An owner presses "Close" | Closed with that commit, without a passkey and without the worker. Every read that begins later gets nothing |
| The opener loses the seat, the account, the company or a needed right | Suspended in the same commit, and it stays so when the right comes back. Another owner opens it |
| The company is archived | Suspended in the same commit, and it stays so when the company comes back; and it is asked again before anything goes out, from the place the plan names, so no design is opened |
| A new design is approved | **Dark from the switch** until the worker has checked it and made the plan. Then it opens again by itself with what is signed, not struck, and the same today |
| The new design needs a right the opener does not have | The function that makes the plan suspends the door. It does not open again by itself; an owner who has the right opens it |
| The design shows less: a field, stage, choice, part of a page or view is gone | Gone at once, and struck: if it comes back, it waits for a passkey |
| The design shows more, or a part is not the same as signed | That part waits. A view with another audience, link, stage or condition shows nothing until then. Staff see "2 changes wait for your yes" |
| A backup is put back | The doors are closed **only if the restore number is changed**, as it must be for contacts (`docs/operations/staff-signin.md:198`). With the old number, a door closed since the backup would be open again. An installation without a number (`staff contact-provision`) cannot open a door at all |

Where staff see it: on the pages of Customize that already preview a view and a page: open since when, by whom, what was left out and why, and Close. Two entries for the shared catalogues follow in piece 7: doors as something that can be listed
(`engine-sources`), and "a site was closed" as something that happened (`engine-facts`), so a company can be warned by its own rule. The page that ends an account says first: "The site of this company closes with it."

## 5. When something changes

| Change | Read live (advice) | With a copy |
|---|---|---|
| A record, its stage or its yes | The next read shows it: **public at once, without a passkey** | The commit that changes it must also mark the copy, whoever writes |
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
| Values worked out when read | **Better:** the ordinary reader gives them all | Totals and formulas are worked out in the application (`rt/calculated-display.ts:57`, `pp/module-runtime-interpreter.ts:27496`). They are **refused at opening** until piece 7. Stored calculations work (ADR-0094) |
| Customers | Needed a live reader anyway, or all orders of all customers a second time | The same reader |
| To build and run | A worker that reads as an absent person; door, rows, queue, triggers, worker, cleaning, **and** a live reader for customers | Door, plan, one reader |

**Advice: live, for both.** It is as safe against a mistake in a page and safer against the likelier fault, that something withdrawn is still there. It is weaker in load and in a fault of the reader itself. Load is measured in piece 3, on 100,000
records with 200 shown: if a page takes over 50 ms, the shown yes-or-no field gets an index. If that is not enough, or the shop moves to a server of its own, a copy can be put **behind the same function**. It would hold the values as written text,
the record, the release, the version of rights and its age. **Two sentences of `OUTSIDE-1.md` change:** rule 2, "A stranger never reads the company's records", and section 5, the record's own identity never goes out (now: section 3).

## 7. Customers

- **How a person belongs to a customer.** A contact's account stands for one record in one company (`0116:15-23`). Either that record **is** the customer (it is of the type the views belong to), or one link leads there, declared once for the design:
  the idea of `PORTAL-KIOSK.md`, 3.5. The customer is written down when staff let the person in. **Whoever moves to another firm loses the access in the commit that changes the link**, and the reason is stored (as `PORTAL-KIOSK.md:377`), so moving
  back gives nothing back; staff decide anew. The same when contact or customer is archived or merged. Each read asks the link as well.
- **One function, one question.** `customer_records(door, session, view, after)` asks in this order: session, not ended, right restore number; the account and its current passkey; access not taken back; contact and customer not archived; still the
  same customer; the door for customers open, holder and plan good; then the records of this view **whose link names this customer**, in the shown stages. `customer_record`, `customer_lines` and `customer_picture(door, session, view, record, field)`
  ask all of it again and then for one record; the picture also whether this view shows that field. "What waits for you" is a question of its own in slice 7, not a filter of these.
- **Lines and linked records** (visitors too): lines come only through their record, after it was found, by their number, at most 100. A linked record is one step away, in the same tenant, in this company or shared, and not archived; only its chosen
  fields come along.
- **As built by piece 4 (`0397`).** The lines are a part of `outside_record` and no function of their own: one question, one moment, one look before and one after. Of more than a hundred it is said that there are more; there is no next page. A part
  whose right the holder lacks is off, and the page stays. A link that names nothing and one that names what may not be shown answer the same, so the words do not tell that something is linked.
  A linked record needs no yes of its own; the words an owner signs and the form say so. What stays off because the signer lacks a right is said beside the terms before the yes, and is not signed, for it changes with their rights alone
  (`OUTSIDE-1-PARTS`). An address goes out as its one line of text, by the rule for every text; its other parts, the place on a map among them, never.
- **As built by piece 6 (`0399`).** The same reader and the same window, with one condition more: the record's link names this customer. No `customer_lines`: lines are a part of the record, as for visitors. The access (`outside_accesses`) says which account
  stands for which customer of which company, and only ends; the session (`outside_sessions`) hangs on that access and on the passkey. Which customer a contact belongs to is said by ONE function, `outside_customer_now`: today the contact's own record. Slice 7 follows
  the declared link there, and the end in the same commit, the question at each read and the question at the letting-in all follow. A read writes nothing: the process says once in a while that somebody was here (`customer_session_seen`), and that is written at most once a day.
- **A line of another customer.** A line goes out only if each of its links to the customers' type is empty or names this customer: an empty one takes nothing away, for the record says whose it is. A line that is itself of that type must be that customer. Where no
  list says whom such a link names, that view shows no lines. The customer reads that there are more lines, without a number or a reason; the owner reads the rule in the form and in the terms, staff beside the lines of the preview.
  Where the view also shows a number that totals those lines, all three say that the total counts them too. Customize offers no total that is worked out when it is read, so this is a number that a button or a step fills with one.
- **A linked record of another customer.** In a view for customers: if the linked record's own type names a customer of the same type, it must name **the same** customer; if it is itself of that type, it must **be** that customer. Otherwise "not
  available", also when it is reached from a line. With several such links, each one that is filled must fit, and one must be filled. What this costs: where customers and suppliers are one type, an item that names its supplier is not available to a
  customer. Customize says so when the part is chosen; the way out is a field on the line that is filled from the item.
- **Whose rights.** The holder's, never the customer's: a contact has no role. The note of a release says which rights each view rests on: read the type, its lines, its linked types and files, and the price lists where the field is an agreed price.
  The database asks at each read whether the holder has them all. A person who sees only their own records of a type cannot carry a view of it.
- **What stays for slice 7:** inviting somebody without a sent paper (today an invitation needs one, `0116:35`), the sign-in itself, how long it lasts, and a line in the record of accesses for each record a customer opens.

## 8. Costs

1. **Today's design:** what tells a cost is never offered (`cm/outside-view.ts:305`), and the compiler refuses such a view.
2. **What was once a cost.** (At each note of the worker, so also after a go-live and a roll-back.) Every release that was live is walked in order. Known costs go along; to them come the costs of that release and all it makes of them (starting values, formulas, copies by button, fill, step, exchange, own-company bill).
   What was in the list stays in it. So a field filled under a rule of last year is known, also when a later rule passed it on. Refused, naming rule and release: in Customize (piece 1) and at each plan (piece 2).
3. **A price with a mark-up** stays offered, unless the same field once held the bare cost. Emptying a field does not clear it; a company makes a new one.
4. **Not known, ever:** a cost somebody typed, a company's own code wrote, or that stands in a text. There the signature stands over each amount by name.

## 9. Pictures

- **Never the original.** A small copy (longest side 800 points) is made from the pixels, so the place and the device that a phone writes into a photo do not go along. Today a picture is sent as it was put in (`OUTSIDE-1` record, Limits).
- `jpeg-js` is already here and reads JPEG (`pp/document-content.ts:2`, `:76`); it can write them too (*not tried*). PNG is only checked here, not turned into pixels: until piece 5 has a way without new software, such a picture is left out, and staff
  are told. The staff worker makes the copies, never a visitor's request; until one is there, its place is empty.
- **The worker looks in small steps:** one door and at most 500 files, one company and at most 500 copies, then a rest of ten times as long. A picture that is hidden is out of reach at once, with the commit; the row of its copy is taken away
  later, when the round comes to it (`OUTSIDE-1-PICTURES` record, Times). While many copies are being made that takes some 20 to 30 minutes, and longer with more open doors and copies in the whole installation. Whoever builds a real erasing of
  files must take the copy away in the same commit (`platform.outside_pictures`).
- **The address** is made of door, view, record (enciphered, section 3) and field: no file name and no company in it. Each request asks the door, whether the record is shown, and whether this view shows that field. For everyone's pages a browser
  keeps it five minutes at most, then asks again. **For customers' pages nothing is kept (`no-store`)**: the session is not in the address, so the next person at the same computer would see it (`OUTSIDE-1-SITE.md`, section 4).
- **For customers (`0399`, `OUTSIDE-1-WHOLE`).** `customer_picture` goes through the same window: session, access and customer first, then the record by the one reader, the copy, the record once more, and all of the first again. The worker makes a copy only for a record
  whose link names a customer for whom somebody is let in at that company, whatever sessions there are: nobody could ask for another, so it reads no such file, and the copy goes when nobody is left. Until somebody is let in, the preview therefore says "Not made yet".

## 10. What can go silently wrong

Each line about permission or company separation gets a break-it control in its piece; the test must fail for that reason alone.

| Danger | What stops it | The control takes out |
|---|---|---|
| Open although closed or suspended | Each function asks the state first | the state |
| Open under somebody who lost the right | Suspended in that commit, and asked again at each read | the trigger; then the question |
| Another company's records | Company from the door, in every condition, also of lines and linked records | the company, once for each of the three |
| Customer A sees B | The customer from the access, compared with the record's link and the contact's link | each comparison |
| A linked record of B in a record of A | It must name the same customer, also from a line | that comparison, once for a record and once for a line |
| A contact who left comes back in | The end is stored in the commit that changes the link | the stored end |
| A login may do more than it should | Compared with a closed list of **effective** rights, what everybody may do included. The test of today sees tables only (`test/postgres/application-grants.test.ts`) | adds one grant |
| More goes out than was signed | Digest of each part, compared at each plan | the comparison (a choice is added) |
| A dropped field comes back unsigned | Struck for good; every release is looked at | the striking; then the release between |
| A plan under rights the opener lacks | The plan function suspends | that question |
| Closed while a read was running | Read committed only; door and plan asked again after the read | the second question; then the isolation |
| The yes was for something else | The terms are read again when it is applied | that comparison |
| A former cost | The note is needed for a plan; without it the site is dark | the list of the note |
| A backup opens a closed door | Restore number, **if it is changed**: a step for whoever restores | that comparison |
| An error, or an unknown choice, tells something | An unknown stage or choice is left out, never its number. Errors reach the page as "not available", values stay out of the server's log (as `0116:5-7`) | test only |
| Work from outside holds up staff | The new logins cannot run the lock functions: piece 3 takes these from everybody and gives them to the logins that need them. The job ends old sessions; the load is measured | gives the lock functions back; then the job |

## 11. The pieces

Sizes are estimates, code and tests apart. One read by somebody else after each from piece 2 on, one full run at the join. **The first version is pieces 1 to 3.** RULE ZERO: no engine names a type, page or trade; no fifth catalogue.

| # | What there is at the end | Migration | Size | Proof |
|---|---|---|---|---|
| **1** | **"This field once held what an item costs"**: refused under "Show outside", for a field, a line and a linked record, with the reason; a view that stands already is named in the preview | none | 250 + 300 | A made-up type: rule on, record saved, rule off, view refused; the same through a button, a fill and two rules in turn. A price with a mark-up stays |
| **2** | **The door**: an owner signs, sees "open", any owner closes. Nothing can be read through it, no login | doors, notes, plans, the kind | 950 + 850 | Real passkey path; right, seat and account lost; two owners at once; a choice added, a field dropped and made again, two designs in a row; a right that is missing; backup |
| **3** | **The visitor's login** reads records of a view for everyone: plain and stored fields. Only tests use it | login, reader with its policies, lock functions, the job | 800 + 800 | Signed in as that login: every other function, table and lock refused; two companies, two tenants; closed during a read; time on 100,000 records |
| 4 | Lines and linked records. **A price on a line must ask for the right to the price lists too**, as one on the record does: today the items of the lines are made before amounts are looked at | reader widened | 300 + 350 | Record not shown gives no lines; archived link; another company's; a price on a line needs the price lists |
| 5 | Small pictures | pictures | 300 + 250 | Changed photo; a field not shown; place data gone |
| 6 | **The customer's login** and its four questions; access and sessions, made by tests until slice 7 | login, access, sessions | 700 + 800 | A and B in one company; a linked record of B, also from a line; contact moved and moved back, merged, archived; passkey replaced |
| 7 | Totals and formulas of a record; doors in the two catalogues (after batch 283) | reader widened | 500 + 500 | The same figure as staff see, to the cent |

- Slice 6 can put an address before pieces 3 to 5, and slice 7 a sign-in before 6 and 7. The link from contact to customer is a new sentence of the design and comes with slice 7; in piece 6 the contact is the customer.
- **What batch 283 changes for this.** Its migrations end at `0393`; ours take their numbers at the join. Nothing here changes the functions that judge a customer's link, which it repeats. `0245` and the services are the same.

## 12. For the owner: answered on 28 December 2026, "yes to all"

It is built and tested behind a closed door; no real site opens.

1. **May strangers read live, instead of from a copy?** You were told they read only a copy. What you take off is then gone at once. But whatever staff type into a shown field, or mark as shown, is public at once, without a passkey. *Advice: yes.*
2. **May we build two new logins to the database** for the outside, without a table, and the passkey step "Open the site"? *Advice: yes, built and tested, not used.*
3. **Should only an owner open the site, and any owner close it with one press?** *Advice: yes. No tick for roles until a company asks.*
4. **If the owner who opened it leaves, should the site close** until another owner opens it? *Advice: yes; the page that ends an account says so first.*
5. **If the design changes, may less be shown at once, and more only after a new passkey?** What was removed and comes back also needs a new passkey. *Advice: yes.*
6. **How long may a customer stay signed in** without the passkey (slice 7)? *Advice: 30 days after the last visit; paying, approving and signing always ask.*

**To know, nothing to answer:** visitors put load on the database your staff use. Each approved design makes the site dark until the worker has checked it. What strangers read is not recorded. A restored backup closes the doors only if the restore
number is changed. Opening a real company's site stays a yes of its own.

## 13. Not verified

Answered by piece 2: the plan reads the outside part of a design from the worker's note, not from the release. The owner's own seat cannot be kept from a field: "What a role does not see" is for the company's roles only.

Answered by piece 3 (`OUTSIDE-1-VISITOR.md`): the policy holds a function with its own owner under forced row security, and the installer may give it one. The plan carries where the reader looks (`outside_plans.reads`), made in the
same commit. The clean-up login of the staff worker may run the job; the job's function has an owner with that power over the visitor's login alone. Which logins need the lock functions stands in `test/postgres/lock-rights.txt`.
A page of 24 out of 100,000 records takes about 10 ms, so no index is made. An amount carries its currency, which is part of its digest. Left as they are: the text of functions and the estimates in PostgreSQL's catalogues; nothing rests on them.

Answered by piece 4 (`0397`, `OUTSIDE-1-LINES.md`): a page of 24 with a linked record each takes about 18 ms, one record with 10 lines about 12, among 100,000 records and 1,000,000 lines, by the indexes each table has already.

Answered by the join of customers, pictures and lines (`OUTSIDE-1-WHOLE.md`): how many records all customers together could see is not told beside the terms. Nobody sees that sum, and the reader would have to read without a customer.

Answered by piece 6 (`0399`, `OUTSIDE-1-CUSTOMER.md`): company and customer stand together in the condition of the record, and the customer in that of each linked record. Of 100,000 records of 1,000 customers a page of 24 takes about 15 ms, one record with 10 lines
about 16, by the index each link has already.

**For the join** (from the review of piece 3):

- **Order.** The door's migration first, then the visitor's, both after everything that is on main by then; the numbers 0395 and 0396 are taken there. The paths in both evidence files change with them.
- **DOOR-1 lands before:** the door's and the visitor's migrations both end with `SELECT north_star_internal.program_guard_tables();`. DOOR-1 lands after: its own call covers them.
- **DOOR-1's login `north_star_program`** has the locks of `north_star_runtime` through its membership: eight lines more in `lock-rights.txt`, the same eight as `north_star_runtime` has there, and no grant. `north_star_door` needs none.
- **A login of another branch that takes a lock itself** needs its grant (in its own migration if it lands after the visitor, else in the visitor's) and a line in that file. The same holds for one that makes a temporary table or a large object: it is given by name, and
  the test "no login makes temporary tables or large objects" names it.
- **Each new login's own test runs on the joined tree:** the lists show a right too many, only that test shows one too few.
- Made again there: the schema snapshot, the picture of a fresh installation, the lists in `ci.yml`, the count of controls and `refusal-words.ts`. Then one full run.

Answered by piece 5 (`0398`, `OUTSIDE-1-PICTURES.md`): `jpeg-js` writes JPEG here. An ordinary PNG is read with node's own zlib, without new software. A visitor's own question compares the digest of the picture that stands there now, so no
trigger is needed when one changes. Copies are made for an open door, and for one an owner wrote down in the last hour, so that they see them before their yes.

- **Before the installer's word `outsideDoor` is stored for any company:** the whole general list of what a design writes into a field
  (`packet/COST-FOLLOW-1`, `design-writes.ts`) is in, and `copiesOf` and `fillsOf` read it. A way of writing that is added later changes the
  digests and asks every owner for a new yes. `describeFieldId` of a bill comes first, and in any case before lines open, for it can name an employee.
- **Before a price goes out:** each reason that names a price list, an agreed price, a stage or how many are booked reads "Ask us".
- Every place where a record's ID is made: company code, outside connections and all engines were not read.
- Whether the limits of section 3 are right for real visitors; every size in section 11; how long the walk through old releases takes for a company with hundreds (it is kept for each process, as today).
