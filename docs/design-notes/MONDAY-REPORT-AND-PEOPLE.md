# A report by email each Monday, and people under a customer (look only)

FIND-AND-NOTICE-1, point 3. Nothing of this is built. It says what the blocks have, what they lack, and what the owner has to decide first.

## 1. A report that is sent by email each Monday

**A company can already** make the report in Customize over any list or engine (`source-report.ts`), save it as a file, and send one paper of one record by email after a person's yes (`declareDocumentEmail`, `document-email.ts`). A mail service is not connected: what would leave is kept in the outbox (`mail-sender.ts`, `NO_MAIL_SERVICE`).

**There underneath, switched off:** schedules with "every Monday" in the company's own time zone (0143, `schedule-work.ts`), work that runs without a person under an authority that an owner signs and that ends when its holder loses the right (0245, `standing-authority.ts`), and the host that carries them (0255, `daily-items.ts`). Two kinds of daily work are written, bills and repeating journals; they run only in the local demo, and the host refuses to start where people sign in until ADR-0073's condition is closed.

| Missing | Which block to widen |
|---|---|
| "Each Monday" said of a report, by the company, in Customize | the saved report: when, for whom, in which company. No new change kind |
| A kind of scheduled work "work out this report" | one entry for `schedule-work.ts`; it reads as its holder, never more |
| An email that carries a report | `declareDocumentEmail` knows only a paper of a record; widen what it takes as its file |
| Who receives it | today an address on a record; a list of people of the company or of a customer (part 2) |
| What if the figures are only a part ("Not everything is shown") or too many | say so in the email, or do not send; never a part as the whole |

**Two ways, very different in risk.** (a) Each Monday the report is made ready and stands on the person's list of what they are told; the person presses Send. It needs no authority that acts alone. (b) It leaves by itself. ADR-0088 asks a person's yes for every email that goes out, so this needs the owner to change that rule for reports that stay inside the company.

**For the owner:** which of the two; which mail service, and who pays for it; whether a report may ever go to somebody outside by itself. Our advice: (a) first, it uses what is there.

## 2. People as records of their own under a customer

**Today** a customer or supplier (`party`) has a name, a number and one free text for how to reach them. It has parts of its own: roles (customer, supplier, worker) and addresses. There is no phone and no email as fields of their own, and no person who works there.

**A company can already build it by set-up alone**, on every type: a record type "Contact person" with name, phone, email and an address field, and a link to the customer. Its records stand as a part on the customer's page, they are found by the search over everything, and a view of them can be saved. What does NOT follow by itself:

| Missing | Which block to widen |
|---|---|
| Choosing a contact on an order shows only the people of that order's customer | the link box: agree with another link of the same record. `linked-record-facts.ts` (`agreeingLinksOf`) knows the rule for checks; what a box offers (`picker-eligibility.ts`) knows only fixed values of a part of the record that is chosen |
| "The one we send invoices to", one for each customer | a choice that only one record under the same parent may have. `unique-scope.ts` compares a field under one parent; "this one is the main one" is no such field |
| A paper and a customer's link go to that person | the email of a paper takes its address from a field of the record or a direct link; it needs one link more (order, customer, their main contact) |
| Phone and email as kinds of field, pressed to call or write | field kinds beside `address`; today they are plain text and nothing checks them |
| The free text of today's customers moved into such records | the file import with its follow-on step can make them; nobody splits the text by itself |
| Merging two customers | moves records that link to them already; two main contacts would then need a choice |

**For the owner:** should every company start with "Contact person" ready made (as a design of these blocks, which it can change or take off), or does each add it? A person's phone and address are personal data: who may see them, and for how long they are kept, is the owner's to say. Our advice: ready made and off by default, after the first three rows of the table are built, because each of them serves every type.
