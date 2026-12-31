# PROGRAMS-APPS-SIGNED-1: an app of others in the real sign-in, from its first line to its last

Status: BUILT
CI tier: pull request
Branch `packet/PROGRAMS-APPS-SIGNED-1` from `packet/PROGRAMS-SIGNED-1`, with that branch at 3721f70b8 in it. Critical: strangers' programs, rights, money, a migration. The half of PROGRAMS-SIGNED-1 about outside apps.

## FOR THE OWNER
**Nothing opens with this.** Where people sign in with a passkey, apps of others stay shut by the one word `programs`. It was tried with the word on, in tests alone: an owner makes a role for an app, writes the app down, gives it the role and a key and signs with the passkey; the app reads, does what it may do alone, which the owner undoes once, and asks for the rest; the owner says yes, somebody else says no; the owner turns it off and on, ends its key and ends it.

**What opens on your yes to the word**, for apps: an owner may let a program that somebody else made read lists of one company, do by itself the few acts you signed for (make a draft, fill in fields in the first stage, never money, stock, a move or anything sent), and ask people for more. Each act more is a person's own press, with their own right.

**The worst a bad app could do**, within what an owner signed for it:
- Copy every record and field that its role shows, and keep them. That cannot be taken back.
- Make or change drafts as often as the owner allowed a day (1,000 where nobody changed it; left empty there is no limit, and one key can make about 170,000 a day). Each stands in "What apps did", and can be undone there.
- Put up to 100 questions on your people's list, with words that press them. The page shows our own figures, and the app's words last and marked as its own.
- It cannot say yes, sign, post, pay, send, reach another company, or see that a list exists which it may not read.

**The worst if one of the two new processes is taken over:**
- *The front:* it holds no list and no table, but whoever has it takes every key that apps send meanwhile, and can call as those apps from anywhere, also after the front is clean again, until the owner ends those keys. All of them have to be ended and made anew.
- *The process behind it* can do what the apps that call at that moment may do. It can read more than they: also the fields you hid from the app and the confidential ones your yes does not name, of every list that was ticked (the application alone leaves them out), and that customer's whole design, with the names of lists, fields and roles.

**New in the database (0500):** no table, no login, no right to data. The two logins of the door may run one function more, `programs_here`: two yes or no of the whole store. Two new functions inside: `programs_open` says the first of them to the half of the pages that reads lists, and `connection_key_counts` asks a key without the word, so that a question lapses by its keys and never by the word. The word now also ends a call that is under way.

**New on the server, and it starts nowhere by itself:** `staff door` and `staff answer`, each an account, a login and a service of its own ([how](../../operations/apps-door.md)).

| What the server needs first | |
|---|---|
| Two accounts, a group, two passwords, two services | to do; the unit files are there, not tried on a server |
| An address of its own with a certificate, on no name that passkeys belong to | to do |
| `staff room`, where the company has rules or calculations of its own | built (CODE-ROOM-1); to set up |

**The question** is asked once, with PROGRAMS-SIGNED-1: "May owners connect programs that others made?"

## Before it opens
1. **The word alone opens no way in.** A signed-in owner cannot make the lists this stands on: "Connected apps" and "Asked by a workflow or an app"; and, **before an app may do anything alone**, those by which an owner watches it: "What apps did" (with Undo), "Apps that do far more than usual" (with Pause) and "Refused calls of apps". A list over rows of an engine, and a button that starts its act, wait for a review of their own (`READY_LIST_PARTS`, `addPopupActionRevision: kind=engineAction`). The walk begins in a company that has them. To open: these five lists, and by name the acts `connectApp`, `chooseAppRole`, `newAppKey`, `endAppKeys`, `turnAppOff`, `turnAppOn`, `endApp`, `pauseApp`, `undoAppAct`, `sayYes`, `sayNo`, as `setCalendar` was.
2. The installer opens `roleChoices` and `roleForApps`, each with the owner's ruling.
3. **The order matters:** whoever takes the ready list of what is asked before the design has a role for an app gets one without "Say yes" and "Say no". Taken after it, it has them. Nothing tells them.
4. On Decisions an app stands under "Connect a provider account", as every connection.

