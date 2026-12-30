# FIT-PAPER: papers, files, signatures, email, files in, people outside

## For the owner

**What a small business meets today that it should not.** Ana cleans houses, alone. She makes a bill.
On its page stands a box "Sent: Not sent yet. The app does not send it for you." and a box "Files".
Both stand there on every bill, and "Files" on every record of every kind, also when she wants neither.
In Customize she is offered photo places, signatures, papers, bringing in files, showing things to outsiders and pages
for outsiders, all at once. To make her one paper she meets 48 boxes, and one is a time zone that starts wrong.
**What fits already.** Email, links for customers, signatures, bringing in a file and pages for outsiders are true parts:
on the records themselves nothing of them is there until it is added. The trouble is in four or five places around them.
**What the biggest business lacks.** All files and papers together may take 100 megabytes, for the whole installation.
A paper has no logo and no address of the company by itself, prints English and French only, and cannot print some letters
of names from other countries. One person signs a paper, never two. Every change in Customize ends all open customer links.
**Two things to repair, whatever else is decided.** When Ana adds "Send by email", the page still says the app does not
send. And when "the customer says yes or no" is taken off, the record stays locked, and nobody is told.
**What I propose.** 1. "Files" shows on a kind of record when it was added there, or when the record holds a file.
2. "Sent" becomes a part. Whoever does not add it is never asked. 3. Customize offers a paper part when its moment comes.
4. A paper is ready made: it takes language, currency, page and time from the company, and asks one thing, "Is this right?".
**Worked example.** Ana issues her first bill of 120.00. The page shows the bill and one button, "Make the paper". She sees
it, says yes, and prints it. In March a customer asks for it by email. She types that, or presses "Make the paper" again,
and is asked once: "Do you want to send papers by email from here?" She says yes; the button "Send by email" is there, on
the bill from January too. In June her daughter helps, and photos of a broken lamp must be kept: she says
"photos on a job", and only then is there a place for photos, on jobs alone. Nothing else ever appeared.

Everything below is for the builders. Main is `412a72fd20`. `RAN` = I ran it and saw it; `READ` = read in the code.

## 1. How it was seen

- Pages of a company with four own record types and no paper part, over HTTP on PostgreSQL, from the shipped application
  (`withShop(…, shopRelease([]))`, eight pages saved and counted). `RAN`
- An issued bill with a paper, once without and once with "Send by email" (`openEmailWorld`, `emails: []` and one). `RAN`
- The design functions called directly: role boxes, the drafter's list, the lock below. `RAN`
- Existing tests run here on PostgreSQL: section 11.
- The demo server has no sign-in for people outside. What a real installation adds there is `NOT CHECKED`.

## 2. The core

This lane has no engine, so it has no core that everybody must have. A company with no paper at all is right.
The least each part needs is small, and much of what is asked today can be filled in unseen:

| Asked today | Where | Truly needed? |
|---|---|---|
| Language of a paper | `customize-screen.ts:7615` | No: the company's language |
| Time zone, typed by hand, starts as `UTC` | `customize-screen.ts:7616` | No: the company's own clock. `UTC` is wrong for nearly everybody, and a wrong day may print |
| Currency, page size, digits, page numbers | `customize-screen.ts:7617` and after | No: the company's currency; page size by country |
| Six fields, each with "If empty" | `customize-screen.ts:7580` and after | Only when the ready paper is not right |
| "Issued number" and a heading | same form | No for a bill: the type already says both |
| "Customer link recipient" on each link of a new record type | `customize-screen.ts:4157` | No: only for a link to customers, which almost nobody has yet |
| Hours, days to read, for a customer link | `customize-screen.ts:3706` | A start value is enough |

The template form for a type with five fields shows 48 controls, 4 of them required. `RAN` (counted `select`, `textarea` and visible
`input` in the main part of `/?customize=1&documentTemplate=…custom_pump`).

## 3. The parts

