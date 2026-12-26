Verdict: REVISE
b907aa390dff5aee913f9071b4a70f8901acbfd8

Design read of LINK-START-1 on base 3042aa2e4. Read by `git show` and `git grep` only; nothing was run. The direction is right: one block extended, a closed list, places in order, reading by the writer's own right. Six points must stand in the record before the code. Each names wrong data, a right, or the owner's wish not met. All are cured in the design; none needs a migration or a new permission.

## Blocking

**B1. The central list is not in the record, and the list it reuses gives the wrong answer in both directions.** "No more than a name" is stated, but no use is named. The collector's registry (`link-set-dependents.ts`) answers another question: may this link be changed later.
- Too open: `roleReads[].ownRelationId` (own records only) is `emit` there. So are `recordFollowers[].above`, `documentEmails[].customerRelationId`, `dueRules[]`, `meterReadings[]`, `orderedCosts[]`, `ledgerDimensions[].goodsLinks[]`, `lineStock.host.costFor` and the hour rates of a bill button. `customerLinks[].contactRelationId` is `confirm`. With `linkSetMayBeEmitted`, a filled Salesperson decides who sees a contract, and a filled contact decides who may sign.
- Too narrow: the registry has no path for the "mine" filter of a saved view (`surfaces[].list.views[].filters[].field`), nor for a report that goes through the link (`surfaces[].report.body.links[].via[]`). A company with the owner's own example that saves "My contracts", or groups a report by salesperson, would find the rule refused.
- Cure: a table of its own in `link-start.ts`, one verdict per path with a reason, and an unknown path closed. Put this in the record:

| Only a name (open) | More than a name (closed) |
|---|---|
| the link itself, forms (arranged too), record page, "Open ..." button, list column, sort, search | own records only (`roleReads.ownRelationId`), what a sign-in is linked to, approvals, workflow steps |
| saved views, "mine" too: they filter what the reader may read anyway | customer links and the contact who signs; who a paper is emailed to |
| picker filters, reports and maps grouped or filtered by it, lists of linked records | parent of lines, stock, custody, units, cost of a line, bookings and what may be booked |
| what a printed paper shows | bills, credits, payments, posting, shop marks, rates of a bill button, tax |
| totals and counts worked out at each read | budget, cost plan, ordered cost, credit limit, followers, due rules, meter readings, progress |
| checks that can only refuse (`formulaRules`, `linksAgree`), asked after the fill | stored formulas and price lists read through it |
| copied by a button onto a link that is itself only a name | copied by a button onto a link that is not |
| the start of another starting value, in the order of B6 | anything not listed |

- With this table the Salesperson of a contract, the Site of a job and the Project lead fill in for an ordinary company. A Yard that stock leaves from, a Shop that marks the books and a Customer that is billed stay closed, as the brief says. Customize names the use that closes it. For a way to open those, see Filed 1.

**B2. A use added after the rule is not mentioned.** Scenario: the Salesperson rule is live; a month later the owner chooses "a salesperson sees only own contracts". If the list is asked only when the rule is made, every contract made from then on opens itself to whoever the customer record names.
- Cure: the binder asks the list on every change of the design, by whatever kind of change, as `roleReadsProblem` does. The later change is **refused**; the rule never goes off by itself. The sentence names the rule and both ways out: take the starting value off, or do not choose this. The reverse order gives the same refusal, and so does going live with a design in which both stand.

