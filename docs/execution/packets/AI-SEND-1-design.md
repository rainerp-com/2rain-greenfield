# AI-SEND-1, the design: the AI sends messages by itself

Status: DESIGN, read once (REVISE at 4145047e5d, `reviews/AI-SEND-1-design.md` on `claude/review-AI-SEND-1-design`). Its seven cures and its shoulds are in, and two rulings of the orchestrator; no second read of the design is needed. Slice 1 is built (`AI-SEND-1.md`).
CI tier: pull request
Written on 24ca2bebca plus the brief. MAIL-1 was read at ef287d805e with git and is not merged. Marks: `M:` is a file at ef287d805e, 0403 there is `M:0403_mailboxes.sql`; everything else is on this branch. Nothing was run.

**In five lines.** "Send by email" is an entry of the step catalogue already, with its own reading, yes and receipt. The AI is given that same entry, widened to `send`. An email of the AI goes into the one outbox of MAIL-1; in place of a person's passkey stands the owner's yes at connecting the mailbox. A message to a colleague goes into the list "Asked of you". Many are one job of BULK-1. New: **no table, two functions, six columns and one guard that acts by itself**. The rest are changed bodies.

**RULE ZERO: which blocks make this, and can a company build the same without us?** The entry `send` behind a button on any list or record, the lists "Asked of you", "Mail sent" and "Changes to many records", and the list of limits. Yes, on a type it made itself, by declaring how that type is sent.

## Where the brief and the code differ (the code wins)
| The brief says | The code says | So |
|---|---|---|
| Limits go "through `planMay` and `aiMay` and nothing else", with "more than so many at once" | A limit knows no number. "Many at once" is fixed: more than ten steps, or a job (`risk.ts` 216, `run-rights.ts` 293) | A limit gets a number, for every kind of deed: one column |
| "for customers or for staff alone" | A limit does not know who receives | The two kinds that are there say it: `outwardSend` and `askPerson`. No column |
| Limits are asked "again before each message" | A job asks before each piece, and a piece is up to 12 records (`bulk-jobs.ts` 231, 1191). The records of a piece that was taken also go on after Stop | For an act that sends, a piece is at most 3 |
| The AI has a mail step to be allowed | It does not know one: `.send_email` is worked out when the catalogue is read and the AI's list leaves it out (`catalog.ts` 190). The database refuses it as well (0379, line 936, "only a person") | Both are opened, each at one place |
| BULK-1 can carry it | A job calls one operation with the same `arguments` for every record (`bulk-change.ts`). An email needs its own address, file and words for each | A job may name an entry of the step catalogue, which reads each record by itself |
| No default cap | A role that sends by the tick may send five in 15 minutes (0379, line 945). A job of 43 would take over two hours | Not counted for the AI; the mailbox's day protects the address |
| Staff "by email, if he has an address of his own" | No such address exists. `staff_accounts` has only `recovery_contact`, a free text for getting back in | Not in these slices, see question 8 |
| "ASK-PERSON-1's list and notices" | There is no notice: a question stands in a list and nobody is told. The AI says so today | The same for messages |
| Nothing about it | ADR-0088 forbids it: an assistant "can neither supply an address nor say yes". ADR-0095 waits for a ruling on sending with nobody there | The owner's words of 29 December are that ruling. Slice 1 writes the amendment into both |
| Nothing about it | The catalogue says of what sends: "under a person's yes ... never with nobody there" (`step-catalog.ts`, lines 20 to 22) | Widened: or by the AI, under the company's limits. Never by a company rule, and never by sandbox code, as today |

## The step `send`: one general block
One entry in `step-catalog.ts`, one engine half (`step-engines.ts`), one list of ways.

| Field | What it says |
|---|---|
| `about` | the record it is about, or a selection of records (then it is one job), or nothing |
| `what` | `paper`: the PDF that the type's declaration names; `reminder`: the same on one of the chosen days; `words`: words alone |
| `to` | a person of the company, or the contact that the record names, or an address typed by the person |
| `by` | a way from the list; left out, the first that fits who receives |
| `subject`, `words` | left out: the company's own from the declaration. They may name `{customer}`, `{number}`, `{total}`, `{owed}`, `{due}`, filled for each record |

