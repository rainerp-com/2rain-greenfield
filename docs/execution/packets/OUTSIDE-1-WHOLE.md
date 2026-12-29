# OUTSIDE-1-WHOLE — the customers' login joined with the pictures and the lines

Status: BUILT
CI tier: pull request
Heads in it, by one merge (`3eb8dcd9d7`): `packet/OUTSIDE-1-PARTS` `86d973a5f1` (accepted at that head while this was built) and `packet/OUTSIDE-1-CUSTOMER` `26d2df90af` (accepted). Nothing else. Everything stays closed: no password, no process, no page, and the word `outsideDoor` is stored for nobody.
**RULE ZERO.** Which blocks make this, and can a company build the same without us? "Outside page" and "Show outside", as Customize has them; no new block, page or catalogue. Proved on made-up types.

## FOR THE OWNER, one list, checked against migrations `0395` to `0399`
**The list that counts is the one in `OUTSIDE-1-NEXT.md`, for the whole batch, with the final numbers `0408` to `0412`.** This one says what stood here when this piece was read.
No right of a person or of a role in a company grows.
**Logins and roles.**
- `north_star_visitor`, for everyone: no password, no table, at most 6 connections, and no process uses it.
- `north_star_customer`, for customers who were let in: the same limits, no password, no process.
- `north_star_outside_reader` cannot sign in: it may read the record tables of all types, also of those made later, one tenant at a time, and writes nothing; its two functions, not this role, keep it to what is shown.
- `north_star_visitor_sessions` cannot sign in: it may end sessions of these two logins and of no other.
- Taken from everybody: PostgreSQL's locks by number, temporary tables and large objects; each login keeps only the locks it needs.
**Tables.** No login may read or write any of them. `outside_doors`: who opened which pages, and what was signed. `outside_notes`: what each design shows. `outside_plans`: what may go out now, and which rights each part rests on. `outside_pictures`: the small copies. `outside_accesses`: whose account was let in for which customer, by whom, and when and why it ended. `outside_sessions`: who is signed in, by a digest of the key alone.
**What a login may run.**
- Visitor: `outside_records` (a page of a view), `outside_record` (one record with its lines), `outside_picture` (the small copy of one picture).
- Customer: `customer_records`, `customer_record`, and **new here `customer_picture`**: the same three, of the records whose link names this customer. Nothing else.
- Staff: `outside_door_prepare` (writes down what an owner will sign), `outside_door_close` (any owner closes at once), `outside_door_shown` (is it open, by whom, what is left out and why), `outside_door_counts` (how many records go out to everyone), `outside_picture_preview` (the small copy, for who may open the file).
- Identity: `outside_door_offered` (is this allowed here), `outside_door_holders` (whose account holds pages open), `outside_door_counted` (beside the terms, for the person whose door it is; **now also which parts of pages for customers stay off**).
- Worker's verifier: `outside_note_due`, `outside_note_write` (what a design that went live shows).
- Worker's clean-up login: `outside_sessions_end` (ends sessions of both logins that stand open too long), `outside_picture_due`, `outside_picture_keep`, `outside_picture_gone` (reads originals, keeps copies, takes them away). **New: it can now also read the originals of pictures that a page for customers shows, or would show for an hour after an owner prepared it, on records whose link names a customer for whom somebody is let in at that company.** Of no other.
- Nobody: `customer_session_start`, `customer_session_seen`, `customer_session_end`, and all helpers in `north_star_internal`. New helper: `outside_customers_in` (for which customers somebody is let in).
**Run by the database itself:** it closes the pages when their owner loses a needed right or the company is archived (`outside_suspend_lapsed`, `outside_suspend_archived`), ends an access when the customer is archived or changes (`outside_access_lapsed`), makes where a plan looks (`outside_plan_reads`), and lets doors, notes, accesses and sessions only end or stand.
**Jobs of the staff worker:** `watchOutsideSessions` every 5 seconds, `watchOutsidePictures` with a rest of ten times its work. **The passkey kind `openOutside`:** one owner's yes opens the pages of one company for one group of people; whoever opens a page with a picture needs the right to files, and losing it closes the page.
**What a customer could see, once opened and let in:** their records in the signed stages; the chosen fields; an address as one line; the small copy of a picture on such a record; its lines, but none that names another customer; chosen fields of linked records that name no customer or this one.
**Never:** a record, line, linked record or picture of another customer; a picture of a linked record or of a line; a file itself; an ID of a line or a linked record; how many records other customers have.

