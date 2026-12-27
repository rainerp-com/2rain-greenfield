Verdict: REVISE
2b45e9b3ea04ba62006987e44ab3a03d19d768f5

Design read of the plan (docs/execution/packets/BUTTON-ACTS-2.md) against the code at that commit. Read only, nothing was run. RULE ZERO holds in direction: one block, entries of the shared catalogue, no page is made, and a company names, moves and takes off each button. The seven points below change the build; go on with door 1a meanwhile. Points 1 and 2 come first, because several doors rest on them.

**1. The rights of a button are "all of these"; five doors need "any of these, and the engine decides". (doors 1, 2b, 4, 5, 7)**
A button is there only when EVERY operation of its offer is allowed (`step-engines.ts:634`, `semantic-operation-gateway.ts:4465-4477`), and a stored button holds 1 to 8 operations (`popup-actions.ts:88`). But:
- Change a link has one operation for each link (`link-change-gateway.ts:265`, right asked per link). Who may change "Place" and not "Customer" loses the button; a type with nine such links cannot have it.
- Fill lines has one operation for each fill (`surface-runtime.ts:15742`).
- Email has two ways from ROLE-SEND-1 on (`.send_email` by the right to issue, `.send_paper` by the tick). Nobody normally holds both, so nobody would have the button.
- The day of a lot asks ANY operation that brings stock in (`0306:127`). The yes to an expired lot and Customer access rest on no operation of the release at all.
Smallest cure, once, for every act: the offer says `needs: 'all' | 'any'` (absent = all, so stored buttons keep their bytes) and may name no operation when the engine's own `may` is the whole right. With `any`, `may` MUST ask the exact operation of the answer again, at the review and at the yes. Fix the limit of 8 in the same step. Control: a person with one of two rights presses the other one's act by a forged answer and is refused.

**2. Door 2 cannot be built on this base: ROLE-SEND-1 is not in it.**
The lane stands on 8ff7509bbb; `0379_role_sends`, the by-role action and "a role types no address" are nowhere in the tree. The brief asks to keep them to the letter. Merge `origin/packet/BATCH-282` before door 2: it holds main 94afb3c25 and BUTTON-ACTS-1 106e1f7c9. Then, from main's `surface-runtime.ts:7225-7250` and ROLE-SEND-1 claims 3 and 5:
- By the tick no address may be ASKED. Asks are fixed for each entry today, so `address` would stand there as a required box. General cure: an engine may close an ask for this person, with a sentence in its place.
- An address that is not shown must not be in `agreed`, in a part, in a hint or in what `did` says. `agreed` goes into the digest on the page (`digestOf`), and claim 3 says "nor as a digest". Put the customer's revision there instead.
- The note that this paper opened for this person (`paper_opening_stands`) is asked at the review and at the yes.
- An address a company filled in on the button must not read "Typed by you": say that it is filled in on this button.

**3. Email: take what TICK-ACT-1 has, do not build it a second time (RULE ZERO 12), and keep the statement.**
- "What the block lacks" is wrong. `origin/packet/TICK-ACT-1` has a file as a value in a review (`StepFile`, `page.file`), a text over several lines (over 240 characters) and a PDF that is the same when read again (`openedRecordKey` over what stands, in `send-reminder.ts`), in the same two files. The plan names only the three asks. Merge those commits, or agree the join first, and make ONE engine half for "email a paper" that `emailPaper` and `sendReminder` both use.
- The PDF matters for the yes: `confirm` calls `read` again, and `read` is not given the form's key. A PDF made anew has another digest, so every yes would end in "changed". Their derived key solves it.
- `emailAction` also sends a customer STATEMENT from the account page (`surface-runtime.ts:6935`, panel at 7309). That is no record page and an entry on a record does not carry it. Deleting `emailAction` whole takes the statement away. Smallest cure: delete the record half, leave the statement half, name it as a debt. The reminder half (`remind`) goes with TICK-ACT-1's deletion, not before it.
- Repeat: one form is safe by its key; two forms of the same paper are stopped by `earlier`, `earlierGone` and `standingSend` under the lock. Keep all three in `agreed`.