| Part | Needs first | Not beside | What appears, and how it is kept away today |
|---|---|---|---|
| `paper.files` Files kept with a record | nothing | | Panel "Files" on every record: **always there** |
| `paper.fileplaces` Named places for photos and files | files | | The place itself: company adds it |
| `paper.layout` Own papers as PDF | nothing | | "Generate PDF": company adds it |
| `paper.label` Labels with a code | layout, codes (STOCK) | email, link, signature | company adds it |
| `paper.sent` Keeping track of what was sent | bills (OWED) | | Panel, button, list filter: **always there** on customer bills |
| `paper.email` Send papers by email | layout | label | company adds it |
| `paper.remind` Reminders of unpaid bills | email, due dates (OWED) | | company adds it |
| `paper.link` A link to read a paper | layout, a link to the customer | label | Button: company adds it. Question on every new link: **always there** |
| `paper.decide` A customer says yes or no | link, stages (FLOW) | signature on the same link | company adds it |
| `paper.handin` A customer hands in files | file places | | company adds it |
| `paper.sign` A signature on a paper | layout, link | decide on the same link | company adds it |
| `paper.import` Bringing in records from a file | nothing | | company adds it |
| `paper.outsideview` What people outside may see | nothing | | company adds it |
| `paper.outsidepage` A page for outsiders | view, for more than words | | company adds it |
| `paper.connections` Connections to other services | nothing | | Module mounted empty; the settings link is **always there** |

Good patterns that exist and should be copied: "Import from a file" is not on a list that has not taken it (`RAN`, on three lists;
`surface-runtime.ts:5954`); "Raised from" and "Brought in from a file" are offered as lists only where the design has them
(`paper-facts-source.ts:34`); the button "Customer access" is offered only on types with a link (`step-catalog.ts:619`);
and one role box is offered only when its part exists (`role-choice-words.ts:60`).

Every place a part shows, with `file:line`, stands in `PAPER.json`.

## 4. The leaks: 10, worst first, by how often A or B meets them

1. **"Files" on every record page.** `component-registry.ts:11023`, called for every record at `surface-runtime.ts:5020`. The only
   question asked is whether the server has files at all. Where uploads are off it is an empty box with the
   heading "Attachments" and nothing to press. `RAN` twice: a pump without uploads, a bill with them.
2. **"Sent: Not sent yet."** on every issued customer bill, `surface-runtime.ts:6672`. The default is "yes" for customer bills
   (`issued-paper.ts:33`), and brings the list filter "Issued, not sent" and two actions. `RAN`
3. **Customize offers six paper blocks to everybody**: "A new files field" (7 controls), "Ask a contact to sign" (a box that says
   what is missing first), "Document templates", "Records from a file", "Show outside the company", "A page for people outside". `RAN`
4. **The paper form asks what the company already said** (section 2). A needs one paper, so A meets this on day one. `RAN`
5. **Four boxes on every role**: opens files, adds files, makes papers, sends papers. Offered to a company with no paper and no
   email. `offeredRoleChoices`, `role-choice-words.ts:56`. `RAN`
6. **"Customer link recipient"** at every link when a record type is made: 4 times on the Customize page of a company without a
   single customer link. `RAN`
