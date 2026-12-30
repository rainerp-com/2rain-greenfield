Verdict: REVISE
f120c335bfe582311f6c0850baa9d778f141b6c1

First read, by git only: `docs/design-notes/OUTSIDE-1-ERASING.md`, ADR-0010, 0019, 0078, plan 7.4 and 7.5, and the migrations named below. Nothing was run. The frame is right: a general block on any record type, no type or trade named (RULE ZERO held), a bare row that stays, one question `erasing_held`, an unknown table stops everything, "Do not erase", one record whole or not at all, a login that reaches no table. Six things need a cure in the text, because none of them can be put right afterwards.

**E1 may start now** (rule, hold, preview, list of what is due; nothing goes), with musts 2 and 4 as part of it. **E2 to E4, the ADR and the owner's question wait for the cured text.**

## Musts
1. **The photo of an identity paper would stay for good for every real customer.** Section 3 holds "words and papers included" whatever a posted entry or an issued bill rests on. Today every file that was on a record when its invoice was issued is held (`document_link_held`, 0370:68). "Make the order" takes files along as a second link to the same version. So the photo goes after 30 days only for people who never became customers. The owner would be told 30 days.
   Cure:
   - Say **per value and per file** what rests on it, not per record: what a posting, bill, tax figure, paper or signature read or shows.
   - A files field may be ticked "not a proof for the books". Such a file is not held by a posting or a bill, but still by a signature or a customer's answer on it, by "Do not erase", and by "at least". The tick is part of what the passkey signs. A form that takes a file along keeps the tick, and the days run on for every link to it.
   - Without the tick everything stays held, and the page of the rule says "stays for good once a bill was issued".
   - Tests: a billed record with a ticked and an unticked file; the same version on two records.

2. **After a backup is put back, records go that somebody had held.** "Every rule ran once" before anybody is let in. A "Do not erase" pressed after that backup is not in it, nor is a rule that was stopped or made milder since. So the restore itself would erase what was protected.
   Cure:
   - Before people are let in, **only the list of what was already erased is applied.** All rules stand still; they start again after a look by the owner and seven days.
   - Holds, stopped rules and the list are in the sealed copy outside. A record goes only after its line stands in that copy: line first, erase next, "done" last.
   - Only lines later than the backup's own moment are applied. Else a phone number that was typed anew after an erasing goes a second time.
   - The parts of ADR-0019 that recover one company (R2, R3) apply the list **in the separate copy, before anything is taken from it.** The design says such values cannot come back, but not what stops it.
   - Controls: a hold after the backup; a value typed anew; R2 brings a value back.

3. **The list of copies is not complete, and nothing would notice.** Found by reading:
   - `file_import_changes.before_values` holds the old values in plain words (0391), beside the import file.
   - `connection_inbox.body` holds what another system sent (0150).
   - `document_emails.to_address`: the design lets only subject and words go (0284).
   - Digests that stand already, such as `input_digest` of a receipt (0009). The design says "never a digest of a value" for its own list only; a test that searches for the word does not find them.
   - Files that were taken off, and older versions, are kept (0370). They must go with the field.
   - Notes and the work log of a record are no fields (0133, 0134). Either they can be chosen, or the page says they stay.

   Cure: the list does not ask only about tables that name a record. **Every table of the manifest of ADR-0019 answers two questions: does it hold a record, and may it carry its words, by which columns.** A table or a text or `jsonb` column without an answer stops the erasing when it runs, not only in a test. A digest over few values goes too, or gets a stated reason why nothing can be guessed from it.

4. **The seven days protect only the first run.** Later a record can fall due in one moment: somebody with an ordinary right to change sets the date field back, moves a stage, or changes many rows. That night it is gone.
   Cure: **no record goes before it has stood in the list for seven days without a break,** whatever made it due. A changed date or stage starts the seven days anew. The owner and everybody who may press "Do not erase" are told of a new rule and when far more than usual comes in. A clock that jumped stops the run: a night more than two days after the last one waits for the owner. The nightly limit gets a floor (20 records), or a rule with nothing due at its yes would stop every night.
   Controls: a date set back and gone the same night; a clock a year ahead.

