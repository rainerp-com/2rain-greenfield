# COST-LATER-1 — a hidden cost stays hidden after its button is gone, and on a kept paper

Status: DESIGN
CI tier: pull request
Branch `packet/COST-LATER-1` from main `b4d5630f7b`. Critical, small: who sees a cost. **Grants: none.** No migration, SQL function, right, role, reader number or kind of change is new.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** Nothing is built that a company sees as a part: one memory of old designs, which reads the one list `design-writes.ts`, and one question before a paper opens. Neither names a type, page or paper. The proof is on kilns and firings, made up in the test.

## The count for point 2
- **Papers shipped: 0.** `apps/web/release/app.authored.json` has no paper (no `documentTemplateRevisions`), and the starters file has none. Every paper is one a company makes in Customize.
- **Roles shipped: 2, touched: 0.** `Admin` holds all rights, costs and price lists included, and notices nothing. `Mechanic/Driver` has one right and neither the files nor the tick, so it opens no paper today.
- Touched are only roles a company makes itself: with "Opens and downloads files and photos" and the read of the company's own record, without the reads behind costs or without the price lists, on a paper that prints such an amount.

## 1. What a step, button or fill copied before it was taken off
- Beside `formerStarts` a loaded design gets `formerCopies`: each copy (`to`, `from`) that a release that was really live had and today's does not. They are read by `copiesFromFields` from the old release itself, never from the saved change, once per process, as old starting values are.
- The exceptions of COST-FOLLOW-1 are applied by the design that made the copy: nothing charged, nothing on an invoice but the amounts of a fill, only fields a company added. So nothing is hidden that was not hidden while the button stood there.
- A copy of a copy or of a formula is followed by the old design too: a formula of the old release counts where today's design does not work out that field at all.
- `agreed-prices.ts` follows them with today's own. All that asks it (record, list, search, sort, total, download, report, paper) has it at once. A role from which a field is hidden (READ-SCOPE-1) is asked the same way, as for old starting values.
- **Which releases are read:** the first one live with a change that may write (the kinds `design-writes.test.ts` already names; the same test holds the two together), and each that no change made. Pages and lists alone read nothing.
- **Cost:** about 15 ms and 1 MB for each such release, ten at a time, once after a start; then nothing. It does not grow with records.
- **What a person sees:** the amount is named as withheld, in today's words. An amount typed by hand into that field is withheld too, as it was while the button was there. Who may read costs sees no change.
- A second company has its own releases, and is never asked about another's.

## 2. A kept paper that prints an amount withheld from this person
- Asked of everybody who opens by the right to files: every field and figure the paper prints, of the record, its lines, linked records and names, by `fieldsWithheldFrom`, the one question behind every page. Today only what a ROLE hides is asked there (`paperAsked` reads the whole list only then).
- **It opens** if they may read all of it, or if their role has the tick for that paper ("May make and open papers of records it reads whole", one right for each record type). Else it is refused.
- **The sentence:** `“<file name>” prints an amount you may not see, so it does not open for you. The owner of your company can let your role open it: in Customize, “Staff role”, tick “May make and open papers of records it reads whole”.`
- **The record still shows that it exists:** the list of files, the signature section and who signed stay as they are; preview, download and the signed bundle ask. An email of the paper is made and read as the sender, so it is refused with them.
- The file name comes from the function that would have given the bytes, so nobody is told a name they could not open or list before.
- An uploaded file prints nothing we know, and opens as today. So does a paper with nothing withheld.
- A field that a ROLE hides stays refused, with or without the tick, as ROLE-PDF-1 decided.

## Asked of the reader
1. **The tick with the right to files opens the paper; the tick alone stays as its form says** ("only a paper on which this person may read everything"). Whoever holds only the tick is refused such a paper today, and letting them in would give more than the owner ticked. So nobody gains, and who has both loses nothing. The form gets one sentence that says so. Is that the ruling as meant?
2. A link that sends a paper to a customer, made by somebody with the right to issue links (the owner alone has it) but not to costs, stays as it is: the customer opens it, not they. Filed, not built.

## Refusals, once-only, two at once, undo
Nothing is written, so there is nothing to repeat or undo. The right is asked at each opening: a tick or a right taken off counts at the next press.

## Tests owed
Made-up types on PostgreSQL: a button, a step and a fill taken off, an older release live again; ana (all) and ben (without costs, without price lists); the paper by files, by files and tick, by the tick alone, the signed bundle, the sentence, the list; a second company. Controls: `former-copy-stays-hidden`, `kept-paper-asks-what-it-prints`, `kept-paper-tick-opens`.