## What was found and cured
- **"Say yes" to a new record or a move failed for every signed-in person**, for workflows as for apps ("Your app could not be opened just now", `STAFF_SESSION_HELD`): the review reads the release inside the press, in a second transaction that would have waited for the first. The demo cannot show it. Cured where it is read, for all who read it (`release-payload.ts`); PROGRAMS-SIGNED-1 found the same, and its control `ps1-second-connection-in-a-press` holds it.
- **Nothing started the door.** Two modes now do. Neither starts unless the word is on (one that runs when it goes off listens on, and every call is refused), people sign in here, and the login is its own; each says why in one line. No setting stands in for the word, and none lets either stand beside another service or login.
- **Behind a server in front everybody was one caller**, so one stranger with wrong keys could shut out every app for a minute. The front takes who calls from the servers its settings name, and from nobody else.
- **A call under way went on for up to 60 seconds after the word was off.** It ends at its next transaction.
- The front now holds 20 connections of one address and 200 in all; it had only the 200.
- **The list of connected apps was empty where apps are shut,** with a button that refused after the whole form was filled in. It says "Workflows and apps of your company are not open here yet." and offers nothing that gives an app something. What takes away stays: an owner can always turn one off, end its keys and end it.
- "mode" in the signed terms: nothing reads it but the page, which says the mode of the store.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** No page, list or button is new. The role block, two ready lists over engine sources and the acts of the step catalogue make all of it, on a type that the test made up. The two processes know no company, app or type.

## Proof
- `program-apps-signed-clicks` (PostgreSQL, Chromium, the deployed ERP, identity, worker, door and answer processes, an app over TLS): the walk above; first with the word off, where the list says that it is not open here.
- `program-apps-signed` (11): the word off: a call under way, a pass that was not taken, a new call, past the application, the list, writing one down, signing, both processes; what was asked before waits still when it is on again. Another login; a file at the socket's place; a second one; a new design that goes live beside them; nobody answers; one killed, and the act done once.
- `program-process` (6, unit): settings, login, word, accounts, the words of each refusal, and the closed list of what the front loads.
- Controls: `pas1-open-call-goes-on`, `pas1-starts-while-shut`, `pas1-any-login`, `pas1-beside-another`, `pas1-proxy-not-named`, `pas1-word-lapses-questions`.

- **Ran in the sandbox** (Node 22.24.0, PostgreSQL 16), green: these, `program-door` (28), `program-apps` (11), `program-app-ask` (18), `workflow-prepared-acts` (8); both type projects; eslint on what is touched; the architecture files that name it. On GitHub, before the merge with PROGRAMS-SIGNED-1: 19 of 20 named files; the twentieth pinned what the door's logins may run, and names the new function now.
- **Red here and not by this:** what wants a real Docker (`dependency-boundaries`, one of `repository-hygiene`) or the pinned Node (three of `zone-data-entries`). `dependency-boundaries` also refuses two `DELETE FROM` in 0499, told to PROGRAMS-SIGNED-1.

- The clicks press Undo and Pause once in the real sign-in, on the five lists as an owner would have them: the record is put away, and the app's next call is refused.
- **Read twice:** REVISE at 44a568d019 (two musts, both in this record; seven shoulds), ACCEPT at 0c296f5c22 with two small shoulds. All are cured.

## Limits and decisions, one line each
- The front speaks HTTPS alone. A wrong or old certificate is the operator's to see; the unit files were not run on a server.
- Both services name no company: one pair serves the database, as the door always did.
- The lists were installed with the company in the walk, for the reason under "Before it opens", 1.
- Turning an app off lapses what it asked; switching the word off does not.
- An app that waited for its yes when the word was switched off again stays on the list of Decisions, and its review answers "Staff access could not be verified." Nobody meets this before the word was once on.

## For the joiner
- Migration 0500 and the suites 901 and 902 are provisional; 0500 comes after 0499 and stops by itself where `connection_key_live` asks in another way.

## Test it yourself
`PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/program-apps-signed-clicks.test.ts` (2 minutes).
