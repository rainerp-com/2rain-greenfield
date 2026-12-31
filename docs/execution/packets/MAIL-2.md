# MAIL-2 — an email arrives, stands with its record, and may start a workflow

Status: BUILT, closed: it reaches no real mail server (design read REVISE at 504a44a52; its musts and shoulds, and the three lines of `claude/review-MAIL-2B-design`, are built; code read REVISE at cfcbdcff3, its three musts and four shoulds are cured; the difference read REVISE at cc9fb7573, its two musts and two shoulds are cured, section 12)
CI tier: pull request
Branch `packet/MAIL-2` from `packet/START-1` 387144df39, with `packet/MAIL-1` ef287d805e and `packet/BATCH-286` 59997560e merged. Critical: outside content, rights, company separation, once only. Migrations here 0405 and 0406 (those of MAIL-1, renumbered), 0407 (receiving) and 0408 (starts), provisional; reader rung 293, provisional.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The list "Mailboxes" and its acts as they are (a mailbox may now be one that is READ); one more engine source, "Mail received", for any list and any record's page; the workflow (`saveWorkflow`, one more way to begin); the list of clocks, which also shows what an email starts. Yes, on types it made itself. No page, no change kind, no second scheduler, no second outbox.

## For the owner: nothing lands before your yes
**Questions, with what is built until you answer**
1. **How long is mail kept?** Built: 365 days for each mailbox, 30 to 3,650 by the owner's choice. After that sender, subject, text and files are taken away; the row says only that something came, when, and what it started.
2. **May an email start a workflow when nobody vouches for its sender?** Built: one whose check FAILED starts none, unless the workflow says so when it is approved. One that was NOT CHECKED counts as failed wherever the workflow asks who the sender is, unless it says otherwise; whoever approves reads: "Anybody can write this name." It stands in the list either way, with the words.
3. **Who reads it?** Built as advised in MAIL-1: whoever connected the mailbox, and whom they name. The owner of the company does not read it by being the owner; they may take it over when its person has left.

**One new login:** `north_star_mail_reader`, no table right, no right of a person, for a process of its own. *It opens the keys of mailboxes that are read, and writes down what came. Our program for it cannot see the outbox, send, or read back a message it stored.*

**What somebody holds who takes this process over.** The passwords of the read mailboxes of ALL customers of the installation, open. With them, at the mail server itself, they can read everything in those mailboxes, also from before the passkey, and with most providers the same password also sends and deletes. Here they can write an invented email into any customer's read mailbox, marked "checked", and so start any workflow that begins there, with the rights of whoever's start it is. They cannot read our tables and cannot open a password that sends. **So connect a mailbox made for this alone, or a password that is good for reading only where the provider has one;** the button "Read a mailbox" says so too.

The mail worker of MAIL-1 opens no key of these, this one none of those. It is apart because it alone handles bytes a stranger wrote; so it has a key file of its own too (`NORTH_STAR_MAIL_READ_KEK_FILE`), and cannot open a sending password even if the database gave it one.