## Conflicts, and how each was settled
| Place | Settled |
|---|---|
| Two migrations `0398` | The pictures keep it; the customers' is `0399` (`renumber-migrations.mjs`); evidence, records and lists follow. |
| `outside_reads`, `outside_window` in both | `0399` holds both: pictures, `entity` and `'ofLink'`; the audience, the session, both questions, `whose` and the marks of pictures. |
| `outside-door.ts`, `outside-view.ts`, `declare-outside-view.ts` | Both sides' keys and sentences. |
| `outside-lines-preview` | The shop of the pictures in the helper of the customers (`outside-preview-world.ts`), which now gives the rights to files. |
| Evidence | Texts that stand twice now were made longer until they stand once in their function. The visitor's control `-customers-door` stays off, as its branch took it off: three things keep a visitor out. |
| Snapshot, `CLASSIFIED`, table count (383), lists of CI | Made anew. |

**Where git merged alone:** `surface-runtime.ts` (pictures, and lines of a customer), `outside-page.ts`, `outside-door`, `outside-visitor` and `outside-lines` tests, `merge-points-at`: read, nothing found. The words of the terms for customers now end with the sentence on linked records: one test follows. One control pointed at a function that `0399` replaces: cured.
**Compared text by text:** `0395` to `0398` are untouched. Of the customers’ 20 functions 17 are as accepted; `outside_reads` differs from the pictures’ in `ofLink` alone, `outside_window` in the audience, the session, the two questions and `whose`, `outside_said_beside` from its branch in the words on the total and on addresses.
**Dropped, so that no two of a name stand side by side:** the older `outside_window`, `outside_read`, `outside_picture_window`, `outside_which`. Test: "no two functions for people outside have one name", over all `outside_*` and `customer_*`.
**What the join must hold, taken out one at a time** (`outside-whole` and `outside-customer`, for the last `outside-parts`): `entity`, the pictures and `'ofLink'` of the reads; the marks; `whose` as the last argument; the question after the read; `theirs` of a link and of lines; `lines ? whose`; the second half of `more`; `reads`; `asks`; `outside_unheld`; the customers' sentences; the sentence on linked records; the older `outside_read`; `"lines":null`. Each turns at least one test red; the question after the read “what ends while a customer reads gives nothing” alone, the sentence on linked records the two tests of the terms. Two turn nothing red alone, for another guard holds: the audience of the door (the reader gives nothing without a customer: control `-no-door-without-a-customer`) and the question before the read (the one after it). Both questions out: 13 tests red.

## The points, each with its test (`outside-whole` unless named)
1. **`outside_door_counted`:** for customers the parts that stay off are said, and no number of records. Nobody sees the sum of all customers' records, it would count those of whom nobody was let in, and the reader would have to read without a customer. “what stays off for a missing right …”.
   `outside_which` repeats the condition of `outside_read`: their text is compared, with the one named difference (several customers at once), and their answers for nine ways to say which records; a control changes each alone.
2. **`customer_picture`** goes through the window of a picture, which got audience and session. New for visitors too: the record is asked once more after the copy is read, for it can go to somebody else in between and get a new picture. “a customer gets the pictures of their own records …” (23 ways to nothing), “what ends or moves while a customer looks …”, “a record that goes to another customer, a file that is taken off and two in one field …”.
   **Copies** are made only for records whose link names a customer for whom somebody is let in at this company, by the access and not by a session. “only the records of a customer for whom somebody is let in …”. So before anybody is let in the preview says "Not made yet". The preview as one customer shows the same, to the byte of the picture (`outside-customer-preview`).
3. a. **The total:** 'The total also counts lines that this customer does not see.' in the form, in what the approver reads, in the terms and beside the lines of the preview, only where lines can be left out and a total of them is shown (`outside-view-customize`, and the terms here). Customize offers no total that is worked out when it is read, so it is a field that the design fills with one.
   The sentence in the preview was tested by its words and by what the view is bound to, not on an installed page: no design made in Customize today has such a field.
   b. **`outside_access_lapsed` stays as it is.** Working out where customers are kept anew for each access took 32.1 s for 5,000 customers with access in 10,000 change documents, against 0.44 s (none touched: 0.23 and 0.21 s; a design of 47 types, 813 KB). The limit: that place is worked out once in a transaction, and each read asks the plan of its own door.