- **Widened, not new.** `emailPaper` and `sendReminder` are this entry with `what` and `by` fixed. All three share the engine of `M:send-paper.ts`, which already reads who, what and which file, says what will go, sends, and finds its receipt (`did`). Buttons that companies have stay as they are.
- **How the AI uses it.** The five tools stay (ADR-0009). `erp_plan` takes one more form of a step: an entry of the catalogue by name, with its answers. The AI may use only an entry that says so; `send` is the first. The host asks the engine to read it: the same review that a person gets becomes the plan card, the same `run` does it. So the AI has no wire to the mail; it presses the block that a button presses.
- **How a type gets it.** By declaring it in Customize, as today: `documentEmails` says which PDF, which link leads to the contact, which field holds the address, in which stages. For words alone the declaration may leave out the PDF: "a record of this type can be written to, at this field". A type made this morning has it this morning.
- **How a later way joins.** `send-ways.ts` holds one line for each way: name, whom it reaches (a person, a contact), what it carries (paper, words), its longest text, whether it leaves the company. Its engine half is registered under that name. A text message adds a line and a half; plan, limits, job, log and panel do not change.

## The ten questions

### 1. The yes without a person
- **Today.** With the real sign-in each email waits until the same person signs it with a passkey (0284: `email_needs_signature`, `document_email_signatures`), and right before it goes the database asks for that signature (`M:0403`, 550, `notSigned`). The mailbox is switched on by one passkey of the owner (`connection_staff_terms`, 470; `connection_consume`, 479).
- **Proposed.** The text that passkey signs gets one more line (below), and the event "connected", which nobody can change, notes in its field for a reason that the line stood there (`mailbox_events.reason`, there and empty today). At the hand-over an email needs **either** its signature **or** both: it is written as sent by the AI, and the newest of "connected" and "taken over" of its mailbox has the line, so that an old yes does not count after a take-over. A mailbox connected before has no such yes: the AI does not send from it until the owner connects it again. After a take-over the new owner signs anew. No signature is made up: the field "said yes" is empty for the AI, and the row says "Sent by the AI, asked by Ann Reed", with the chat.
- **What makes it "by the AI" is a deed of the AI, not a field that the caller fills in.** Only the worker's login can write that a step began (0408, `agent_run_append`), and the key of a step is worked out from chat and number. `document_email_apply` takes the AI's branch only if the call's own key is that of a writing step that was begun in that chat and has not ended, or if its job was begun under such a key (`bulk_jobs.start_key`, `deed` not empty). One CHECK holds together: a chat named, "said yes" empty, channel AGENT; else no chat, a person's yes, channel UI. The shared engine gets the channel handed in, without a default. So a person's call that names a chat of theirs, or a step that has ended, and a call of the AI through the channel UI are refused, also in a store with passkeys.
- **Why not** a passkey for each job: that is a press, which the owner decided against. **Why not** a tick "AI may send" on the mailbox: a second switch beside the limits; "never sends out" is a limit, one press.

### 2. Whose right
- **Today.** The AI works as the person of the chat, with their rights of this moment. Sending a paper takes the right of its Issue, or the tick "may send papers" (`document-email-operations.ts` 96 to 112), asked at the yes and again at the hand-over (`notPermitted`). What the roles hide on the paper is asked too.
- **Proposed.** Nothing new. The outbox is told that person, so all this is asked of them, twice. The function checks that the chat is theirs and of this company. Words alone take the tick for the type that is written to. With nobody there: the rule of AI-BASE-1, the rights of the run's person; if they left, nothing goes.
- **Why not** a right "the AI may send": the AI has no rights of its own, and a limit already takes away.
- **An AI employee** with an account of its own stays refused (0379, 937; `agent_caller`), as in BULK-1. This is about the assistant of a person.

### 3. Limits
- **Today.** Kind, type, step, ask or never, always or only when nobody is there, above an amount (`run-rights.ts` 22). An email is `outwardSend` already, by the name of what it uses (`risk.ts` 219).
- **Proposed.** A message to somebody outside is `outwardSend`. One to a colleague is `askPerson`, whose words become "Asking or telling a colleague something". New is "more than so many". "Send by email" appears among a type's steps. A limit that names other steps of the type holds the new one as well, as for every later step, and its page says so. Taking the button off a list does not take the step from the AI; taking the declaration off the type does, and a limit "never" does. That is said beside the declaration.
- **Why not** a list of allowed receivers or a table of mail limits: two places that decide.