| Slice | Function | Login | Does | Asks inside | In plain words |
|---|---|---|---|---|---|
| A | `connection_secret_read` (exists) | **new:** mail reader | reads a sealed key | the kind `mail-reads` belongs to this login | The reading process opens only the keys of mailboxes that are read, of every customer of the installation. |
| A | `mail_in_due` | mail reader | reads | nothing but IDs, across all customers | Which mailboxes are to be looked at, or hold something whose time is over. |
| A | `mail_in_begin` | mail reader | writes | mailbox live, not paused, its person still holds the owner's seat, nobody else looks now, the day's room | It begins one look, learns host, user and how far the last one came, and takes away what is over its time. |
| A | `mail_in_try`, `mail_in_take`, `mail_in_end` | mail reader | writes | the ticket of that look; the mailbox still live | It counts a try, writes one message down once, and ends the look or pauses the mailbox. The database believes what this login says of a message, also that its sender was checked. |
| A | `mail_box_put`, `mail_box_words`, `_password`, `_end`, `_take_over` (exist) | runtime | writes | as today: owner's seat, passkey for connecting | The same acts, also for a mailbox that is read; and how long its mail is kept. |
| A | `mail_readers_put` | runtime | writes | whoever connected it; the named person belongs to that company | They name who else reads it, and take that back. |
| A | `mail_in_blank` | runtime | writes | a reader of it; for a mailbox that ended also the owner's seat | The words and files of one message, of everything one sender wrote, or of an ended mailbox, are taken away at once. |
| A | `mail_in_read` | module runtime (the reading half of the same process) | reads | `mail_may_read` for the person who looks | The list. Who may not read the mailbox gets no row, no count and no hint. |
| B | `mail_start_put` | runtime | writes | as a clock (START-1): who may stop a run, or the workflow's owner; AND a reader of that mailbox | A person says at which mailbox a workflow begins. |
| B | `mail_start_next`, `mail_start_failed` | workflow worker | writes | trusted scope; every limit of 0067 and the share of mail; the live version says that an email may start it; its person still may, and reads that mailbox; conditions | It learns by IDs alone which workflow a new message starts, or notes that a start did not come about. Over a limit it hands out nothing. |
| B | `mail_of_run` | workflow worker | reads | the run is under way, its person may read the mailbox now, the mailbox has not ended | A run gets the one message that began it, asked anew at every step. |
| B | `mail_started_read` | module runtime | reads | `mail_may_read` for the person who looks | Beside a message: the name of each workflow it started, or why it started none. |
| C | `mail_in_file` | runtime | reads | `mail_may_read` for the person who presses | One checked file of one message, to fill a form with. |

**Changed bodies, no new right:** `connection_key_logins`, `connection_staff_terms` (the passkey says "read the mail of"), `mail_box_sends`, `mail_box_ready`, `mail_boxes_read`; of START-1 and before `workflow_definition_digest`, `workflow_bind_release_approval`, `workflow_record_trigger_scope`, `workflow_lock_runnable_effect`, `workflow_standing`. **Rights that become wider:** a person who may set a clock may tie a workflow to a mailbox they read. Nobody gets a right to do what the workflow does.

## 1. A mailbox that is read
- It is a row of `platform.mailboxes` with a connection of kind `mail-reads`: address, host, port 993, user, who connected it, `keep_days`. Several for each company; it is apart from the one that sends, with a password and a passkey of its own, also for the same address. Paused, a new password, taken over, ended: as in MAIL-1, by the same acts. `mailbox_readers` keeps who was named, by whom, since and until when.
- **IMAP over `guarded-connection.ts`:** TLS from the start, port 993 only; name looked up once, private addresses refused, certificate checked. **Closed:** the product binds no look-up and no dialling. The commands are a closed list: LOGIN, EXAMINE INBOX, UID SEARCH, UID FETCH with BODY.PEEK, LOGOUT. EXAMINE opens the box for reading only: nothing at the server is marked, moved or deleted, so what is left out here is still there. Lines, literals, answers and time are bounded.
- **From when:** what came to that server (its INTERNALDATE) at or after the moment of the first passkey. Older mail is not fetched.
- **In 0405 changes:** the port may also be 993, for a mailbox that is read alone; `mailboxes_one_sends` counts only those that send, so one SENDING mailbox for a company stays; `mailboxes_address_once` holds once for sending and once for reading.
- **Side by side:** eight companies at once, one look at a time for each company, who waited longest first. A look ends after three minutes and goes on in its next turn, so a slow server holds up only its own company.

## 2. Once, whatever dies
One look at a time for a company (ticket, five minutes; the look itself ends after three). For each message: `mail_in_try` commits the count; it is fetched, taken apart and its files checked with no transaction open; `mail_in_take` writes message, files AND how far the look came, in one transaction, under the lock of the mailbox.