4. **Everything in one view:** picture, name, address, a number filled with a total, linked records of the record and of a line, lines with one of another customer. “one view gives a customer everything at once …”, with the terms word for word; “a right that is lost …” takes out rights and changes parts one by one.
5. **From the read of `OUTSIDE-1-PARTS`** (`dbce737427`): a chosen field that is an address is called one, by its kind, on the record, on a line and through a link: "“Site” is an address. Everybody who opens the page can read it", for customers "The customer can read it". In the form, to the approver, in the terms, and in the advice to the assistant; no yes changes by it (`outside-view-customize`, and the terms here and in `outside-parts`; red first).
   Which records get a copy is asked by the database, in `outside_picture_due` and in `outside_picture_keep` alike: “whatever place is handed in, the clean-up login reads no original of a customer nobody let in”, as that login, with every door, field and place. A record that names another customer, or nobody, between the look and the answer gives no picture.

## Times, in the sandbox, ms: half under, longest
| | one visit | six at once |
|---|---|---|
| a page of 24 with linked records and marks | 21, 28 | 63, 93 |
| one record with 100 lines, a picture and links | 37, 39 | 69, 102 |
| one picture | 16, 27 | 33, 50 |

The worker, 40,000 records with a picture, 5,000 customers let in: missing pictures 19, 35 (11, 20 when all are made); keep 8, 12; through 500 copies 26, 29. So the copies need not be made for all customers.

## Tests and controls
- **PostgreSQL, 29 files, all green, on `1e91c33b82`;** after point 5, on `b812b69c4b`, again the 11 it can touch (nine `outside-*`, `migrations`, `application-grants`). The eleven older `outside-*` and `outside-whole` 11 (new; `outside-customer` 36, `-customer-preview` 3, `-door` 33, `-door-clicks` 1, `-former-costs` 4, `-lines` 16, `-lines-preview` 2, `-parts` 8, `-pictures` 17, `-preview` 30, `-visitor` 24), `application-grants`, `migrations`, `trust-substrate`, the five `customer-link-*`, `contract-signatures`, `customize-busy-table`, `staff-housekeeping*`, `staff-worker-*`, `tasks-survive-staff`, `merge-running-time` 13. The last was over a time limit of 90 s the first time, with the unit files and lint beside it; run again with less beside it, it is green.
- **Unit and integration:** 53 files, 971 cases, green on `b812b69c4b`. The `todo` for the join with `COST-FOLLOW-1` stands.
- **32 controls, each red for its own reason alone and back**, on `3324b32cff`, four of them on `4f5da8750f`: the 21 whose quoted lines changed and 11 new ones `outside-whole-`: `picture-of-another-customer`, `-record-asked-again`, `-session-asked-again`, `copies-by-customer`, `-by-company`, `-end-with-the-access`, `-restore-number`, `worker-changed-alone`, `reader-changed-alone`, `originals-of-who-was-let-in`, `address-in-words` (these two on `b812b69c4b`). Those four had first written the end of a function wrongly for their runner.
- **Architecture, 16 files that name what changed:** green but for the four that need a real Docker: three "matrix ..." in `dependency-boundaries`, "matrix lock and legacy-process waits" in `repository-hygiene`.
- **Quick checks:** both parts of the types, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`; the schema snapshot made anew and compared; the picture of a fresh installation came out the same to the byte (before point 5, which changes one function text and no table).

## What the next join (`packet/OUTSIDE-1-JOIN`) must know
- Its door and visitor are `0405` and `0406`; lines, pictures and customers follow as `0407`, `0408`, `0409`, in this order: each restates functions of the one before. After DOOR-1 the pictures' and the customers' migrations each make tables, so the last of them ends with `SELECT north_star_internal.program_guard_tables()`.
- `outside-costs.ts` asks its `design-writes.ts`; take the `todo` off in `outside-door.test.ts`. `totalsOf` in `outside-view.ts` reads `fillsOf`, so it follows by itself.
- `outside-customer-rights.txt` names three functions now. A control that quotes `outside_read`, `outside_which` or one of the two windows must quote enough to stand once.
- What slice 7 must know stands in `OUTSIDE-1-CUSTOMER.md`, unchanged.

## Not checked
- The full combination run, storage and materializer files and the whole architecture suite: the next lane's. Many customers at once beyond six. A browser.
