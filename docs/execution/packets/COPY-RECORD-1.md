# COPY-RECORD-1 — any record copied with its lines into a new one

Status: DESIGN
CI tier: pull request
Branch `packet/COPY-RECORD-1` from `packet/BATCH-286` de8fb8978, with PROVE-1 04b17f80f and LINES-AT-ONCE-1 20a91054b merged. **No migration, no grant, no right, no role.** Critical by content: rights, company separation, once only, prices.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The button block (`STEP_CATALOG`, one more act), the general form and review, and the one writer of a record with lines. A company sets up what a copy takes along, on any record type it has or makes, and names, moves and takes off the button. No code names a type.

## Looked first
| There already | Why it does not do this |
|---|---|
| "Fill lines" (`declareLineFill`) | adds lines to a record that somebody made first: two forms, two transactions, and it refuses a link to the own type |
| Create from a record (`declareDocumentGeneration`) | makes ANOTHER type by a map of fields, one kind of lines, at most 100, prices never asked anew, with a writer of its own |
| Record templates | text and lines a company keeps apart, not a record |
| `record-with-lines.ts` | makes a record with any kinds of lines from given values, whole, once for one key, and says what the setup makes otherwise. **This is the writer. No second one.** |
So: one new act of the button block, one small part of the design, and nothing else that writes.

## What a company sets up (one change kind, `declareRecordCopy`)
On a record type: a **name** ("New version"), **what goes along** (fields and links of the record, and of each kind of its lines; a kind with nothing ticked stays behind), **prices and starting values** ("as they were" or "as they are today"), and three choices that may stay empty:
- **leads back**: a link of the type to its own type, filled with the first record ("Made from");
- **asked for: one link** (the customer of the new quote);
- **asked for: one text** (its name, or a code of its own).
A type may have several copies. The button asks which one, unless there is one, or the company fixes it on a button of its own ("New version", "For another customer"), as "Change a link" does today.

**Never goes along, and is not offered:** numbers the system gives, the stage, what is worked out, tax, totals and balances, whatever must be different on each, files. Postings, signatures, payments and sendings stand in the books of their engines and not on the record; the writer makes a draft and presses none of them. **Days and times start anew** too: the form's own start, or empty. One exception: a required day without a start of its own may be ticked, else no copy could be made.

## What a person reads and presses
Button, form (only what is asked), Review, yes. The review shows the new record and all its lines as they will stand, and:
- **what differs**: line, column, as it was, as it is now. With "as they are today" the new one is taken wherever the setup gives one; where it gives none (a line with a price typed by hand) the old one stays. With "as they were" the old one stays and the setup's own stands beside it;
- **what stays behind** by the setup, and **what is left out because this person may not see it**, each by its name;
- what the new one is linked back to.

## Refusals, in words
| When | Words |
|---|---|
| no right to add the type or a kind of its lines | the writer's: "You may not add … in this company." |
| a required value is missing, a linked record is archived or not theirs to open | line and column, with the reason; nothing is made |
| the record is not here, or not theirs | "That is not here, or you cannot open it." |
| something changed since the review | "Something changed since you looked. Nothing was done.", and the new review |
| more than 500 lines | the writer's sentence, never a cut |
| the lines have lines of their own | said in the review: they stay behind |
In Customize: nothing ticked; a required field neither along, asked for, nor with a start; a type that nobody can add to, or whose create asks something of its own; a name that is there already.

## Once only, and two at once
The key of the form is the writer's key: one form makes one record. Two presses at once wait for one lock, and the second is told of the first's record. A lost answer: "Look again" asks the writer whether this key made one. Two people with two forms make two records on purpose: a quote is copied for many customers. The mark of the look covers every value, link, difference and rule read; at the yes the record is read again, so a source that changed is read again first.

## Undo, and when the design changes
The new record is a draft: archive it like any other. The first one is not touched. A field or link taken off the type falls out of the copy. A new required field without a start makes the press refuse, by its name. Without a create or a page the button is idle. Taking the copy off takes nothing off a record. A type that sets up none compiles to the bytes it had.

## Rights and companies
Read as the person who presses: the record, its lines, every linked name. The new record is made in the company of the first, by the types' own creates. A second company sees neither button nor record. The engine asks the right to add at the button, the review and the yes.

## Stored, and cost
`recordCopies` in the design; nothing per record but the ordinary receipts. On 10,000 records: one read by ID and one of its lines by their link; no list is walked. The writer's own time: 500 lines about 11 s for a look and for a press; "as they are today" looks twice.

## Closed
`declareRecordCopy` stands on "waits for a review of its own"; the button is an `engineAction`, closed in the real sign-in. The assistant drafts the setup; it presses no copy.

## Too, faults seen
(a) "Fill lines" that leaves out a required column is refused in Customize by its name; one that stands already says on the page which column is missing. (b) The job page offers one fill once.

## Left out
Lines of lines; files; copying into another company; many records at once; a copy that changes the stage or archives the first (a workflow or a person does that).