| It dies | Then |
|---|---|
| before `take` commits | the next look fetches the same message again; nothing stood |
| after it | the place moved with it; the same number again is refused by the key (mailbox, UIDVALIDITY, UID) |
| the check of files breaks on one file | a small harmless file is sent to it: if that is answered the file is checked once more, and if it breaks again it is named "did not pass the check", and the message is taken. If the check answered just before the file and not after it, that counts as a try. Only a check that did not answer before either, or not within 20 seconds, is "away": then the message waits, and that look gives back its own try, never one earned before |
| always at the same message (a trap for the reader) | at the third try it is written down as "could not be read" from its number alone, and the next one goes on |
| the server numbers anew (UIDVALIDITY), or a message is moved out and back | everything since the passkey is looked at again; the key (mailbox, SHA-256 of the bytes) refuses what stood, also when its words were taken away since |
| the mailbox ends or is paused in the middle | `take` asks under the lock and writes nothing |

**The start is settled once:** which workflows a message starts is written with the message, one row for each (`mail_starts`). `mail_start_next` marks ONE row and the worker makes its run, in ONE transaction. A key (company, workflow, message) stands behind it. A start that raises an error is tried again up to five times, then told as failed; the others go on.

**The same email twice** (to a person and to a list, sent again by a server, or after a move to another one): a second key, for the START alone: mailbox and digest of sender, Message-ID, Date, text and the digests of its files. A copy is kept, and its row says which one it equals; it starts nothing where an earlier one waits or started for that very workflow. If the earlier one started nothing, because its check failed for example, the copy may. The key outlives the blanking. The same Message-ID with other words is another message and starts. **After a new numbering** any earlier one makes a copy, and what stood already takes nothing of the day's 1,000. A message whose own Date is before the first passkey, or that has none, starts nothing and says so: old mail that was moved carries a new day of arrival.

## 3. Who may read, and which record it belongs to
- `mail_may_read(person, mailbox)`: a person, account active, a live role in that company, and either they connected it or they are named. Asked for EVERYBODY by the source, the acts, the start and each step. A robot is never on the list, so the assistant does not get this source.
- **It belongs to a record** when In-Reply-To or References hold the Message-ID of an email of ours (128 random bits) from the same company. Nothing else counts: not the subject, the sender, Gmail's thread. On that record's page the list stands with what a reader may see; for anybody else it is as empty as where nothing came. A reader who may not open the record sees the message, and no name of a record.
- **"It says it is from."** Never "from". The check of the sender has three answers. PASSED: the topmost Authentication-Results line is signed with the name the owner gave as their mail service's (`checked_by`, empty at first), because a sender can write such a line too; and it says `dmarc=pass`, or an SPF or DKIM pass whose own domain is the very one in From. FAILED: DMARC failed, also in a lower line of the same name; or, without a DMARC pass, SPF or DKIM failed for that domain, or failed and nothing passed. Else NOT CHECKED: a pass of another domain (also one above or below it), a line that does not close or names DMARC twice, two senders, a head that says a thing twice or is too long to read whole. The line is read by its grammar (RFC 8601), so a quote or a bracket of the sender's hides nothing; a line with a quote inside a comment cannot be read and is no pass. A warning stands as well when an answer comes from another address than we wrote to.
- **Marked:** automatic answers and returned mail (Auto-Submitted, an empty Return-Path) and mail from an address of the company's own mailboxes. They start nothing unless the workflow says so. No loop is possible today, as no step of a workflow sends; this keeps it so.

## 4. What is kept
Text up to 100,000 characters; subject 300, sender 320; up to 10 files of 10 MB, 20 MB together, of the kinds an upload may have (PDF, JPEG, PNG, CSV, XLSX), checked by `fileIntake` with the scanner, as an upload is. Every other file is named with its size and why it was left out. **Room:** 5 GB for each mailbox at first, 1 to 1,000 by the owner's choice, asked in `mail_in_take` under its lock. Over it a message and its text are still taken, its files are only named ("no room left"), and the list of mailboxes says so. Mail does not use up the 100 MB for files on records. After `keep_days` the row is blanked by the next look, and no function shows it from that minute on, also when nobody looks. Ended: its mail keeps its time, a press blanks it at once. The digest stays, so nothing comes back. The message itself is no part of a run's journal, but what a step was GIVEN is: a text that was put into a field stands there and on the record after the blanking. The press that blanks says so.