**4. An expired lot: three facts are wrong. (door 5)**
- "The engine's own receipt" does not exist. `platform.stock_expired_allow` (0339:80) inserts a yes with no key, and `formReceipts` looks only in `semantic_operation_receipts` (`step-engines.ts:515`). A lost answer or a double press leaves TWO yeses of one day each, so stock may go out past its day twice on one yes. Cure: the form's key in the insert, unique for each person, and `did` that reads it. The same for `stock_lot_date_set`.
- "Nothing more, if the lots are a source of rows": no lane makes lots a source (SOURCES-MORE-1 does approvals, working time and issued papers), and an act beside a row is offered on RECORD pages only (`popup-actions.ts:340`), never on a list over a source.
- Smallest cure without a new block: both acts stand on the RECORD of the item, with an ask "which lot" (choice). The list of lots, the switch, the company's rule and the days from a spreadsheet stay on `?lotExpiry=`.
- The refusal at issue sends people to "Expiry dates of lots" (`stock-lot-expiry.ts:122`): it must name the new way.

**5. "Kept at" is not the same entry as Change a link. (door 1b)**
The change-a-link engine takes only links with `later === true` (`link-change-gateway.ts:265`); the place is exactly the one that is NOT (`place-change.ts:29`), and it has no rehearsal. Either widen that engine to take the place link through its rehearsal and stock keys (`stock-place-change.ts`), with a test, or give it an entry of its own. Carry over both sentences: "No stock moves: its stock has to be there already" and what customers hold that stops working (`linkSetDisclosure`).

**6. Fill lines: no rows to tick. (door 4)**
Today the engine adds ALL rows it read, under one digest, and marks the source as used (`lineFill.sourceAlreadyFilled`, `module-runtime-interpreter.ts:7425`). Ticking some, or typing another amount, is a new power, and the rows left out could then never be added. The brief says that no act does more than today. Smallest cure: show the rows in the `table` part that exists, no ticks and no amounts; nothing new is needed. File ticking as a wish. Also put into `agreed` what follows the lines (`previewFollows`), its sentences on the page, and the notes on amounts left empty.

**7. Customer access: the secret never enters the block. (door 7)**
- The invitation is made and shown by the sign-in's own page after the passkey (`staff-identity-http.ts`, `/finish`). Do NOT build "a secret shown once": an answer of the block is made on the ERP's address and told again on a repeat. Showing it there would change today's separation; that is the stop the brief names.
- What is lacking is one general thing: an act that ends in a way onward to another address, with no yes, no key and no receipt here. The record page already makes exactly these links with everything filled in (`surface-runtime.ts:4170-4185`), so no ID is typed from there today.
- Use `documents.contactAccess` as the whole right and as the list of what is offered. It has seven acts, not four: enroll, recover, issue, replace, revoke, ask to sign, void a signature with a reason. The plan drops recover and void. It carries the version and the earlier invitation too.
- Say `also: ['givesAccess']`. Leave the page `/customer-links` and its server checks as they are.

**Merge duplicate (door 3): right as planned, with three conditions.**
- Rights: archive AND edit, in the company of the pair (`record-merge.ts:752`), plus the right to post stock where there is stock. "Which stays" changes which record is archived: ask for the pair as answered.
- Field by field shows only what this person may read; a hidden field is "not shown to you" on both sides and never says that the two differ. A record of another company is never offered or described.
- `undo` is one fixed text, but a merge that moved stock cannot be taken back and one without stock can. The review must carry every sentence of `mergeEffects` (`apps/web/src/record-merge.ts`), the last one included, and all blockers with their reasons and links. Say `also: ['movesStock', 'posts']` (ruling 52). The credits still owed are compared before the run only, not under the locks: say so in `compared`.

**Mark as sent (door 2a): right as planned.** It must not say "sends": the app sends nothing, and that sentence stays above the yes. Take back only where the person may see to whom it went. A second mark is refused by the database (`0243:141`).

Filed:
- An answer of type record is checked for its shape only (`step-engines.ts:459`): each engine refuses an ID that this person could not have been offered, with one general test over all entries.
- Change a link can decide who may open the record (`opensFor`): that sentence stands in the review.
- Clock in takes one press today and would take three (form, review, yes). Say it under "What changes for a person"; the hour counts from the yes.
- The merge page also lists likely duplicates (`alike`): offer them first in the search.
- A choice filled in by its name ("Customer") goes idle when the link is renamed. It says so; fine.
- The higher limit of buttons in a place: name the number, and check a narrow screen.
- TICK-ACT-1's "ticked rows" are rows of a list. After point 6 nothing here competes with them; the shared files are `step-engines.ts`, `step-button.ts`, `step-catalog.ts` and `document-email`.
