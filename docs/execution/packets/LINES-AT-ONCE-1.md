# LINES-AT-ONCE-1 — a record with its lines, made at once from given values

Status: DESIGN
CI tier: pull request
Branch `packet/LINES-AT-ONCE-1` from `packet/BATCH-286` d13877511. **No migration, no grant, no right, no role, no new change kind: nothing for the owner to say yes to.**

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** It is no page and no block but one writer behind them: it makes a record of ANY type, with any lines, by that type's own create. A company makes the type, its lines, its starting values and its forms in Customize, and the writer reads that design; a change of the design is a change of what it does.

## What stands today (looked at first)
- The brief says the editor saves in one go. It does not: `saveMode: 'sequential'` in `document-editor.ts` presses one create after another, and a line that fails leaves the header. What it shares with every other writer is the operation gateway. That is the path widened here.
- `buying-orders.ts` and the file import already make several records in ONE transaction, through the gateway (`commitConfirmedSteps`, `withConfirmedStepRequest`) and try them first in one that is undone (`rehearseConfirmedSteps`). Each knows its own shape. This writer is that way for any shape.
- The file import finds a link by its name or code. That part moves to a file of its own, and both use it.

## What is asked, and what comes back
`recordWithLines.look(view, request)` and `.make(view, request, seen)`. A request: record type, company, key, header values and links, lines by kind (the line type, and its link to the record where there are several), and who asks (screen or assistant). It may name a source: what kind of thing, and its ID there.
1. **Look** writes nothing. It answers one of: ready (what would be made, what differs, what was filled in, and a mark of exactly that), doubts (each with line, column and reason), or the record that is there already.
2. **Make** does the same checks again in its own transaction, makes everything, and compares the result with the mark. Something changed since: nothing is kept, and the new look comes back.
Look and make are one function; the only difference is whether the transaction is kept.

## Rules
- **All or nothing.** One transaction. A line that is refused at the press takes the header and every other line with it.
- **Checked as typed ones.** Each record goes through the type's own create in the gateway: fields, choices, rights, company, period, stage, totals, history. The values the form writes by itself (a first stage, a line number, today) are taken from the same declaration by the same function as the editor.
- **Outside values are data.** Only fields the create takes are written. A field the person may not write, or that does not exist, is a doubt by name. A worked-out field, or a number the system gives, is never written; the given figure is only compared. A text is stored as text.
- **Links**: an ID, or a name or code that finds exactly one record the person may see. None, or two: a doubt at that line and column. Never a guess.
- **Prices, starting values, dates** are asked anew. The given value stays, as a typed one would, and what the company's design would have given stands beside it. To take ours, leave the value out.
- **A draft.** It presses creates only. Issue, post, send, sign and pay keep their own presses. A create that itself needs a review is refused.

## Once only, and two people at once
- The key gives the record its ID. The same key again gives back the first record, also when it was changed or archived since.
- A source gives the ID instead, within its company and type. Presses about one source wait for each other (a lock in the transaction). The second reads what is there now and is told which record it is; one it may not open is told as such, without its name. Whoever waits too long is told that somebody is making it now.
- Archived: the source may be brought again and makes a new record, as the file import does.

## Refusals, in words
"Line 17, Quantity: …", with the company's own names for kind and column. "No Item called “…” was found that you may open." "More than one …". "You may not add …" (before anything else is told). "At most 500 lines." "This was made already: …". "Somebody is making this now. Look again in a moment." "Something changed since you read it."

## The rest
- **Undo**: before the press there is nothing to undo; after it, each record is archived as any other.
- **The design changes** between look and press: the release is part of the mark, so the person reads it again.
- **Rights and companies**: the person's own, asked for header and each kind of line before anything is told. All links, prices and sources are read in the one company of the request.
- **Stored**: the records and their history, nothing else. No table of sources: the ID is worked out from the source.
- **10,000 records**: only names given are looked up, each once. Time for 500 lines is measured in the test and stands below when built.

## First user: the assistant
A create in `erp_plan` may carry `lines`. It is one step: read on one card with its doubts and differences, one yes, one transaction. The old way stays for plans whose steps are different acts. A new input, not a new tool; its words are paid for by shorter ones.

## Left out
Reading files, outside systems and baskets (they call this later); changing or adding lines to a record that is there; lines of lines; a type whose create copies a template (named in words); a screen of its own.

## Done when
`test/postgres/record-with-lines.test.ts`: 30 lines of two kinds on a made-up type, made once under two presses at once; line 17 wrong: nothing made, line 17 named; a second company finds nothing of it.