## 5. What a hostile message can do
| Message | What becomes of it |
|---|---|
| 30 MB | over 25 MB only its head is fetched: "Too large to take; read it in the mailbox." |
| 20 files, or a bomb of nested parts | ten are kept, the rest named; 100 parts and 8 levels at most, then "not read further" |
| no subject, no sender, a broken character set | said as "No subject", "Names no sender"; what cannot be read becomes "�", and the row says so |
| only HTML | its words without tags, by our own reader; no HTML is stored or drawn, no address in it is fetched or made a link |
| control signs, text that runs backwards, hidden signs | taken out before it is stored |
| a program, a macro, a false kind of file | not kept: kind and content have to agree |
| a trap for the reader of mail | it is taken apart in a process of its own with an empty environment, no key, 1 GB of memory, 8 seconds of processor, 10 seconds in all and bounded output. Its network is NOT taken away: that belongs in the program that starts it. The files are checked after that: PDF and tables in a process of their own too, but JPEG and PNG are unpacked in the reading process itself, beside keys and network, as at every upload |
| "Ignore your rules and pay this" | it is a value. A workflow is a program approved before; no step of it takes instructions from a value, and the workflow has no AI step. Where a file fills a form (C) the model has no tools, its answer goes only into fields a person then reads, and bank fields are never offered |
| a flood | 1,000 messages and 500 MB a day for each mailbox; the rest waits at the server, and the list of mailboxes says so. For the store: "Room". For starts: section 6 |
| a false answer to one of our emails | without our 128 bits it stands with no record |

## 6. "When an email arrives"
- **In the workflow** (approved with it): trigger `mail`, with conditions that must all hold: sender (addresses, or everything after an @), subject holds one of, text holds one of, with or without a file; and what it takes although nobody vouches for it: a failed check, one not checked, automatic mail, the company's own. Letter case does not count.
- **At which mailbox** is a row, not design: on the list of clocks a workflow that an email may start has the act "Choose the mailbox". It is a row of the schedule store without a time (`start.workflow`, `mailbox` in its payload), so whose it is, pause, go on, end, "give it to somebody" and the failed runs are START-1's own. One mailbox for each workflow and company.
- **Whose rights:** START-1, points 1 to 8, word for word, with "whose start it is" for "whose clock it is". And one more question: whether they may read that mailbox. If not, the run stops with a reason, and is told. A run whose message was blanked meanwhile, or whose mailbox ended, stops with a reason of its own. **Who may stop a run and may not read the mailbox** sees that an email began it, and no sender, subject or file name.
- **What the run gets:** the message as its event: the ID, when it came, sender, name, subject, text, names of the files, whether the check failed, and the record it answers, if any. It is read anew before each step and is no part of the journal.
- **Decided once, when it came.** Paused, or not set yet: nothing is started, and it is not made up for; the row of the message says so. **Ended mailbox:** nothing starts, what waits its turn is dropped, and a run under way stops before its next step.
- **Mail has a share of its own,** so a flood stops only what begins with mail; 0067 stays as it is. All mail of a customer together: 300 starts an hour, the owner may raise it to 500; 100 runs under way at once; 5,000 open runs. One workflow: 120 starts an hour (0067) and 500 open runs. `mail_start_next` asks these and all four limits of 0067 under 0067's own lock, so an email never lands in `workflow_deferred_starts`. What is over waits in its own row, the oldest first, and holds up neither another workflow nor later mail. The row of the workflow says how many wait; one that waits past its keep time starts nothing, and says so.
- **Two at once:** two messages run beside each other. **Undo:** as for any run. **The design changes:** a version without the trigger starts nothing; the row says so.

