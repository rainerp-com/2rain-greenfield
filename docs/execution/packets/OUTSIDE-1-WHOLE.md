# OUTSIDE-1-WHOLE — the customers' login joined with the pictures and the lines

Status: BUILDING
CI tier: pull request
Heads in it, by one merge (`3eb8dcd9d7`): `packet/OUTSIDE-1-PARTS` `86d973a5f1` (accepted while this was built) and `packet/OUTSIDE-1-CUSTOMER` `26d2df90af` (accepted). Nothing else. Everything stays closed: no password, no process, no page, and the word `outsideDoor` is stored for nobody.
**RULE ZERO.** Which blocks make this, and can a company build the same without us? "Outside page" and "Show outside", as Customize has them; no new block, page or catalogue. Proved on made-up types.

## FOR THE OWNER, one list, checked against migrations `0395` to `0399`
No right of a person or of a role in a company grows.
**Logins and roles.**
- `north_star_visitor`, for everyone: no password, no table, at most 6 connections, and no process uses it.
- `north_star_customer`, for customers who were let in: the same limits, no password, no process.
- `north_star_outside_reader` cannot sign in: it may read the record tables of all types, also of those made later, one tenant at a time, and writes nothing; its two functions, not this role, keep it to what is shown.
- `north_star_visitor_sessions` cannot sign in: it may end sessions of these two logins and of no other.
- Taken from everybody: PostgreSQL's locks by number, temporary tables and large objects; each login keeps only the locks it needs.

**Tables.** No login may read or write any of them. `outside_doors`: who opened which pages, and what was signed. `outside_notes`: what each design shows. `outside_plans`: what may go out now, and which rights each part rests on. `outside_pictures`: the small copies.
`outside_accesses`: whose account was let in for which customer, by whom, and when and why it ended. `outside_sessions`: who is signed in, by a digest of the key alone.

**What a login may run.**
- Visitor: `outside_records` (a page of a view), `outside_record` (one record with its lines), `outside_picture` (the small copy of one picture).
- Customer: `customer_records`, `customer_record`, and **new here `customer_picture`**: the same three, of the records whose link names this customer. Nothing else.
- Staff: `outside_door_prepare` (writes down what an owner will sign), `outside_door_close` (any owner closes at once), `outside_door_shown` (is it open, by whom, what is left out and why), `outside_door_counts` (how many records go out to everyone), `outside_picture_preview` (the small copy, for who may open the file).
- Identity: `outside_door_offered` (is this allowed here), `outside_door_holders` (whose account holds pages open), `outside_door_counted` (beside the terms, for the person whose door it is; **now also which parts of pages for customers stay off**).
- Worker's verifier: `outside_note_due`, `outside_note_write` (what a design that went live shows).
- Worker's clean-up login: `outside_sessions_end` (ends sessions of both logins that stand open too long), `outside_picture_due`, `outside_picture_keep`, `outside_picture_gone` (reads originals, keeps copies, takes them away).
  **New: it can now also read the originals of pictures that a page for customers shows, or would show for an hour after an owner prepared it, on records whose link names a customer for whom somebody is let in at that company.** Of no other.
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
**Dropped, so that no two of a name stand side by side:** the older `outside_window`, `outside_read`, `outside_picture_window`, `outside_which`. Test: "no two functions for people outside have one name", over all `outside_*` and `customer_*`.