5. **What an erased value means to the rest of the product is left open** (section 8), but it decides whether harm is done:
   - The record's **revision goes up**. Else a form that was open since yesterday saves the old phone number back.
   - "Erased" is a state of its own, never empty and never "No". A step, rule or approval that reads it stays shut and says why. Else a "needed only when ..." goes away and lets the step through. The compiler refuses to erase a field that a gate looks at unless the rule names only last stages.
   - The erasing starts nothing: no workflow, no email, no "last changed", no webhook that sends the record out again.
   - Undo, taking back an import and "bring back" refuse an erased value.
   - A rule must **name its stages, or say "in every stage" in words.** Held besides what section 3 lists: a booking or hire that runs, goods that are still out, an approval, a workflow or an email that waits.
   - The check "does a price, tax, posting or gate read this field" runs **with every release**, not only when the rule is made. If a new block reads the field, the rule stops.

6. **The passkey falls in place of a second person, and the owner is not told so.** ADR-0078 wants a second, different person for every list of files. The decision replaces that by one passkey of one person, for all records of a type, for all time. The standing rule of the owner is that somebody alone may approve their own, and that the second person stays where there is one.
   Cure: when somebody else in the company can approve, that person confirms the rule too, and each change that erases more or sooner. A sole owner signs alone. ADR text, point (2), says it. Control: a rule signed by one of two owners.

## Rulings on the rest
- **What may never be erased:** right, with musts 1 and 5. A customer that a posted bill names keeps the name; say so in the page of the rule.
- **A table nobody classified holds everything:** yes. Must 3 widens it to columns.
- **The history that only grows:** the tables of 0006 and 0009 refuse a change by a database *rule* that holds for every login, also inside a function. So E2 has to rebuild that protection. It may open only for the eraser's own function, by who runs it and never by a setting of the session; it may only put the mark in place of a value, and never touch time, person, row or number. This is on the owner's list when it lands. Control: the same change by any other function.
- **ADR-0010 and the gateway:** the eraser writes a record without the ordinary gateway. The ADR must say that this is the one exception, and that it leaves its own line in the history ("Erased by the rule of 3 June, signed by ...").
- **Another company:** a rule names the company or companies it is for. A record that all companies share is erased only by a rule of somebody who is owner of all, and only if no company holds it. The other company's reason reads "held by another company" and no more.
- **Who sees that something is gone:** everybody who could read the field reads "Erased by a rule on ..."; an outsider sees nothing there. The preview, the list of 14 days and "What was erased" show each reader only records and reasons they may read anyway.
- **Backups:** no rule can be signed without the number of days: yes. A key for each person: not now, agreed.
- **The login:** yes, three functions and no table. **The assistant** drafts and never signs: agreed, for plan 7.4 stands.

## Shoulds
1. The test that counts also searches the files of the database server's log and the small pictures, and it runs once with a second company beside.
2. "Erase this person now" is a design of its own. It has no days and no list, so leave it out of this decision.
3. The preview says when a rule on "last changed" will hardly ever fire, because something changes these records every night.

## The question to the owner
It is in plain words, but not complete: it hides musts 1 and 6, and it asks the same as question 8 of the site in another way. One question for both, once the text is cured:

*"May what you choose really be erased after a time, by itself, by a rule that you sign once with your passkey? It cannot be brought back, and the history then says 'erased' where the words stood. Bills, stock, tax and signed papers never go. If somebody else in your company can approve, that person confirms the rule too. Every record stands in a list for seven days first, and anybody you allow can stop it there. Backups keep a copy until they run out. A photo of an identity paper goes too when a bill was issued, if you ticked it as no proof for the books."*

Advice: yes, with 180 days for requests nobody answered and 30 for a photo of an identity paper. How long the company must keep something by law it asks its own adviser. This stays the owner's to answer, and no real form is opened to strangers before E1 to E4 are built.
