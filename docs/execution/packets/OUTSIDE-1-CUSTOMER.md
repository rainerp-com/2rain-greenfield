# OUTSIDE-1-CUSTOMER — the customer's login, who was let in, and what they may ask

Status: BUILDING
CI tier: pull request

## FOR THE OWNER, one sentence each, checked against migration `0398_outside_customer.sql`
- New login `north_star_customer`: no password, no table, no group, no special power, at most 6 connections and 64 MB of temporary files, and no process uses it.
- It may run `customer_records` (at most 24 records of one view) and `customer_record` (one record with its lines and linked fields), and nothing else.
- New table `outside_accesses`: which contact's account was let in for which customer of which company, by whom, and when and why that ended. No login may read or write it.
- New table `outside_sessions`: who is signed in; of the key only its digest is kept. No login may read or write it.
- `customer_session_start`, `customer_session_seen`, `customer_session_end` begin a session, note a visit and end it. **No login may run them**; slice 7 opens them with a yes of its own.
- `outside_customer_now` says which customer a contact belongs to: today the contact's own record. `outside_customer_place` finds where customers are kept.
- `outside_access_by`, `outside_access_of` and `outside_customer` ask passkey, access, session, restore number and customer at each read.
- `outside_access_only_ends` and `outside_session_only_ends`, run by the database alone: what ended never comes back, and nobody is let in for a customer that is not theirs.
- `outside_access_lapsed`, run by the database alone (on the change documents and on contacts' accounts), ends an access in the commit that changes the customer.
- Changed: `outside_read` and `outside_window` (the customer), `outside_reads` and `outside_reads_beside` (where the customer's link stands), `outside_said_beside` (the words of the yes), `outside_sessions_end` (ends sessions of this login too).
- The role `north_star_visitor_sessions` may now end sessions of this login as well as of the visitor's. No other login, role or person gets more than it had.
- **A customer could see**, once an owner opened the pages for customers and somebody let them in: the records of a shown view whose link names them, in the signed stages; the chosen fields, their lines, and chosen fields of linked records.
- **Never goes out:** a record of another customer, or that names none; a linked record that names another customer, or could name one and names none, also not from a line; who else has records here; anything of another company.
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
- **A line that itself names another customer** still goes out with its record: the design asks this of linked records only, and the owner signs the fields of the lines. **For the reader to judge.**
- The function that lets somebody in is not made: slice 7 writes the row. The table refuses a wrong one and holds the customer's record until the commit.
- The key goes to the database and is digested there, so a copy of the table opens nothing. The restore number asked is the installation's own; the process checks its own beside it, as for contacts.
- A contact who has an account cannot be merged away by the application (`merge.contactAccount`, as before); the database is asked all the same.
- Taken off: the control `outside-visitor-customers-door`. Three things now keep a visitor from the customers' records, so taking one out opens nothing; its test stays, and `outside-customer-no-door-without-a-customer` stands for it.

## Times
100,000 jobs and 100,000 machines of 1,000 customers, 1,000,000 lines; milliseconds in the sandbox: a page of 24 warm 15 (worst 20), one record with 10 lines and its links 16 (24), a view without a stage 14 (18). The first look on a new connection 24 to 31, right after the server
started 28 to 37. With the machine's own file cache emptied too 70 to 118: that is PostgreSQL reading its catalogues from disk, and the statement itself takes 1 to 5; connections that stay open avoid it. Records are found by the index each link has (100 rows, then sorted). No index is made.

## Tests and controls
- **PostgreSQL on `f193691629`, 28 files, 313 cases, all green** but one case, cured on `f6dfecb67f`: `outside-customer` 28 and `outside-customer-preview` 2 (new), `outside-door` 33, `outside-door-clicks` 1, `outside-former-costs` 4, `outside-lines` 16, `outside-lines-preview` 1, `outside-preview` 30, `outside-visitor` 24;
  `customer-link-browser` 1, `-days` 10, `-decisions` 30, `-uploads` 1, `-views` 1; `contract-signatures` 28, `contract-sign-browser` 1, `link-set-open-links` 6, `merge-running-time` 13; `staff-signin` 10, `application-grants` 4, `migrations` 10, `trust-substrate` 3, `standing-authority` 15, `standing-authority-run` 6,
  `companies-together-rights` 10, `role-reads` 12, `-approvals` 11, `-clicks` 2. The one case, in `outside-door`, still expected a customer's lines to stay in; it now names them, and the file ran again whole: 33. The program changed after that by one sentence for a refusal (`939de5149a`).
- **Older expectations that changed, because the brief changes them:** a customer's lines are signed (`outside-door`, `outside-lines`, unit `outside-door`), and in `outside-preview` an empty link and another customer's record read "Not available" on a customer's page.
- **37 controls, each red for its own reason alone and back, on `3c83159e52`** (migration and engine are the same since): the 22 new `outside-customer-*` (customer of the record; of a linked record, from a record and from a line; one that is itself a customer; each filled link fits; one is filled; the access at each read; the stored end; session ended, run out; passkey;
  restore number of access and of session; company of records, door and customer; tenant; the second question; no door without a customer; the closed list; the job; the right to the lists that say whose) and the 15 older ones whose lines now stand in `0398`.
- **Unit:** the 27 files that read what changed, 330 cases, and `refusal-words` again after its sentence. **Quick checks on `939de5149a`:** both parts of the types, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`; the schema snapshot is made anew.
- **Architecture, all 54 files on `f6dfecb67f`:** green but for what needs a real Docker, for the orchestrator: three "matrix ..." in `dependency-boundaries`, "matrix lock and legacy-process waits" in `repository-hygiene`; `test-lock-observability` as in the records before: its 8th test red, and it stands still at its 15th.
  Two reds were mine and are cured on `939de5149a`: the new refusal had no sentence, and one control had to be classified by hand; both files ran again green.

## What slice 7 and the join must know
- **Slice 7.** The declared link from contact to customer goes into `outside_customer_now` and nowhere else: a test plays it and sees moved, moved back and archived. Then the place it is given must also say where contacts stand. The sign-in proves the passkey, THEN calls
  `customer_session_start(credential)`; the function itself proves nothing. Whoever lets somebody in inserts the row in the transaction of that yes. The clock is the server's own, not the one contacts take in turn.
- **`customer_picture`** (`packet/OUTSIDE-1-PICTURES`): its window calls `outside_window`'s questions with `'customer'` and the session, passes the customer on to `outside_read`, asks `outside_customer` again after, and needs a line in `outside-customer-rights.txt`. What says that a picture is still used must not depend on a customer.
- **The join with the pictures.** Theirs restates `outside_reads` and `outside_window`; the later one must hold both: `'ofLink'` among the keys of the last condition of `outside_reads`; in the window `for_audience`, `session`, both questions `outside_customer(…)` and `whose` as the last argument of `outside_read`. `outside_plan_reads` keeps `reads` AND `asks`.
- The rest of the join stands in `OUTSIDE-1-WINDOW.md`, section 13. This login takes no advisory lock and makes no temporary table, so it needs no line in `lock-rights.txt`.

## Not checked
- The full combination run and the pairs of blocks: GitHub's. Storage and materializer files: no policy of a record table changed. The picture of a fresh installation was not made again, for the same reason. Many customers at once. A real merge through its page of a record with an access: the application refuses it.
- Points A to E of the review of the lines belong to the join and are untouched.