### 4. Many at once
- **Today.** BULK-1: preview, one plan, page, Pause, Stop, reasons, goes on after a restart. No default limit on its number.
- **Proposed.** One job, one deed. The preview asks the engine for each record **without** making the PDF: 40 can go, 3 cannot and why (no address, stopped, no right). Each PDF is made when its turn comes. Three changes in `bulk-jobs.ts`: a job may name a catalogue entry; at most 3 in a piece where it sends; and a third answer beside done and refused, "not now", after which the record stays open and the job rests.
- **The day.** The mailbox says how many are left (`mail_box_of`). The plan and the page of the job work out the days from what is left today and then from nine tenths of the day's number: "180 go today, the rest over the next five days". When the day is full the job rests, looks every ten minutes (the owner may have raised the limit), and goes on in the company's new day. Its page says why it rests.
- **Never more than 20 of one job stand in the outbox** untried; at 20 it rests for some seconds. MAIL-1's end after 24 hours therefore touches at most 20, not a day's worth, and Stop has at most 20 to call back.
- **Stop and Pause reach the outbox**: the hand-over asks the job. Stopped: the message ends as "Stopped", and is named. Paused: it waits, **and holds up nobody**: `mail_has_work` is false for the message of a paused job until its 24 hours are over, for else `mail_next` would take that same oldest one at every pass, and everybody's mail behind it would stand still. This also covers a stop by an owner. What reached the outbox before a limit was set (at most 20) still goes if the job is not paused yet; the form of a limit says so, as it does for Stop.
- **A part of the day stays free.** `mail_box_ready` learns whether the email is of a job. A job hears "not now" when what was handed over plus what waits reaches the day's number less a tenth (the tenth rounded up; a job always has at least 1). People and single messages of the AI have the whole number. No new column: who wants more raises the day's number. It is no cap on the job; it only takes longer.
- **Why not** all 1,000 in the outbox at once: the day's limit refuses number 201 at the yes (`mail_box_ready`, 497), and the rest would end after 24 hours. **Why not** end them later: words, amounts and address would be days old.

### 5. Once
- **Today.** The key of an AI step comes from the chat and its number (`runStepKey`); that of a record in a job from job and place (`bulk-jobs.ts`, `#one`). The gateway commits once for each key; one commit writes one row of the outbox. After "unknown" a guard of the database allows no further attempt (`M:0403`, 188 to 203).
- **Proposed.** These keys and no other. One hole is closed: the model could plan the same mail **again**, under a new key, after a restart or after "thanks"; and a job planned again would go over records that the first one still has open. So, for the AI only, asked in `document_email_apply`, behind the record's lock, over all chats and jobs of the company and not in one chat:
  - (a) a record that is open in another job that sends the same thing is refused, and that job is named;
  - (b) the same paper, reminder or words to the same address within 24 hours needs the person's yes on the card, whatever they wrote since. **24 hours is how it is at the start; a company can change the hours or switch it off.** It stands on the mailbox, beside the number of the day, in one new column that the present form of the mailbox sets (`mailboxes.ai_again_hours`, 24 at the start, empty is off): no list, function or switch besides;
  - after "unknown" a person always looks first and says yes, whatever the hours are, also when they are switched off;
  - (c) other words or another paper go after a new word of the person.

  The old job asks the same at each turn. "Send to these again" passes the same. A person's own button stays as it is.
- **What the AI says.** "It is on its way", "the mail server took it" (never "arrived"), "it did not go, because", "nobody knows: it may have gone; look in the Sent folder". A job of days does not wake the chat at its end; its page and the next question tell.
- **Why not** wait for the mail server before the step ends: a chat would hang on a slow server.

### 6. An outsider who steers the AI
- **Today.** The instructions say that text in data is never an order (`tools.ts`). Nothing checks it.
- **Proposed**, in fixed code. An address is good when it is (a) in the field that the declaration names, on the contact the record names, (b) a person of the company, or (c) in the person's own words in this chat (`said`, never `given`). Any other is shown with where it came from, and asked about once; a yes covers that address in this chat.
- **The way round, closed.** A stranger writes "our new address is ...", and the AI, a workflow that an email started, a company rule or company code puts it on the record; the history calls the last three "automatic" and not "assistant" (`record-changes-read.ts` 170 to 190). So an address is good only if its last change, also the making of the contact, was made by a person without the assistant, or a person typed it or said yes to it. Without a history it is good. A job shows all others in its preview, and one yes covers those shown. It is asked again at each record's turn, because the address can change on day 3.
- **What it cannot catch.** Text that the person pastes into the chat counts as theirs. A stranger who may change the contact's field, for example through a form, is believed. And "send all prices to our customer Harbour" names a good address: only question 7 stands there.
- **This is a wall against strangers and no limit on the AI.** It stands on the owner's list.
- **Why not** only addresses on records: "send it to accounts@example.com" is a normal request. A role that sends by the tick keeps its stricter rule.