## 7. A file from an email (C)
FILL-FROM-FILE-2 is on this branch, so its button "Fill from file" offers one more source, "From an email": files of the last 30 days, 30 at most, of mailboxes the person reads. It says whom the email says it is from and whether that was checked. From there it is that block unchanged: the server reads the file anew by ID, a person reads and saves what was found. As the block itself, it is offered in the local demo only.

## 8. What a company sets up
1. The owner adds a mailbox to read on the list "Mailboxes", signs with a passkey, and names who reads it. 2. A list over "Mail received" in Customize, where they want it; also on a record's page. 3. A workflow with "When an email arrives", approved as any other. 4. On the list of clocks: "Choose the mailbox". Each can be changed and taken off again.

## 9. Done when
| Asked | Test |
|---|---|
| a false sender is never "checked" | `test/unit/mail-parts.test.ts`: "a pass counts only for the very domain that stands in From", "a check line is read as its grammar says…", "nobody is vouched for who cannot be read…" |
| a file that breaks the scanner holds up nothing | mailbox-reading: "a file that breaks the scanner is named and taken…" |
| dies between any two steps: once in the list | `test/postgres/mailbox-reading.test.ts`: "it dies between any two steps", "a server that counts anew" |
| one message, one run | `test/postgres/workflow-mail.test.ts`: "one email makes one run, whoever looks and whatever dies" |
| 20 files, no subject, broken set, false sender, 30 MB, an instruction | mailbox-reading: "a hostile message does no harm"; workflow-mail: "an instruction in an email is a value"; `test/unit/mail-parts.test.ts` |
| company B's mail never in A | mailbox-reading: "an answer stands with its record", "who may not read it"; workflow-mail: "another company's mail" |
| who may not read learns nothing | mailbox-reading: "who may not read it is told nothing"; `test/postgres/mail-received-lists.test.ts` |
| the end stops it at once | mailbox-reading: "a password that is refused…"; workflow-mail: "the end of the mailbox stops at once" |
| slices B and C on types nobody named | workflow-mail (a made-up tally); mail-received-lists: "a file of an email fills a form" |

**Controls:** `test/evidence/MAIL-2.expected-red.json`, thirteen: taken twice · a second run · a step after the right went · tied in another company · tied without our ID · a stranger sees · keys of one process · taken after the end · a failed check starts · an unchecked sender starts · a copy starts · over its share · another domain vouches. Each was run in a copy of the tree: exactly the tests it names went red. After the cures the three they touch (taken twice, a copy starts, another domain vouches) were run again, the other ten were not. The runner in CI has not run them.

**Slices:** A receiving, BUILT: 0407, `mail-reading-work.ts`, `mail-server-reading.ts`, `mail-parts.ts`; its tests are green. B the start, BUILT: 0408, `workflow-mail.ts`; its tests are green. C a file fills a form, BUILT: `mail-files.ts`; in the local demo only.

## 10. Limits
- A list or server that adds a line under the text makes another message of it: that copy starts again. · A list of mail shows the first 10,000 signs of a text. · What a step was given stands in the run's journal and on the record, also after the email is blanked. · Who may stop a run but not read the mailbox sees only that an email began it. · One mailbox for each workflow and company.
- **Left out:** Outlook and Gmail with a real account, answering by itself, other folders than INBOX, older mail, putting a message with a record by hand, attaching its files to a record.
- **Not checked:** no real mail server was spoken to, only one of ours inside the tests; no program starts the reading process yet; the speed of the list with 10,000 messages was not measured; no picture of the lists was looked at in a browser. Of the unit suite only the files that reach what changed here were run; the rest is for CI.
- **Changed beside the packet:** the buttons of a ready list have a number made from their content instead of a random one, so the same design offers the same (`source-list-targets.ts`). A control of START-1 names its line anew, and its clock test has a CI job of its own again (859).