7. **"Customer photo categories"** in the files form of a company whose customers never sign in. `customize-screen.ts:4493`. `RAN`
8. **Inner records offered to outsiders and for papers**: "Show outside" and the lists of papers name journal drafts, period locks, stock balances
   and reservations (the files form lists 25 types, 4 of them the company's own). `RAN`
9. **"Company address and map settings"** under Company settings, with a lookup limit and a spend limit in USD. `customize-screen.ts:3733`. `RAN`
10. **The assistant's list**: 10 of its 109 lines, and 13,233 of 282,235 characters of full descriptions, are about this lane, for
    every company (`drafterCatalogLines`, `describeDrafterKind`). `RAN`. Handed to ASSIST.

**Not leaks but faults, met by who did add a part:**
- **F1.** With "Send by email" added, the "Sent" box still says "The app does not send it for you", on the same page as the button. `RAN`
- **F2.** An "Email" box with a heading and nothing in it, until the first email went. `component-registry.ts:13058`. `RAN`
- **F3.** The lock of a yes-or-no link stays when the link is taken off. Section 6. `RAN`
- **F4.** Links of a file request and files places cannot be taken off at all. Section 6. `READ`

## 5. What stays guarded when it is not seen

| When | Today | Must stay |
|---|---|---|
| A record holds files, and "Files" is not added for its type | The panel is always there | The record with files shows them. Hide the empty box, never the files |
| A bill was sent, then voided | "This document was voided after it was sent. Tell whoever received it." (`surface-runtime.ts:6676`) | Said whenever a send is stored, also when `paper.sent` was taken off |
| Two people send the same bill | Database refuses a second "sent" behind the document's lock (0243) | Unchanged. Email writes the same fact, so it needs no "Sent" part to be safe |
| A paper would print what its maker may not see | Not made, and said (`document-attachments.ts:234`) | Unchanged |
| A paper is retired that an email or a link uses | The compiler refuses the email without a paper in use; links are named and ticked | Say it at the button: "Your email uses this paper" |
| A record cannot be changed because a customer decided | Locked in the design | The refusal names the link. Today, after the link is gone, no reason is left |
| Rows of an import that are wrong | Come back as a file with the reason | Unchanged |
| Outside pages dark, or something left out | The page for staff says why (`outside-door.ts`) | Unchanged |

The place where hiding could do harm is `paper.sent`: a list "Issued, not sent" that is gone can no longer warn. So a company that has
used it even once keeps it (section 7).

## 6. Adding it later, and taking it off

| Part | On the day H adds it | One-way? |
|---|---|---|
| files, layout, import, outside, email | Works for all old records at once | No |
| `paper.sent` | Every old bill would read "Not sent yet", which is not known | No, but the words are wrong for old bills |
| `paper.email` | The customer needs a text field for the address; it is empty for all old customers. The owner can leave it out and type it each time | No |
| `paper.link`, `.handin`, `.sign`, `.decide` | The link to the customer must have been marked "recipient" **when the link was made**. Adding it again with the mark is refused: "This record type already has a link with that name." (`RAN`). The way out is a second link with another name, filled on every old record | **Yes** |
| `paper.decide` | A type without lines may from then on be changed only in its first stage; old records in later stages lock the same day (`apply/document.ts:448`) | **Yes** |
| `paper.fileplaces` | Empty places appear; loose files do not move into them | **Yes**: no kind of change takes a files place or a category off (its definition has no "retired", `schemas.ts:3947`) |

**The lock that stays (F3), run step by step** on a made-up type "Estimate" with Draft, Sent, Accepted, Declined:
before: no limit on editing. With the link: editable only in Draft. Paper retired with its link: links 0, still editable only in Draft.
The cause: `applyDocumentTemplate` only filters the links (`apply/document.ts:72`), and `settleEditLimits` returns early for this kind of
limit (line 538). The signature rule does it right: its limit goes with it.

**A part no longer used.** Emails and sends stay stored, but the page shows them only while the part is there: H, after selling
its rental side, can no longer see on an old bill to whom it was emailed. A part taken off should leave its history readable: "Sent by email
on 3 May to …", without a button.

**Any change ends open links.** Whatever goes live in Customize ends every open customer link, also one that has
nothing to do with it; the approver is told how many (`documents.ts:32`; `customer-link-days.test.ts`, run here). For A this is nothing.
For G, with changes every week and links of 14 or 90 days, the link of days does not hold.

## 7. The top end: what stands in the code

| Limit | Number | Where |
|---|---|---|
| All stored files and papers of one installation | 100 MB | `0048_document_attachment_authority.sql:197`, still so in `0398` |
| Files waiting to be checked, together | 40 MB | `documents.ts:104` |
| One file; one made PDF | 20 MB; 1 MB | `documents.ts:103`; `document-pdf.ts:41` |
| Files in one place | 20 | `schemas.ts:3953` |
| Parts on one paper; columns in a table; own lines | 24; 6; 300 | `document-template-schema.ts:158`, `:137`; `documents.ts` |
| Languages; currencies of a paper | en-CA, en-US, fr-CA; CAD, USD, EUR, GBP | `document-template-schema.ts:101`, `:117` |
| Letters | those of Western Europe only; other names are refused | `documents.ts:146` |
| Logo; colours | none; one fixed pair for every company | `document-attachments.ts:1714`; `document-company-brand.ts:26` |
| Emails for one kind of record | one paper, one set of words, one address | `document-email.ts:210` |
| Real sending | none on main: "Nothing will leave: no mail service is set up" | `mail-sender.ts:46` |
| Signers of one paper | 1 | `schemas.ts:3960` |
| A link to answer; to read; to sign or hand in | 14 days; 90 days; 24 hours | `documents.ts:11` to `:15` |
| Rows of one import | 100; 300 with a key; 50 with a step; 256 KB | `record-file-import.ts:16` to `:24` |
| Views and pages for outsiders | 64; 32 | `outside-view-schema.ts:12`; `outside-page-schema.ts:11` |

100 MB is the one that G meets first: at 100 KB a paper it is about 1,000 papers. One paper for one record type cannot
speak French to one customer and English to the next: the language belongs to the paper, not to the customer.

## 8. People in a company of 40

| Part | Who needs it | Are the others spared? |
|---|---|---|
| files | whoever does the work, and the clerk | No: everybody sees the panel; rights decide only what works |
| papers | sales, the bookkeeper | Partly: a role needs the box, but the name of the paper stands on the page |
| sent, email, reminders | who bills | No: "Only somebody who may issue this document can record that it was sent." stands there for a driver (`surface-runtime.ts:6684`) |
| links, signatures | sales, the counter | Yes: what a person may not do is no offer (`customer-access-action.ts:43`) |
| import | one person, once | Yes: only who may make such a record sees it (`record-file-import.ts:2193`) |
| outside pages | the owner | Yes |

## 9. The table

| Part | A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|---|
| Files | later | later | needs | needs | needs | needs | needs | later |
| Named places for photos and files | never | never | needs | needs | later | needs | needs | later |
| Own papers | needs | needs | needs | needs | needs | needs | needs | needs |
| Labels | never | later | later | later | needs | later | needs | later |
| What was sent | later | later | only some people | only some people | only some people | only some people | needs | later |
| Email | later | later | later | needs | needs | needs | needs | later |
| Reminders | later | later | later | needs | needs | needs | needs | later |
| Link to read | never | never | later | later | later | later | needs | later |
| Yes or no | never | never | later | needs | later | needs | needs | later |
| Customer hands in files | never | never | later | later | later | later | needs | later |
| Signature | never | never | needs | needs | later | needs | needs | later |
| Records from a file | later | later | later | needs | needs | needs | needs | needs |
| What outsiders may see | later | later | later | later | later | later | needs | later |
| Page for outsiders | later | later | later | later | later | later | needs | later |
| Connections | never | never | later | later | later | later | needs | later |

Checked against a business that is none of these, a music school with 90 pupils: it needs own papers, email, reminders and
"yes or no" (a parent agrees to a term), never files on lessons or a signature. The same parts cover it; nothing had to be added.

## 10. What I propose

**No new kind of part and no new screen.** Each change widens something that exists.

| Part | Declared in | Without it, the engine | Moment of need, asked once | First five minutes |
|---|---|---|---|---|
| files | a "Files" part of the record page, as other parts of a page are placed; none by itself | keeps files, checks and rights as now | "I need a photo with this"; dropping a file on a page | say yes for this kind of record; add the first file |
| file places | `documentFields`, as now, plus "taken off" | takes loose files only | the third time a file gets the same name, or an action "needs a photo" | name it, say photos or files |
| layout | `documentTemplateRevisions`, as now | makes no paper | first issued bill, first quote | see the ready paper, say yes, or change it |
| label | as now | none | a code was given (STOCK) | choose the size |
| sent | `openItems[].sending`, which exists; absent becomes "not marked" | stores no sends; an email still stores its own | a second person issues bills; "did we send this?" | say yes; old bills read "Not recorded" |
| email | `documentEmails`, as now | nothing | a PDF is made and downloaded for the third time | choose the paper, send one to yourself |
| reminders | as now, inside email | nothing | first bill 14 days late | read the words, say after how many days |
| link, yes or no, hand-in | `customerLinks`, as now, plus its own "take off" | nothing | "can the customer look at this?" | choose the paper and who gets it |
| signature | as now | an action waits for nothing | "they must sign" | write the words agreed to |
| import | `fileImports`, as now | nothing | five new records of one kind in a row | drop the file |
| outside view and page | as now | nothing is open | "put this on our site" | choose what is shown, look at it |
| connections | `integration_hub`, as now | nothing | an address is typed for the tenth time | choose the service |

How to count "third time" is for the shared mechanism; the numbers are start values.

**The engine needs:**
1. `customerLinks` can be taken off alone, and the lock it brought goes with it. Widen `settleEditLimits`: it works out every limit from what is
   declared now (signature rules, locked stages, and yes-or-no links), so nothing is left behind.
2. A files place and a category can be "retired", as a signature slot can: the name is free again, its files stay readable.
3. A link can become "recipient" later. It changes how the link is stored (`storage.ts:1640`), so it needs its own careful step; until then the
   system chooses it by itself for every new link to a customer or contact, and asks nobody.
4. History of a part taken off stays readable on the record, without buttons.
5. Open links outlive a change that does not touch their paper, its fields, their two actions or the rights they rest on. (Question 3.)
6. The 100 MB becomes a number of the installation. (Question 2.)

**The screens need:**
1. The panel "Files" when its part is placed, or when the record holds a file. The list of files is read by the browser after the page now, so
   the page must learn cheaply whether there is one.
2. One box about sending: "Sent" and "Email" become one, with one set of words made of what the company has.
3. The role form asks `offeredRoleChoices` for the four boxes too: files when a type has files, papers when a type has a paper, sending
   when a type has an email. A box already ticked stays shown, as it does now.
4. The paper form starts from the company: language, currency, clock, page size, number and heading filled in, under "More".
5. "Customer link recipient" and "Customer photo categories" leave the first forms and are asked when a customer link is made.
6. "Show outside" offers what a person of the business would show: the company's own types, items and prices first, records of the books and of stock counting never by themselves.

**What one shared mechanism for all engines must be able to do for these parts:**
- Say, for a part, whether a company has it **for one record type**, not only for the whole company ("Files" on jobs, not on customers).
- Tell apart three states: not added; added; taken off with history. The third shows what was, and offers nothing.
- Let data call a part back to sight: a record that holds a file shows it, whether the part is there or not.
- Say what a part needs first, and add it in the same yes. "A customer signs" needs a paper, a marked link, a signature slot and the
  sending. Today these are up to four changes in the right order.
- Offer a part once, at its moment, remember a "no", and never add it by itself.
- Give one answer to forms, role boxes, the assistant and the papers, so none of them asks its own question.
- Undo everything a part brought, also what it changed on something else.

**The hardest case.** "A customer says yes or no", added in year two to a type with 400 old records and a customer link that was never marked.
It needs a paper, stages, a marked link; it locks later stages of old records; it needs the sign-in for people outside; and in year
three it is taken off. The mechanism must say all that in one sentence before the yes, and leave nothing behind after the no.

**The order: three changes that take most away for the least work**

| | Change | Takes away | What could go wrong |
|---|---|---|---|
| 1 | "Files" only where placed or where a file is | leak 1, on every page of every record | A record with files that shows none. So the test of a hidden file comes first. Files a customer or a workflow put there count too |
| 2 | "Sent" off by itself; one box with "Email" | leak 2, faults F1 and F2 | Designs of today must be written as "marked" once, or a company loses its list "Issued, not sent" and forgets to send. No money moves |
| 3 | Role boxes, the recipient question and the photo categories follow what is there | leaks 5, 6, 7 | Rights: hiding a box must never drop a tick that is stored. The form already keeps ticked boxes; test that |

F3 comes before all three: it is small, and it takes away a right to edit without a word. When the lock is lifted, no approved record may
become editable while a link that decides it still stands; this is tested with two links on one type.

**One test for each part, on a made-up type "Harp lesson"**

| Part | Not added, not there |
|---|---|
| files | The page of a lesson has no "Files"; after a file came in by a workflow it has. |
| file places | Neither page nor form of a lesson names a place for files. |
| layout | A lesson has no "Generate PDF", and no role can tick "makes papers". |
| label | A lesson with a code offers no label. |
| sent | An issued lesson bill, its lists and the assistant never say "sent". |
| email | A lesson bill has no "Send by email" and no box "Email", and no role can tick "sends papers". |
| reminders | A late lesson bill is in no list of reminders, and email settings name none. |
| link | No form for links asks who receives them, and "Customer access" can be placed on no page. |
| yes or no | After it is taken off, a lesson can be changed in every stage as before it was added. |
| hand-in | No form for files names customers. |
| signature | No page, rule or role of a lesson names a signature. |
| import | The list of lessons has no "Import", and its address answers "not found". |
| outside view | The address of a view of lessons answers "not found" for staff and strangers. |
| outside page | The same for a page. |
| connections | Settings name no service and no spend limit. |

## 11. Tests run here

PostgreSQL 16, Node 22.22.2, unchanged files of main:
13 files, 172 passed, 0 failed (from the last lines of each run, `# pass`, `# fail`): `role-papers` 9, `document-sends` 17, `document-email-kinds` 8, `customer-link-views` 1, `file-import` 10, `outside-preview` 31, `customer-link-days` 10, `signature-slot-rollback` 1, `file-off` 14, `document-templates` 9, `outside-door` 33, `document-form-staging` 28, `customer-link-uploads` 1.

## 12. What is on its way (branches since 28 December, records read)

- **Real email**: `MAIL-1` (goes out), `MAIL-2` (comes in, may start a workflow), `BILL-IN-1` (a paper that arrives becomes a draft). As parts; closed until the owner opens them.
- **People outside**: `OUTSIDE-1-A8`, `-C1`, `-C3` (the site itself, its limits, search), `-E1` (how long things are kept; brings one new role box). As parts; closed.
- **Files in**: `EXCEL-IN-1`, 5,000 rows in one go, widens "Records from a file". As a part; lifts the 100 rows. `EXCEL-OUT-1` (on main): Excel wherever there is CSV, for everybody who has the CSV.
- **Connections**: `BANK-LINK-1`, `PAY-ONLINE-1` ("without it no paper speaks of paying online"), `DOOR-1` (one door for programs). As parts; closed.
- **Papers**: `PAPERS-GAPS-1` is on main: empty fields, order of lines. It added its choices to the one paper form, for everybody.

## 13. Handed over

ASSIST: the assistant's list (leak 10). BOOKING: the map page behind leak 9. SCREENS: a saved view that is a file for another program.
OWED: what a customer statement states. PEOPLE: the role form itself.

## 14. Questions only the owner can answer

1. **May "Sent" be off until a company adds it?** You had it on for every customer bill. I recommend yes: off for new companies, on for those that have it.
2. **How much room do files get?** Today 100 MB for everybody together. Room costs money. I recommend a number for each customer, starting
   at 10 GB, and a warning at 80 percent.
3. **May a customer's open link outlive a change in Customize that does not touch it?** Today every change ends all links. It is a question of
   access. I recommend yes, only when the paper, its fields, the two actions and the rights behind it are the same.
4. **May a record that a customer approved become editable when "yes or no" is taken off?** I recommend: new and undecided records yes, those a customer
   already decided stay locked.

## 15. Not checked

The signed-in server and its page for people outside; which buttons the first set-up of a bill places for "Mark as sent"; whether a link can be made
"recipient" later by a change of storage; which late bills of before are listed on the first day of reminders; how long a page with many files takes.