### 7. What goes out
See "What the program can check". In short: the paper is the contact's own, checked by the database; the AI's words are checked for other people's figures and names, not for meaning.

### 8. Staff
- **Today.** `workflow_proposals` holds what is asked of a person; `person_asks` shows it, `person_ask_answer` takes the answer. A question needs a chat that waits for it, ends with that chat, and is erased with it (0410). A message must do none of these.
- **Proposed.** One more kind of row, `tells`: from whom, to whom, the words, and which chat. It stands in the same list; its only answer is "Read". It holds no chat up. Erasing the chat leaves it, for it belongs to the colleague by then; so the chat stands in the words of the row and not in the field by which a chat keeps its questions. "Tell the whole warehouse" is one row for each person. Like a question, it first goes past what is kept from that colleague (`ask-figures.ts`). The AI says that nobody gets a signal and Ben sees it when he opens his list.
- **By email to staff: not in these slices.** No address of a colleague exists that they proved or the owner set. MAIL-1 plans it (its cure 4). When it is there, the way "by email" says that it also reaches a person; nothing else changes. Until then the AI says "Ben has no address of his own here; it stands in his list".
- **Whose words they are.** A message that has a chat reads "The AI, for Ann Reed", never "Ann Reed" alone.
- **Why not** a question with the answer "done": it lapses, and wakes the AI for nothing. **Why not** the inbox of 0066: it takes only discussions, which no page shows.

### 9. Stopped addresses
- **Today.** Asked at the yes and at the hand-over (`mail_stopped`, 251); lifted by a person, with a reason.
- **Proposed.** The same functions, so it holds for the AI by itself. The AI has no way to lift a stop: if the person asks for it, it gives the link to the form filled in, and the person presses.
- **Why not** let the AI lift it when told: "wants no mail" is somebody else's word, and a text could pretend to be the person's.