**B3. A place the writer may not read, and what counts as usable.** The record says when the next place is taken (archived, another company's), but not what happens when the writer has no right.
- Scenario: Customer has Ana, the shop has Ben. A clerk who may not read the customer's Salesperson saves a contract. If an unreadable place counts as empty, Ben is saved. A colleague's contract gets Ana. That is wrong data, and nobody is told.
- Cure 1: an unreadable place **stops** the search. The field stays empty and says "you may not read where this comes from". The words are the same whether or not something stands there, and both steps of a `through` are asked (type, field, own records).
- Cure 2: say what holds for amounts. Today the server reads the source whatever the writer's right, and withholds the result (LOOKUP-KEEP-1, claim 9). An amount with several places must keep that, or a clerk's job is saved without its agreed price.
- Cure 3: say whether today's compile rule stays (`exposureRefusal`: every role that reads the target must read the source). My ruling: it stays for all kinds and is asked for every place and for the middle record. Otherwise the contract tells what the customer record hides.
- Cure 4: "usable" also means that the target field's own picker filter admits the record (`eligibility`, `within`). The brief asks for this and the record leaves it out. A worker whose role has ended but who is not archived could otherwise be filled in although nobody could pick them.

**B4. Links on a saved record, and "what a person cleared stays".** On this base an ordinary edit carries no links (ADR-0052 section 4), and a link is only ever set with a person's confirmation (LINK-SET-LATER, R2). Customize offers no action that changes one, except for the lines of a cost plan.
- Scenario 1: a contract from last year has no Salesperson on purpose. Somebody corrects a note. `resolveStartingValues` fills every empty field at a save, so today's salesperson is written, without a yes, and nobody can take it out again in the app.
- Scenario 2: on a new contract a person wants no salesperson and leaves the field blank. Blank means "fill it in", so it is filled. The form shows a sentence and not the name, so the person sees it only after the save, when it can no longer be changed. For a choice or a text, `current === null` is filled again at every save.
- Cure 1: a **link** is filled when the record is made, and inside the confirmed change of the link it came from. Never by another edit. The approver reads that saved records stay empty.
- Cure 2: on the form of a new record the picker has two different answers, "from the customer, filled in when you save" and "none". The second is kept.
- Cure 3: for the other new kinds, emptied by a person is marked in the "comes from" field ("Emptied by a person") and not filled again. Amounts keep MARKUP-1's promise that emptying looks the price up again; say that the two differ.
- Cure 4: without the second evidence field, any write of the value by a button, a step or a release without the rule counts as chosen. Amend ADR-0052 in one line for the fill inside a confirmed change.

**B5. The table is not complete against the brief and this base.** True as written: Customize has no field for several choices and none for a time of day; phone, email and web address are text; "one line of text: engine only"; "date with a time: refused"; files filed. Missing:
- **Record types.** The brief says every type a company built *or added its own fields to*. `applyStartingValue` and the offers admit only types the company built. Own fields on customers, items, locations, sales orders and purchase orders, and own links on orders, items and locations, exist on this base (BUILTIN-LINKS-1, EXT-FIELDS-1), yet can start from nothing, and the record does not say so. Open them for own fields through own links. The built-in Customer of a sales order is a text that holds an ID, not a link: either read it as a place, or name it as a limit at the top for the owner.
- **The owner's own sentence with the built-in Customer.** A link from the built-in Customer may point only to a type the company built, never to a person with a sign-in (those are built-in too), and is refused altogether while its list is not declared (`linkableSharedBuiltIn`; adding a first own field declares it). So "a customer who has a salesperson" works with a Customer type of the company's own, and with the built-in one only where Salespeople are a shared type of its own. Prove both, or say at the top which one does not work and what the owner does instead.
- **Lines.** A line can start only from a reference link, never from the record it stands on (`linkedField` refuses `parentScopedChild`). "The site of the contract" and "the discount of the customer of the contract" on a line are the ordinary use of one link further on. Admit the parent as the first step for reading, under the lock a line already takes.
- **Kinds found only on lines**: `code` and `exactDecimal` (`CustomLineFieldSchema`).
- **Text that is no text**: a field filled by a record picker (`pickFrom`) or holding the ID of a built-in record is never a source or a target of "one line of text".
- **The same closed question for the new kinds that are no links.** The brief's "never" covers what carries stock, bookings or books. A lot or serial number is one line of text (`trackingNumber`); so is an exemption reason that decides tax; the start of a booking is a date with a time. A changed customer would move the booking. Ask for these field IDs what B1 asks for links.
- The test must walk `CUSTOM_FIELD_TYPES`, `CustomLineFieldSchema`, links, and the kinds of change that add a field another way (date with a time, address, files, signature), not one list.
- Right as designed: text not where it must be unique, and currency only when the record is made.

**B6. A filled field that is itself the start of another one.** Scenario (rental): the Site of a contract starts from the Customer, and the delivery charge starts from the Site (LOOKUP-KEEP-1's own trade).
- At creation the rules run in the order they were declared. If the charge comes first it finds no Site and stays empty, or takes "where there is none", 95.00 in place of the site's 85.00.
- When the Customer is changed (by the one confirmed action, LINK-SET-LATER S1), `refillAfterLinkSet` hands on only the one link that was changed. The Site follows and the charge of the **old** site stays on the contract: wrong money.
- The currency has the same fault: `currencyAt` reads the currency of the record while it may itself still be waiting to be filled.
- Cure: the compiler orders the rules of a record type by what each reads (currency first where an amount needs it), and a followed link makes the rules that start from it follow in the same transaction. A loop is refused in words that name both fields. That covers Site from Customer beside Customer from Site, a link to its own type through itself, and a loop through `next`.

## Build in
1. `startingValueReads` and `startingValueCopies` return every place, both steps and `next`. `role-reads.ts`, `former-starting-values.ts` and the offers live on them; a place left out is a hidden field that is told.
2. Bounds: a fixed most for places (4 is enough) and two links. Each linked record is read once per write for all rules, and the right asked once per type and company. Today each rule reads by itself, so 100 lines with 5 rules of 3 places of 2 steps would be thousands of reads. A test counts the statements for 100 lines made by one button.
3. Locks: the second step is read as the first is (`FOR KEY SHARE`), line before header, and no new wait. The target is checked again by the insert. If it was archived in between, say so in the words of this packet, not "relation target cannot accept active dependents".
4. Choice: words compared without case and outer spaces. A choice added later to the source list only is refused with a sentence that names the other list. A text longer than its target is not cut: empty, and why.
5. Currency: the form says before the save which field it comes from. An amount typed beside an empty currency must not be saved in a currency nobody saw: say it on the page after the save.
6. "Several places" beside money whose record names its currency: today "where there is none" is refused there; say whether `next` is compared place by place.
7. The writer behind a step, a follower, scheduled work and the assistant: name whose right is asked. The owner was promised the same result from each, which holds only for the same right.
8. A button that copies an empty link leaves the field to be filled in; one that copies "none" keeps none.
9. The archived middle record: say whether its value still counts. For amounts it does today.

## Red tests to add
- Own records chosen after the rule, and the rule after own records: both refused. One test per closed row of B1 and one per open row, "mine" view and grouped report first.
- The clerk without the right: empty, not Ben; the same words with and without a value; the middle record as another person's own record.
- Company B's salesperson on a shared customer: the next place, no name anywhere, evidence and history included.
- An old contract edited in another field: still no salesperson. "None" on a new one stays. A choice emptied by a person stays empty after two more saves.
- Customer changed: Site and delivery charge both follow, 85.00 to the new site's amount; a typed charge stays. Two rules in a loop refused.
- Two at once: the customer's salesperson archived, and changed, while a contract is being saved.
- An import with an empty cell, a line fill, a button that makes the record, the assistant from one sentence: the same result as the page.
- A design without `places` compiles to the same bytes; a server older than the new reader refuses the new form.
- Trades: hire contract (salesperson, site, delivery charge) and repair job (customer, site, project lead), by clicks, without own-records rules and with them.

## Filed
1. For the owner, not for this lane: the closed uses met every day (Customer of a repair job from the machine's owner, Yard from the site, Salesperson where each sees only their own) can be opened safely on the **form** alone. The page reads the value with the person's own right, shows the name in the picker, and what is saved is that person's own choice. The server fills nothing. Ask before building it.
2. When a rule is taken off and own records is then chosen, the approver should read that saved records may carry people the system filled in.
3. An action to change a link on a saved record (LINK-SET-LATER S3) would let a person put a filled link right later.
4. Files and photos: filing them is right, for the reason the record gives.
