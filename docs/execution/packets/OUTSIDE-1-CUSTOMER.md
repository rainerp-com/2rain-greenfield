# OUTSIDE-1-CUSTOMER — the customer's login, who was let in, and what they may ask

Status: BUILT
CI tier: pull request

## FOR THE OWNER, one sentence each, checked against migration `0412_outside_customer.sql`
**The list that counts is the one in `OUTSIDE-1-NEXT.md`, for the whole batch, with the final numbers `0408` to `0412`.** This one says what stood here when this piece was read.
- New login `north_star_customer`: no password, no table, no group, no special power, at most 6 connections and 64 MB of temporary files, and no process uses it.
- It may run `customer_records` (at most 24 records of one view) and `customer_record` (one record with its lines and linked fields), and nothing else.
- New table `outside_accesses`: which contact's account was let in for which customer of which company, by whom, and when and why that ended. No login may read or write it.
- New table `outside_sessions`: who is signed in; of the key only its digest is kept. No login may read or write it.
- `customer_session_start`, `customer_session_seen`, `customer_session_end` begin a session, note a visit and end it. **No login may run them**; slice 7 opens them with a yes of its own.
- `outside_customer_now` says which customer a contact belongs to: today the contact's own record. `outside_customer_place` finds where customers are kept.
- `outside_access_by`, `outside_access_of` and `outside_customer` ask passkey, access, session, restore number and customer at each read.
- `outside_access_only_ends` and `outside_session_only_ends`, run by the database alone: what ended never comes back, and nobody is let in for a customer that is not theirs.
- `outside_access_lapsed`, run by the database alone (on the change documents and on contacts' accounts), ends an access in the commit that changes the customer. New beside it: `outside_customer_place_once`, which no login may run, works out where customers are kept once in a transaction.
- Changed: `outside_read` and `outside_window` (the customer), `outside_reads` and `outside_reads_beside` (where the customer's link stands), `outside_said_beside` (the words of the yes), `outside_sessions_end` (ends sessions of this login too).
- The role `north_star_visitor_sessions` may now end sessions of this login as well as of the visitor's. No other login, role or person gets more than it had.
- **A customer could see**, once an owner opened the pages for customers and somebody let them in: the records of a shown view whose link names them, in the signed stages; the chosen fields, their lines, and chosen fields of linked records.
- **Of the lines a customer sees now** those of which each link to a customer is empty or names them. A line that names another customer is left out, and they read "There are more. Ask us.", with no number and no reason, also when all are left out. Where no list says whom a line names, they see no line of that view. The owner reads this in the form and in the terms they sign, the approver in the change, staff beside the lines of the preview. There is no switch.
- **Never goes out:** a record of another customer, or that names none; a linked record that names another customer, or could name one and names none, also not from a line; a line that names another customer; who else has records here; anything of another company.
- Still closed: no password, no process, no page, no invitation; and without the installer's word `outsideDoor` nothing goes out.
- **RULE ZERO.** Which blocks make this, and can a company build the same without us? "Show outside" and "Outside page", which already ask whose a record is. Proved on a made-up shop whose customers are "Households", or "Crews".

## What stands
1. **One reader.** `outside_read` got one condition more. For everyone the statement it makes is letter for letter what it was (compared once for four views, as a page, a next page, one record and a count: 16 of 16 the same).
2. **A door for customers without a customer gives nothing**, whichever of the two is missing, and never all records.
3. **The order of a read:** session, passkey, restore number, access; company; contact and customer there and the same; door, holder, plan; the records; and all of it again after the read. Read committed only. One empty answer for every reason.
4. **The end is stored** with the commit, for "archived" (a merge is the archive of the record that goes) and "moved". Letting somebody in anew makes a new access, and the old key does not open it.
5. **Thirty days after the last visit.** A read writes nothing. The process says that somebody was here, and at most once a day it is written; so a session ends between 29 and 30 days after the last visit, never later.
6. **The preview as one customer** shows what that customer reads, by one test on an installed application. Where a link is empty or names another customer staff now read "Not available" there too; "Not shown to you" stays for what staff themselves may not see.
7. **The terms** say for each view that a customer sees only the records whose link names them, and what lines and linked records go along.

## Where the design was left, and why
- `customer_lines` is not made: lines are a part of the record, as piece 4 built it.
- Whose a linked record is, is told by lists; the right to them belongs to that part, as the brief asks. A link that no list of the design can tell makes the part "not available" to every customer.
- **A line that is itself a customer** names itself: it goes out only to that customer, and its links to others are asked by the same rule. The link that makes it a line names its record and is not asked.
- **More than a hundred lines:** the condition stands before the hundred, so what is left out leaves no gap to count; the preview reads on until it has a hundred that go out.
- **The right** to the list that says whom a line names belongs to the lines: without it the lines are off, as any part whose right is lost. The links and their lists are in the signed digest.
- **Where customers are kept** is remembered for one transaction under tenant, environment, release and type, as a booked stock plan is (`0242`). A design that changes in that same transaction is another release, so it is asked anew (tested). It says only whether the end is stored; each read asks its own plan.
- The function that lets somebody in is not made: slice 7 writes the row. The table refuses a wrong one and holds the customer's record until the commit.
- The key goes to the database and is digested there, so a copy of the table opens nothing. The restore number asked is the installation's own; the process checks its own beside it, as for contacts.
- A contact who has an account cannot be merged away by the application (`merge.contactAccount`, as before); the database is asked all the same.
- Taken off: the control `outside-visitor-customers-door`. Three things now keep a visitor from the customers' records, so taking one out opens nothing; its test stays, and `outside-customer-no-door-without-a-customer` stands for it.

## Times
100,000 jobs and 100,000 machines of 1,000 customers, 1,000,000 lines; milliseconds in the sandbox: a page of 24 warm 15 (worst 20), one record with 10 lines and its links 16 (24), a view without a stage 14 (18). The first look on a new connection 24 to 31, right after the server
started 28 to 37. With the machine's own file cache emptied too 70 to 118: that is PostgreSQL reading its catalogues from disk, and the statement itself takes 1 to 5; connections that stay open avoid it. Records are found by the index each link has (100 rows, then sorted). No index is made.

**The check at commit** (`outside_access_lapsed`), three runs each: one transaction of 10,000 change documents, 20,000 contact accounts, 5,000 live accesses, a design of 47 types (776 KB). Touching no access: 0 ms without the trigger, 0.23 to 0.55 s with it. Touching 5,000 customers with access: 0 to 1 ms without, 0.48 to 0.67 s with it;
all 5,000 archived and ended in it: 0.71 to 0.98 s. Writing the documents took 0.4 to 0.7 s in every case. The inner plan, kept and general alike: four look-ups by index (`outside_accesses_of_customer`, `contact_accounts_pkey`, `contact_accounts_of_contact`, `outside_accesses_one_live`); only the release's own tables, of one row here, are read whole.

## Tests and controls
- **After the security read** (REVISE at `0aa1cd1621`, one must, M1; it is cured here). **Red first:** 8 cases of `outside-customer` were red before the change and are green after it.
- **PostgreSQL, the 14 files, 207 cases, green on `e2cc819c2b`** but one case: `outside-customer` 36, `outside-customer-preview` 2, `outside-lines` 16, `outside-lines-preview` 1, `outside-door` 33, `outside-door-clicks` 1, `outside-visitor` 24, `outside-former-costs` 4, `application-grants` 4, `migrations` 10, `trust-substrate` 3,
  `merge-running-time` 13, `customer-link-decisions` 30, `outside-preview` 30. The one case, in `outside-preview`, still expected the line of another customer; it now expects it left out and the sentence said, and that file ran again whole on `71f8cef65d`: 30. The program is the same since `e2cc819c2b`.
- **Expectations that changed, because the ruling changes them:** a line that names another customer is gone, where it stood with "not available" (`outside-customer`, its preview, `outside-preview`); without the right to the list of customers no line goes out.
- **For everyone** the statement of `outside_read` is letter for letter what it was in `0397` and in the version that was read: four views, as a page, a next page, one record and a count, 16 of 16.
- **5 controls, each red for its own reason alone and back, on `71f8cef65d`:** the new `outside-customer-line-of-another`; `outside-lines-company-of-the-lines`, whose line moved; `outside-customer-another-customer-itself`, now seen from a record; `outside-customer-right-to-say-whose` and `outside-customer-end-is-stored`, whose test or function changed. The other 33 of this piece ran on `3c83159e52` and still name live lines.
- **A test named for its reason:** nobody may run `customer_session_start` while it takes only a passkey's ID. It says what must stand beside it first, and shows that it sees a grant.
- **Unit:** the 39 files that read what changed, green. `merge-points-at` had been red since the tables of `0399` came: who was let in, and their sessions, now stand in its closed list of what a merge does. **Quick checks:** both parts of the types, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`; the schema snapshot is made anew.
- **Architecture, the 13 files that name what changed:** 135 cases, green but "matrix lock and legacy-process waits" in `repository-hygiene`, which needs a real Docker: for the orchestrator, as before.

## What slice 7 and the join must know
- **From the security read, before anybody is let in:** a longest age of a session, whatever its visits.
- A limit of sessions for one person.
- "Sign out everywhere".
- Clearing old rows of sessions.
- Which login may write a visit (`customer_session_seen`).
- `customer_session_start` first needs a one-time proof that the passkey signed a challenge of this installation, which the function itself demands and spends in the same transaction (as `0116` with `contact_ceremonies`), no bare ID, and only the sign-in's own login may run it.
- `north_star_visitor_sessions` INHERITs from the customers' login because ending another login's connection asks for that login's privileges, and without INHERIT it has none.
- **Slice 7.** The declared link from contact to customer goes into `outside_customer_now` and nowhere else: a test plays it and sees moved, moved back and archived. Then the place it is given must also say where contacts stand. The sign-in proves the passkey, THEN calls
  `customer_session_start(credential)`; the function itself proves nothing. Whoever lets somebody in inserts the row in the transaction of that yes. The clock is the server's own, not the one contacts take in turn.
- **`customer_picture`** (`packet/OUTSIDE-1-PICTURES`): its window calls `outside_window`'s questions with `'customer'` and the session, passes the customer on to `outside_read`, asks `outside_customer` again after, and needs a line in `outside-customer-rights.txt`. What says that a picture is still used must not depend on a customer.
- **The join with the pictures.** Theirs restates `outside_reads` and `outside_window`; the later one must hold both: `'ofLink'` among the keys of the last condition of `outside_reads`; in the window `for_audience`, `session`, both questions `outside_customer(…)` and `whose` as the last argument of `outside_read`. `outside_plan_reads` keeps `reads` AND `asks`.
- The rest of the join stands in `OUTSIDE-1-WINDOW.md`, section 13. This login takes no advisory lock and makes no temporary table, so it needs no line in `lock-rights.txt`.

## Not checked
- The full combination run and the pairs of blocks: GitHub's. Storage and materializer files: no policy of a record table changed. The picture of a fresh installation was not made again, for the same reason. Many customers at once. A real merge through its page of a record with an access: the application refuses it.
- Points A to E of the review of the lines belong to the join and are untouched.