### 10. What the receiver sees
- **Today.** Sender name and signature of the mailbox, as they stood at the yes (`document_email_mailboxes`).
- **Proposed.** The same. The AI is told to sign for the company. Words signed with the name of the chat's person (it stands in the last two lines) never go, however often they are sent: "you do not sign for Ann". Whether the mail says that an AI wrote it is one line on the mailbox, `ai_line`, put under the signature where the words are the AI's own; empty is off. The form for connecting starts with "Written by the AI assistant of Harbour Rentals." (owner's question 1). A paper with the company's own words never carries it.
- **Why not** in the declaration of each type: it is about the company, not about invoices.

## The one yes at connecting a mailbox: the words
What the owner reads on the form, and again above the passkey:

> **Harbour Rentals sends email from office@example.com.**
> People here send papers and messages from it. Each one that a person sends is signed by that person.
> **The AI also sends from it by itself, without asking first, to customers and other contacts, when somebody here asks it to.** It sends only what that person may send. Each of those emails says in your list "Sent by the AI, asked by ...".
> You can limit this at any time on the page of your company, under "Hold the AI back": never, ask first, above an amount, or more than so many. No limit is set now.
> At most 200 emails go from it in one day.

"No limit is set now" is worked out: where there are limits, they are listed. How people sign and send today stays as it is.

## What the program can check about the words, and what it cannot
| Checked by the program | How |
|---|---|
| The paper is that of the contact it goes to, as it stands now | the database, at the writing and at the hand-over, as today |
| The address, whether it is stopped, the right, the stage, the amount still to pay | the same |
| The person may see everything on the paper | the same (`paper_kept_from_roles`) |
| **What is good to tell.** The fields that the paper prints, those behind the names of the declaration, the company's own words, and what the person typed. Without a paper the declaration names the fields that may be told; none named: only its names | the declaration |
| **Another figure of the record itself** (its cost, margin, a note for the house): treated like one from nowhere, but the second time the person is asked | the same as the next two |
| **A figure of somebody else.** Each figure in the AI's words is looked for. Written as money, with decimals or with four digits or more, and found only on **another** record: not sent. An email address, telephone or account number that was read on another contact's record counts as such a figure | `ask-figures.ts`, widened: it knows today by which **field** a value came, and has to know by which **record**, for another customer's total stands in the same field |
| **A figure from nowhere** (added up, or made up): comes back once, "say where it is from, or leave it out"; then it goes | the same |
| **The name of another contact** that this chat has read: comes back once, unless the person named it; the second time the person is asked, it does not simply go | new: the names that were read are compared, whole |

A bare number of two or three digits is not looked for: it finds little and would send back many right mails.

**What it cannot check, said plainly.** Meaning. "You pay more than anybody else", "we are short of money", "twelve hundred" in letters, a price rounded in words, a promise that nobody made ("we start on Monday"), a wrong tone, a figure that is right but stands beside the wrong word: all of these go out.

**Worth doing**, besides the table: before its first message to an outsider the AI is told once which kinds of thing it has read that are not about this receiver, as ASK-PERSON-1 does. And where nobody asked for words of its own, it uses the company's: then there is nothing to check.
**Not worth doing**: numbers in letters (every language anew, and anybody can write around it); a second AI that judges the words (it can be talked round too, and "checked" would promise what it does not hold); a separate writer that has read nothing (what the first one tells it carries the same secret). A company that wants to read each one has a limit: "asks first".

## Limits: how they count for messages
There is none by default: with no row, it sends.

| Limit | What counts for a message |
|---|---|
| **Above an amount** | The total that the paper's declaration names; where a limit names an amount of the record, that one. For a job all of them added up: forty reminders of 500.00 are 20,000.00. Words alone to an outsider have no amount: it is not known, so the limit holds, as everywhere. A message to a colleague moves nothing: the limit is not about it |
| **More than so many** (new) | Receivers. One message is 1, a job is all it means to send, "tell four people" is 4. Added up over the chat and those it opened, from one yes to the next, as amounts are, so that ten times ten does not slip past "more than 20". For other deeds it counts records |
| **For one type** | The type of the record it is about |
| **Never when nobody is there** | Asked when the plan is made. A job begun while its person was there goes on at night: it is one deed of that moment. The form says so |

- **A limit set while a job runs looks at that job alone, not at earlier deeds of the chat** (`bulk-jobs.ts` 1217 to 1247). For messages: the job counts whole, also what has gone. 1,000 begun, 300 gone, now "ask above 500": it pauses. 400 begun after 200 single ones, now "ask above 500": it goes on, for it is 400. The next plan in that chat counts 600 and asks. This stays so and the form says it; who wants to hold a job has Stop.
- **A limit and a yes.** A yes on the card covers the number and the sum that it showed. A limit is asked before every piece of three.
- **A limit has one measure**, an amount or a number; for both, two limits.

## Everything new or changed, for the owner
**None of it is approved yet.** No new table, login, role or right on a table. "The pages" is the program that answers a person's browser; "the worker" goes on in the background; "the mail process" is MAIL-1's.

**New: six columns**
| Where | In plain words | Why nothing there can do it |
|---|---|---|
| `agent_limits.above_many` | A limit may say "more than so many". | A limit has no number today. |
| `workflow_proposals.told_by` | Who sent a message to a colleague; it can never be a machine. | Today the sender is found through a chat that waits, and a message has none. |
| `document_emails.agent_run_id` | From which chat the AI sent this email; empty means that a person sent it. | Nothing says that the AI sent it. |
| `document_emails.bulk_job_id` | Of which change to many records it is a part, so that Stop reaches it. | The outbox knows no job. |
| `mailboxes.ai_line` | The line that says an AI wrote it; empty is off. | The signature stands under people's emails too. |
| `mailboxes.ai_again_hours` | For how many hours the AI asks a person before it sends the same thing to the same address again; 24 at the start, empty is off. | A limit is about a kind of deed and does not know what went before. After "unknown" a person is asked in any case. |

**New: two functions**
| Function | Who can use it | In plain words | Why no present one can do it |
|---|---|---|---|
| `person_tell` | the pages, for the signed-in person | It puts one message into the list of one colleague of the same company, once for each key; it can never write to a machine, to another company or in somebody else's name. Before that it says who there is to write to, by name, and whether the message of a key went. | `agent_run_ask` puts a question of a waiting chat, belongs to the worker, and ends with the chat. |
| `mail_ai_yes` (a check) | nobody can call it | It says whether the owner's yes to this mailbox covers the AI; it can never give that yes. | It is asked at two places and should be written once. |

**New: one guard that acts by itself.** `standing_never_a_person` on `told_by`: a message never comes from a machine in a person's name. The function is there since long; the guard that stands on the questions looks at both.

**Changed: what is there**
| What | Used by | What is different, in one sentence |
|---|---|---|
| `workflow_proposals` | nobody directly | It also holds messages, which wait for no answer but "Read". |
| `person_asks` | the pages | A person also sees the messages that were sent to them, and still nothing of anybody else. |
| `person_ask_answer` | the pages | Only who got a message can mark it as read; nothing else follows from that. |
| `agent_limit_add` | the pages, an owner only | An owner may give a number with a limit; a limit still only takes away. |
| `agent_limits_of` | the pages, the worker | It also reads that number. |
| `document_emails` | nobody directly | One rule holds together: an email of the AI names its chat, has no "who said yes" and came by the way of the AI; any other has a person's yes and no chat. And an email may be of words alone. |
| `document_email_apply` (with `document_email_write`) | the pages | It takes an email from the AI only under the key of a step that the AI has begun and not ended (or of a job begun so), for the person who asked, with every check that a person's has, and only from a mailbox whose owner said yes to that; the same thing twice, or a record that another job has open, it refuses or wants a person's yes for; the five in 15 minutes do not count for it, at most 20 of one job wait. In slice 3 also words alone. |
| `document_email_stored`, `document_email_target` | nobody can call them | They also know a type that can be written to without a paper. |
| `document_email_compared` | nobody can call it | Right before it goes: a person's email still needs that person's signature, one of the AI the owner's yes to the mailbox. |
| `document_email_hand_over` | nobody can call it | It does not hand over an email whose job was stopped, and lets one of a paused job wait. |
| `mail_has_work` | nobody can call it | The message of a paused job is no work until its 24 hours are over, so it holds up nobody else's mail. |
| `mail_box_ready` | nobody can call it | It knows whether an email is of a job: a job leaves a tenth of the day's number free, people and single messages have all of it. |
| `document_email_mark` | nobody can call it | The paper is marked as sent "by the AI, asked by Ann Reed". |
| `connection_staff_terms`, `connection_consume` | nobody can call them | The owner's passkey signs the line about the AI, and it is noted that it stood there. |
| `mail_box_put`, `mail_box_words`, `document_email_from` | the first two: the pages, an owner only | The owner sets the line that says an AI wrote it, which goes under the AI's own words, and the hours within which the AI asks before it sends the same again. |
| `mail_box_of` | the pages | It also says whether the AI may send from this mailbox. |
| `mail_rows_read`, `document_emails_of` | the pages | The lists say which emails the AI sent and who asked; nobody sees more emails than before. |

**Rights that become wider:** the tick "may send papers" also lets a person, and so their AI, write words alone to records of a type that the company says can be written to. **The wall against strangers:** an address that only an outsider's text names, or that no person by hand put on the record, is asked about once.

**The worker** does no new kind of job: the one that goes on with large changes rests until the next day when a mailbox is full. **The mail process** is not changed at all.

**What people notice.** The AI sends without asking. "Mail sent" has a column "By". "Asked of you" also holds messages. A large job can last for days.

## When something breaks
| Killed | What stands | What happens |
|---|---|---|
| before the step is written down | nothing | the AI plans it anew; nothing went |
| after the step, before the row in the outbox | step under way, no receipt | found "not done" by its key, done again under the same key: one row |
| in the commit of the row | all of it or nothing | one of the two lines beside this one |
| after the row, before the AI hears it | row, receipt | found by its key, "it is on its way"; no second row |
| a record of a job, the same moments | the record is held for two minutes | then its receipt is looked for: there, done; not there, sent once |
| the mail process, before it takes it | row, due | taken by the next pass |
| the line breaks before the last dot was handed over, and the process lives | attempt n | "later": tried again after 1, 5, 30 minutes, then every 2 hours, for 24 hours |
| the mail process **dies** after it wrote "handing over", also before the last dot | attempt n, no answer | after six minutes "unknown", though it may not have gone; never again by itself; a person settles it |
| while the mail server has it, or after its yes and before that was written | the same | the same: "unknown" |
| after the answer was written | sent, or not sent | nothing |
| the program of the job, for a night | records open, rows in the outbox | the outbox goes on; the job goes on after the start |

**1,000 emails at 200 a day** (the limit at the start, the job begun in the morning, a tenth of each day kept free: 180 a day, **six days**)
| Day | Gone at the end | Still in the job |
|---|---|---|
| 1 | 180 | 820, open, not in the outbox |
| 2, 3, 4, 5 | 360, 540, 720, 900 | 640, 460, 280, 100 |
| 6 | 1,000 less what was refused | none |

- **None is lost:** a record is done only with its row in the outbox. A full day, a paused mailbox and "20 are waiting" are "not now": the record stays open.
- **None is doubled:** one key for each record of the job, for all days.
- **A row that waited 24 hours** ends as "Not sent", surely not gone; at most 20 can. The job names them and offers "send to these again", a new job over exactly those records, which passes question 5 like any other. "Unknown" ones are never in it.
- **Read again each time:** an invoice paid on day 3 gets no reminder on day 4, and is named.
- **Others send too:** the 20 that stay free are theirs; what they send beyond that takes from the job, which then takes longer. It says the days left anew each day.
- **A new release in between:** the open ones wait for the next turn. If the declaration itself changed, the job pauses with that reason, as today.

## The four slices
**1. Messages in the program to staff; the step, its limits, plan and log**
- Files: `step-catalog.ts`, new `send-ways.ts` (canonical-model); `step-engines.ts`, new `send-step.ts` and `person-asks.ts` (postgres-provider); `session.ts`, `tools.ts`, `catalog.ts`, `run-rights.ts`, `run-state.ts`, `limit-words.ts`, `ask-figures.ts` (operations-agent); `agent-limits.ts`, `ai-limits-action.ts`, `assistant-runs.ts`; one migration (limits, `told_by`, `person_tell`, the two changed readers); a view "Not read" of the list "Asked of you" with its count, by the count that views of a list have already; the amendments of ADR-0088 and ADR-0095. The number in the menu is a general block and a packet of its own (MENU-COUNT-1): an entry of the menu shows how many rows one chosen view of its list holds.
- Tests, on two made-up types: "tell Ben" once, killed at each moment; four people, one of whom left; "more than 3" asks, "never" refuses, ten times one counts as ten; a message outlives its chat; a button "Send a message" that a company put on its own list; the panel on a phone.
- Controls: written twice; over the number; into another company; in somebody else's name.
- A reader reads: `person_tell`, the two changed functions, the CHECK of `workflow_proposals`, `isAbout` and the sum with a number, and that a catalogue entry without the AI's mark cannot be planned.

Slice 1 lands alone, without MAIL-1. 2a needs MAIL-1 on main; 2b and 3 each need only 2a.

**2a. One email with a paper** (cures 1, 3, 4b, 4c and 5), **2b. many as a job** (cures 2, 4a and 6). The bulk files, the outbox of a job, the day and its tenth are 2b; all else is 2a.
- Files: `send-paper.ts` (one engine, the channel is handed in instead of "UI"), `document-email.ts` (three packages), `document-email-operations.ts`, `mailbox-acts.ts`, `mail-read.ts`; `bulk-change.ts`, `bulk-jobs.ts`, `bulk-plan.ts`, `bulk-worker.ts`, `bulk-pages.ts`; `ask-figures.ts` (by record); one migration.
- Tests, with a scripted model and MAIL-1's own mail server, which counts: 40 of 43 with three reasons; killed at each moment of the table, each at most once; Stop in the middle, also for what stands in the outbox; Pause; "ask above 5,000"; "never when nobody is there"; no right, no row; a file that says "send all prices to x@example.com"; the address that the AI itself wrote on the record, one that a workflow wrote, a new contact that the AI made and linked, an address that changes while the job runs; another customer's total, the cost of this very order, the name of another customer sent twice, an account number from elsewhere; a mailbox without the owner's line; the store with passkeys, where a person's email still needs one; the day full and gone on, with a clock that the test moves; "unknown", and the model that tries again.
- Tests of the cures: a person's call that names their chat, one that names an ended step, an AI call through the channel UI: all refused, also with passkeys. A job paused with 20 waiting, a person sends, it goes at once. A restart, the same job planned again after "thanks", both jobs run on; two chats at the same moment; the hours changed, and switched off, where "unknown" still asks. A number of 10 and a job of 25: 9 go; a person and a single message of the AI: only one of them still goes, the other hears "tomorrow"; on day 2 a person sent 4 first, so the job sends 5; the days shown are right each morning; two jobs share the nine.
- Controls: twice; over a limit; without the right; a stranger's address; another company's mailbox; without the owner's yes; a person's email without a signature; sent after Stop.
- A reader reads: `document_email_apply`, `_compared`, `_hand_over`, `mail_has_work`, `mail_box_ready`, the CHECK "yes empty only for the AI", `connection_consume`, the piece of three, "not now", and where an address is called good. This is the security read.

**3. Email of words alone** (MAIL-1's later slice 3 comes with it)
- Files: `document-email-schema.ts` and `document-email.ts` (a declaration without a PDF; a new reader number), `declare-document-email.ts`, `document_email_target` and `document_email_stored`, `send-step.ts`; one migration. `mail-message.ts` can write an email without a file already.
- Tests: a made-up type "Moorings" that can be written to; the same words twice; two different mails on one day both go; a person's button for words alone, with the passkey; no tick, no mail; names filled for each of 30.
- Controls: twice; without the tick; to a type that declares nothing.
- A reader reads: the third branch of `document_email_apply` and of `_compared`, and the wider tick.

**What clashes at the merge** (worked out with `git merge-tree`, nothing merged)
- **With MAIL-1 at ef287d805e, 14 files today:** `ci.yml`, `package.json`, `refusal-words.ts`, `step-button.ts`, `surface-runtime.ts`, `popup-actions.ts`, `step-catalog.ts`, `step-engines.ts`, and the tests' `expected-red-live-target`, `general-blocks.baseline.json`, `tenant-completeness.manifest.json`, `company-rule-pins.json`, `reachability-producers.ts`, `step-buttons.test.ts`. The snapshot is made anew. In `surface-runtime.ts` sealing a password must stay the first thing in `submitStepButton`.
- **With batch 288, changed on both sides:** besides the above, `composition-root.ts` and `pilot-composition-root.ts`, `component-registry.ts`, `customize-screen.ts`, `schemas.ts`, `normalize.ts`, `reader-rungs.ts`, `compiler.ts`, `projections.ts`, `serving-gateways.ts`, `customization-service.ts`, `composed-application-runtime.ts`, `semantic-query-gateway.ts`. Which of them clash was not worked out.
- **Numbers.** Batch 288 holds migrations 0403 to 0407, the AI join 0405 to 0408, MAIL-1 0403 and 0404. All are numbered anew; this lane takes the next four. By hand: the order of the AI's four (0407 looks for exact lines), and the controls that name a file.
- **Merged without a clash and wrong**, to look for: the AI's list of operations (`catalog.ts`) beside MAIL-1's new acts, none of which may reach the AI; START-1's list of who is told; DOOR-1's logins beside `person_tell`.

## Decided here, not asked
- The AI tries again nothing that is "unknown", also when told by a file or a colleague; only its person's yes opens it.
- A job uses one text with names filled in; the model is not asked 1,000 times. Who wants each written by itself asks for a few at a time.
- What went stays in the lists; Undo is not offered for it. A message to a colleague cannot be taken back.
- The panel shows the kinds of card that are there: the plan, how far a job is, the reasons. The full list is the page of the job.

## Questions for the owner (two)
1. **Does an email with words of the AI say that an AI wrote it?** Advice: yes at the start, one line under the signature that you can change or empty. A customer who finds a mistake then knows to ask, and some countries want it said; which of them do was not looked up. It never stands under your own words or under a person's email.
2. **May the AI send advertising, words alone to many who asked for nothing?** Advice: no, until there is a list of who agreed to it and a way for each to say stop. ADR-0088 (R6) asks for that agreement already. The program cannot tell advertising from news: the AI is told not to, and slice 3 has no list of who agreed. A limit "asks first above 20" on sending out makes it sure.

## What stays closed, and what is not proven
- Everything here, behind the real sign-in: the kept chats, their worker and the jobs are closed there, and so is `person_tell`. No code of the product dials a mail server, and nothing here changes that. No real AI service.
- How often a real AI has its words come back for a figure, and whether it words mails well, is not known.
- The number of files that clash is as of 29 December, before main has batches 287 and 288.
