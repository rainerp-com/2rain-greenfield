# DOOR-1C: a role for an app, a yes that names what it reads, reports, the page for its programmer

Status: ACCEPTED at ee8ecdcf1 (`claude/review-DOOR-1C-cures`; closed, nothing opens). Its three small points are taken after it and are read with the first slice of DOOR-2: a yes and a go-live wait for each other; a design that is brought back takes from the yes the fields it does not have; section 6. Branch `packet/DOOR-1`, on 1b (accepted at 8002dd73b). Migration `0404_program_door.sql`, one for 1a, 1b and this. Critical: rights.
CI tier: pull request

## For the owner: every new right of 1c (the older ones: DOOR-1B, same place)
Nothing is open. No login is new, no login gets a table, no person and no role you have gains a right. For staff the two new ticks wait for a yes of their own (`roleForApps`).

| New or changed | Who | In plain words |
|---|---|---|
| ticks `app` and `appShared` of a role | a role you make in Customize | "This role is for an app, not for a person", and "The app reads the whole of lists that all your companies share". Only the owner can make or change such a role. No person can hold it. |
| `program_app_role_put` | the pages | Only the owner chooses which role an app reads by. More than you signed waits for your passkey. |
| `program_app_roles`, `program_kit_apps`, `program_kit_design` | the reading half of the pages | The roles to choose from, and the page for the programmer. For the owner alone. |
| `program_signed_now`, `program_fields_signed` | the part that answers | What the last yes says of the app that is calling now. Without a call: nothing. No other login can run them. |
| `lock_timeout` 2 s, `statement_timeout` 10 s, `idle_in_transaction_session_timeout` 15 s | the login of the part that answers | It waits briefly, and nobody waits long for it. |
| table `connection_program_rights` | nobody directly | Each choice you made for an app, and which yes signed it. |
| `connection_key_end`, `connection_key_end_all`: bodies changed | the pages, as before | The end of the keys can no longer be held up. |

## RULE ZERO: which blocks make this, and can a company build the same without us?
The role is made by the general role block, with two more ticks. The choice is one more act of the step catalog. The page for the programmer is two more engine sources in ordinary lists. A company makes, moves and leaves out all of it in Customize. No page is drawn and nothing is written for one type.

## 1. A role for an app
- It holds reads and nothing else: no other tick, no names of other lists. Do and Ask come with slice 2, in the same place.
- Its ticks are versions of a role as any: fewer hold when the change goes live, more wait. The approver reads each tick in one sentence.
- The database keeps the two apart: a person in such a role is refused; an app in another role of the company gets nothing by it, also when the tick is taken off a role that an app holds.

## 2. The yes names the rights, and only they count (condition of the read)
- The owner presses "What it may read" on an app and chooses a role. That gives nothing. The page of the passkey names the lists, what it read until now, and each field of a confidential class.
- Kept is what was signed: pairs of a right and a type, and **the fields that were told**, as they are at the moment of the yes; if a design goes live between reading and signing, the page has to be read again. **A right of an app counts only when its role holds it AND the last yes names it.** The database asks it twice: in the rule by which the answering part sees rights at all, and in the rule of every table.
- Tried one by one, with real go-lives (`program-app-rights.test.ts`): a yes that said "Nothing"; a role put in by hand past every page; a wider version of the role; turned off and on again; another role; back to a role that an older yes named. None gives anything without a new yes. A narrower role and a narrower version hold at once.
- **Every other field waits for a new yes** (`program-app-fields.test.ts`): one that was hidden at the yes, one that is added later, one that is hidden after the yes and shown again. The page of the next yes names the new ones, and what the app reads no more. Until then the door and the page for the programmer say that it is not given.
- A field of the class confidential or restricted is named beside. No design can have one today, because the compiler refuses the class; so this is tried on the function and on a planted class, not with a go-live.
- A role for an app cannot be held to "only records that name this person": an app has none.
- An older, wider yes stays the last yes when only the version of the role gets narrower. Widening the role back gives the lists that yes named, and no field beyond it.
- The answer leaves out a field that waits, with everything that would tell it (a price made of a hidden cost), and names it as not given.

## 3. Reports (condition of the read)
- A program can ask lists. A saved report, a card or a file is not a list: "Nothing here that this app may use."
- What the pages work out through a function with rights of its own is closed: the login may run eight such functions, all of the door itself. The test holds that list, says what each asks first, and runs each without a live call: nothing comes. One more function on that login makes it red.
- **Found:** a column like "Supplier" shows staff a name out of another list, and an app got the ID without a word. It is now told: "Supplier: the name (the ID is given)", also where the other list is ticked.

