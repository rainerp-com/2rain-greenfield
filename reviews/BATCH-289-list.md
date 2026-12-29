Verdict: ACCEPT
54b495179d563ceb02fe23ce35af140d0fc8cab0

Scope: only the owner's list in `OUTSIDE-1-NEXT.md`, against migrations 0408 to 0412, the schema snapshot and the programs. Main b4d5630f7b is in this head and ends at 0407, so the numbers hold. Git reads only; no test was run by me. The rest of the batch is not read here.

## From the code to the list
- **Logins and roles:** four new ones, all on the list. The snapshot shows 22 new grants to logins: 20 functions, and the use of the schema `platform` for the two outside logins. Every function is on the list under the right login. Nothing new is granted to PUBLIC and there are no default privileges.
- **Tables:** six new ones. Only the installer has a right on them. The reader's right and rule per record table, also on later tables, is on the list.
- **Triggers, jobs, passkey kind:** all on the list. The notes of a release are written in the worker's ordinary pass, under the checker's two functions.
- **People and robots:** no permission, role right or robot right is added. No new outside software comes with it.
- **Existing logins:** none gets more than the list says. The locks they are "given" they had before, as everybody did.
- **The three things taken away:** every program that takes a lock by number does so on a login that keeps that lock. The approval, customer-link, scanner, card and connector logins take none themselves. The only two functions that make a temporary table run with the installer's rights. No program uses large objects. I found nothing of ours that stops.
- **Migrations:** 0408, 0409 and 0412 are byte for byte the accepted ones; 0410 and 0411 differ only in comments.

## Is "everything stays closed" true? Yes
Before a stranger sees one record of the pages for everyone, all of this must happen:
1. The installer stores the word `outsideDoor` by command, with a ruling.
2. A design with an outside view and page goes live and is checked. A signed-in person cannot draft these two kinds, and the installer's command refuses to open them until they have had their own full review.
3. An owner prepares the opening and signs it with a passkey.
4. The visitor's login gets a password.
5. A program and an address are built and started. No program in the product calls the visitor's or the customer's functions today.

For a customer's pages a sixth is missing: nothing in the product writes an access or starts a customer's session.

## Sentences to put right (none blocks; best before the owner is asked)
**P1-1. "No function lets anybody in yet" is true only of customers.** Pages for everyone need no letting in; they are held by the five steps above. It should say:
> "No function lets a customer in yet: that comes later and asks a yes of its own. Pages for everyone need no letting in. They stay closed because the installer's word is not stored, no such page can be drafted by a signed-in person, the login has no password, and there is no program and no address. Each of these asks a yes of its own."

**P1-2. The two kinds in Customize that stay closed are missing from the list.** It should say:
> "The two new kinds in Customize, an outside view and an outside page, stay closed: no signed-in person can draft one, and the installer's command refuses to open them before their own full review."

**P1-3. When the pages close by themselves is said too shortly.** It should say:
> "It closes the pages when the owner who opened them loses their account, their place as owner or a right the pages need, and when the company is archived."

**P2-1. What is taken away.** It should say:
> "Taken away from everybody but the installer: PostgreSQL's locks by number (each login keeps those it needs, listed in `test/postgres/lock-rights.txt`), temporary tables, and the functions that make, change or delete large objects. None of our programs loses anything it uses. A login that somebody made themselves on this database, for a report for example, loses them too and would have to be given them by name."

## For the owner
1. You say yes to preparing pages for people outside your company. Nothing opens with this yes.
2. Two new database logins are made, one for visitors and one for customers. Neither has a password and nothing uses them.
3. Two helper roles are made that cannot sign in: one reads records for these pages, one ends connections that stay open too long.
4. An owner will later be able to open chosen pages of one company with a passkey. Any owner can close them at once.
5. The pages also close by themselves when that owner leaves or loses a right they need, or when the company is archived.
6. The program that works in the background gets two new jobs: ending long connections, and making small copies of pictures. For the copies it reads the original pictures those pages show.
7. Some database tools that nobody of ours needs are taken away from everybody. Our programs keep what they use.
8. No person, role or robot in a company gets a new right to records.
9. Today no stranger and no customer can see anything: there is no address, no program and no password, and no customer can be let in.
10. Even once opened, never shown: another company's records, archived records, the original picture file, or another customer's records to a customer.
11. Two limits: a total still counts lines a customer is not shown, and the page an owner signs says so. A cost that somebody typed as plain text is not recognised as a cost.
12. Later yeses, each asked separately: storing the word, letting signed-in people design such pages, the password and the address, and letting a customer in.