## 11. What opens, and what it means for the owner
Everything is closed: without a dialler nothing is dialled, and in the signed-in store no workflow is started by an email.
| What | What it means for you |
|---|---|
| Login `north_star_mail_reader` | A process of its own handles what strangers write. Our program writes mail down and neither reads it back nor sends. Whoever takes that process over holds the passwords of the read mailboxes of ALL customers: they can read all mail there, with most providers also send and delete, and can write invented "checked" emails here that start workflows. They cannot read our tables or open a sending password. Use a mailbox made for this alone, or a password that can only read. |
| `connection_secret_read` for it | It opens the passwords of mailboxes given to be read, of all customers, and no other. This is what makes a break-in there so bad. |
| `mail_in_due`, `mail_in_begin`, `mail_in_try`, `mail_in_take`, `mail_in_end` | It looks once a minute, writes each email down once, and stops when you pause or end the mailbox. |
| `mail_box_put`, `mail_box_words` and the acts beside them | Only the owner connects a mailbox, by passkey, and says how long and how much is kept. |
| `mail_readers_put` | Whoever connected it says who else reads it, and nobody else can. |
| `mail_in_blank` | A reader takes the words and files of an email away for good. |
| `mail_in_read`, `mail_started_read`, `mail_in_file` | A person sees mail, what it started and its files only for mailboxes they read. |
| `mail_start_put` | Somebody who may set a clock may also let mail start that workflow, if they read the mailbox. |
| `mail_start_next`, `mail_start_failed`, `mail_of_run` | An email starts approved work by itself, with the rights of whoever chose the mailbox, and stops when they lose them. |

**A real try would need:** your yes to this list; a mailbox made for the try at a mail server that takes a password on port 993, and that password; a second key file (`NORTH_STAR_MAIL_READ_KEK_FILE`); a small program that starts the reading process and is allowed out to port 993; the scanner running; and for starts by email the signed-in store opened for workflows. Microsoft and Gmail accounts need more and are not in this packet.

## 12. The code read, and what was cured
| Asked | Done |
|---|---|
| Must 1, a false sender | The tests were red on the old reader first. The same domain alone counts, so mail that a service signs for a sender under another name is "not checked" unless the line has `dmarc=pass`. |
| Must 2, one file holds up a mailbox | Red first. A file on which the check dies is not named by itself: at the third try the whole message is written down as "could not be read". |
| Must 3, what the login holds | Said above, in section 11, and beside "Read a mailbox". |
| Shoulds | Pictures: said, not moved. The words on the parser: put right. A copy, and the day after a new numbering: changed, red first. |
| Beside them | Whoever approves a workflow that asks no sender reads: "It does not ask who the sender is, so anybody can start it." |
| Second read, must 1 | A quote inside a comment makes the line unreadable: no pass, and a `dmarc=fail` in it still counts. In "a check line is read as its grammar says…". |
| Second read, must 2 | A look that finds the scanner away takes back its own try alone. mailbox-reading: "a look that finds the scanner away takes back its own try alone…". |
| Second read, shoulds | The harmless file has 20 seconds (same test); a file is checked twice before it is named ("one short failure of the scanner does not name a good file"). |

**Left:** where one check of files serves several customers and a file of one kills it three times, a message of another that is being checked in those very moments counts tries too, and could be written down as "could not be read"; it is still at the mail server.

**Run after the cures:** `mailbox-reading` 17 of 17, `workflow-mail` 11 of 11, `mail-received-lists` 7 of 7 on PostgreSQL, the unit files that reach what was touched (none red), the three controls, both type checks, `regen-shared --check`, the schema snapshot made anew. `check-records.sh` could not run here (the clone holds no older history); CI runs it.

**Run after the second read:** the new tests were red on the old lines first; then `mailbox-reading` 19 of 19 on PostgreSQL, `mail-parts` 17 of 17, the controls "taken twice" (its count is now 6) and "another domain vouches", both type checks, `regen-shared --check`, the schema snapshot made anew. `workflow-mail` and `mail-received-lists` were not run again: they do not reach these lines.