## 4. The page for the programmer
Two lists. **What apps can ask:** for each app and each list it may ask now: address, an example to send, each field of the answer with its ID, what is not given. **When an app is refused:** each refusal, its status and what to do. Both follow the running design and what is signed, by the same file that the door answers by (`program-lists.ts`). The test sends every example as it stands on the page through the door, for a role with items, contacts, purchase orders and own types: each is answered, with no field that the page does not name.

## 5. If the part that answers is taken over: what it can do to the pages
It still reads and writes no more than DOOR-1B says. Beside a page of staff (the list of items, 40 times, twice; sandbox with 4 cores, other work stopped):

| | median | slowest tenth |
|---|---|---|
| nothing else | 52 to 57 ms | 66 to 69 ms |
| two apps that call without a pause, 2 at once each | 74 to 90 ms | 83 to 117 ms |
| the login taken over: all its 10 connections only burn time | 228 to 233 ms | 276 to 302 ms |

An eleventh connection is refused, so the pages keep theirs.

- **The three limits hold an honest part that hangs.** A login can lift its own limits, for itself and for good, so they do not hold a hostile one. PostgreSQL has no way to forbid that.
- **Turning off could be held up for ever.** A write of an app holds its connection, and the end waited for it. Now ending the keys waits 2 seconds and then goes ahead, and with the keys all reading ends, also inside the call that is held. Turning off gives up after 5 seconds and says: end its keys.
- **It cannot lock a table** against reading or writing (refused by its rights). A transaction it keeps open holds up a change of the design that needs that table.
- **It can take PostgreSQL's named locks** (`pg_advisory_lock`), which every login may, and many of our writes wait on one. A hostile part that knows the name of a lock can stop those writes until it is stopped. It can also fill temporary space. The cure is a packet of its own, **DOOR-LOCKS-1, before the door faces the internet** (ruled 29 December): take the lock functions from everybody and give them to our own logins by name, with a test over all logins; take temporary tables from this login and set its `temp_file_limit`, which a login cannot lift itself. Until then: it could hold up the pages until it is stopped.
- **To stop it at once:** `ALTER ROLE north_star_program NOLOGIN` and end its sessions. No page uses that login.

## 6. Known, and left
- **A column that the door does not store but works out from two fields that were told is given at once.** It tells nothing that those two do not. A column that has a hidden or a waiting field in it is not given.
- An order of a list goes by all its values, so a list sorted by a field that waits for a yes tells the order, never the value.
- A field that started from a hidden value under a rule of an older design is told once its own hiding is lifted and signed.

## Gates, with counts (Node 22.22.2, PostgreSQL 16 in the sandbox)
- On PostgreSQL: `program-app-rights` 7 steps and `program-app-fields` 7 (new, with 6 and 12 real go-lives), `program-apps` 10, `program-door` 24, `role-choices` 12, `role-choices-role` 1, `connection-core` 58, `standing-authority` 15, `source-lists` 12, `migrations` 10, `application-grants` 4, `module-storage-older-tables` 2, `current-policy` 2, `staff-open-kinds` 1: all pass.
- Units: `program-fields-closed` 4 (new), `role-choices`, `role-shared`, `step-buttons`, `company-rule`, `line-host` and the others that name what changed: pass. The assistant is told of two more lists, two more columns and one more act; the pin of its words moved by exactly that, compared line by line.
- Controls run red and restored: the 18 of 1c, and `door-1b-owner-turns-on` and `door-1b-refusals-told-to`, whose text moved.
- Architecture: green but for what needs a real Docker: `dependency-boundaries` 3 and `repository-hygiene` 1. `test-lock-observability` does not end here.
- Types, eslint, prettier, `regen-shared --check`, schema check, `check-expected-red`: green.
- **After the read:** C1 and C2 each with a test and a control that was red without the cure (`door-1c-new-field-is-not-given`, `door-1c-new-field-needs-the-passkey`, `door-1c-hidden-leaves-the-yes`, `door-1c-for-that-login-alone`); run again: `program-app-rights`, `program-app-fields`, `program-door`, `program-apps`, the units on what a role does not see.
- **Found by these tests and cured:** the end of the keys could be held up (section 5); the name of another list was not told as missing (section 3); two refusals had no words.
- **Not tried:** a real go-live with a confidential field (the compiler refuses the class); more than 20 apps or a design of several hundred lists on the page for the programmer.
- **At the join with MAIL-1:** both widen `connection_staff_terms`, and this also `connection_consume` and `connection_choices`; both stay, and 0404 runs last.
