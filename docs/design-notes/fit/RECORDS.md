# FIT-1, RECORDS: kinds of records, their fields, links, lines, numbers and calculations

**What a small business meets today and should not**
- A person who cleans houses writes down a customer. The form asks for 10 things. She needs two or three. Credit limit, credit hold, tax code and salesperson stand there for everybody, and three boxes ask for a hidden code that nobody can know.
- A shop writes down a bar of soap. The form asks for 16 things, among them a cost in three currencies and how stock is followed. The shop needs four or five.
- The customer number, the item code and the place code must be made up and typed by hand, each time.
- Nothing of this can be put away. No field, link, list of lines or kind of record can be taken off again once it is there, ours or the company's own.
- Making a new kind of record shows one form with 197 boxes. It asks at once whether the records belong to "one company" or are "shared across companies", also to somebody with one company. The choice that is filled in closes nine later parts, such as clocked hours, stock on the lines and a work log. It can never be changed.

**What the good side is.** A kind of record that a company makes itself starts nearly empty: a name, a list, a page. Numbers, links, lines, copies and calculations come only when they are added. The trouble is in what we ship, not in the engine.

**What the biggest business lacks.** It cannot give our "customer" a link, lines or a number by itself. Only 3 of our 22 kinds of record take a field of its own. And a part it no longer needs stays for ever.

**What we propose**
1. Customer, item and place shrink to their core. Everything else becomes a part that a company adds, and can put away with its data kept.
2. With one company, nobody is asked about companies. The records simply belong to it.
3. Customer number, item code and place code fill themselves.

**One example.** Rosa cleans houses. She types "Mrs Reed" and a phone number, and saves. She never sees a credit limit. In spring she says: "Mrs Reed may owe me 300 at most." The system says once: "Shall I add a credit limit to your customers?" She says yes, and the box is there, on Mrs Reed as well. A year later she puts it away. The 300 is kept, and comes back if she adds it again. Until then nothing is stopped by it, and the system says so on the day she puts it away.

Below this line is the detail for builders.

---

## 1. How this was found
Main `412a72fd2`. `RAN` = seen in the running application or by running the change engine; `READ` = file and line; else `NOT CHECKED`.
- Two copies of the real application on PostgreSQL 16 (`startComposedApplication`), one with a bare type "Kites", one with "Kites" and "Flights" (a kite club, none of A to H). Pages were read as HTML, as the manager of the local copy. **Not the real sign-in, and no script running.**
- A third one through `openCustomizeService`: "Kites" was published, a record made, and eight changes tried one after the other: seven went live, one was refused.
- 63 things shown, 43 leaks: counted by the script that wrote `RECORDS.json`, which looked every line number up in the text. A leak is a row of a part that is `always there`; three rows that only lack something at the top are not counted.

## 2. The core
**A kind of record is: a name, a first text field, a list, a page, a form, five rights, four actions** (create, edit, archive, restore). RAN: `addRecordType` with one field adds 1 type, 1 field, 3 pages, 4 actions, 5 rights, 4 reads and a menu place under "Custom".

| Asked today | Truly needed? |
|---|---|
| Name of the type, name of the first field | Yes. The first field is always text (`record-members`, RAN: a date is refused) |
| One company or shared | Not with one company. See 4.4 |
| Which rights, which list columns, where in the menu | Not asked. Good: made by itself |
| Customer number, item code, place code | No. The number engine can give them (4.6) |
| Unit of an item | Not to be seen: "each" until a second unit is needed. The engine needs a value (`inventory-posting-service.ts:4595`), so it is filled in, not left out |

**What the platform adds to a new type by itself** (RAN, page of "Red kite"): Edit, New, Archive, "Technical details" in the "…" menu, "Files, Attachments", "Show archived" on the list, search, sort. Not there until added: change history, print, copy, number, import, "+ New" beside a link. Of these only two are leaks: "Show archived" while nothing was ever archived, and the files section.

## 3. The parts
Parts are as small as a company would ask for them. Those marked * are ours to split further with the lane that owns the engine (section 12).

| Part | Kinds of change | Needs first | A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|---|---|---|
| **Core: a kind of record** | addRecordType, addField | | needs | needs | needs | needs | needs | needs | needs | needs |
| Records of one of several companies | addRecordType | a second company | never | never | never | never | never | never | needs | later |
| Item extras * | none | | never | needs (reorder only) | needs (reorder only) | later | needs | needs | needs | later |
| Contact extras * | none | | never | never | later | later | needs | later | needs | later |
| Place extras * | none | | never | never | never | later | needs | later | needs | later |
| Changing a type we ship | addField, addLink, addLineTable, declareNumbering | | missing | missing | missing | missing | missing | missing | missing | missing |
| List of choices | addChoice | | only some people | later | needs | needs | needs | needs | needs | later |
| Day with time | addDateTimeField | | never | never | later | needs | later | later | needs | later |
| Address that is checked | addAddressField | | later | never | later | needs | needs | later | needs | later |
| Money, quantities, units | addField | | needs | needs | needs | needs | needs | needs | needs | later |
| Value that stands only once | addField | | never | later | later | needs | needs | needs | needs | later |
| Numbers by itself | declareNumbering | | later | later | needs | needs | needs | needs | needs | later |
| What a field starts as | declareStartingValue | links | never | later | later | needs | needs | needs | needs | later |
| Links | addLink | | needs | needs | needs | needs | needs | needs | needs | later |
| "+ New" beside a link | declareNewBeside | links | later | later | later | later | later | later | needs | later |
| Lines | addLineTable | | needs | needs | needs | needs | needs | needs | needs | later |
| Lines filled from a linked record | declareLineFill | lines, links | never | never | later | later | later | needs | needs | later |
| Copy with its lines | declareRecordCopy | | later | never | later | needs | needs | needs | needs | later |
| A list inside a list | declareStructure | lines, links | never | never | never | never | never | needs | needs | later |
| Values worked out | addCalculatedDisplayField, addDerivedValue | | later | later | needs | needs | needs | needs | needs | later |
| Small programs | saveLogicBlock, removeCompanyRule | | never | never | never | later | later | later | needs | later |
| Who changed what | declareChangeHistory | | never | never | later | later | needs | needs | needs | later |
| Made from a stored example | addRecordTemplateBindingRevision | lines | never | never | later | later | later | needs | needs | later |
| Two of the same made one | none | | never | later | later | later | needs | needs | needs | later |
| Files on a record | none | | later | later | needs | needs | needs | needs | needs | later |

Nothing in this lane shuts another part out, except: a value worked out, started or numbered has one writer; lines take no lines of their own and no checked address (RAN for lines, READ `field.ts` for the address).

## 4. The leaks, worst first

**4.1 The contact form and page: 16 leaks.** RAN: 10 fields; 7 buttons ("Add role", "Set order defaults", "Set default salesperson", "Set default tax code", "Set credit limit", "Put on credit hold", "Add ship-to address"); 2 empty tables. READ `party/definition.ts:270-354`, `party/workspace.ts:216-505`. On the form for a new contact, salesperson, ship-to address and tax code are bare text boxes that hold an internal ID. A meets this at every customer.

**4.2 The item form and page: 9 leaks, and one more for merging.** RAN: 16 fields; the page has "Add alias", "Merge into another item" and three empty tables. All 16 fields stand open: none is under "More" (`currentLayout`, RAN).

*Second way, RAN:* the shipped definitions were built with every option off. **The item then has 4 fields and not 18, the contact 3 and not 10, the place 3 and not 6.** The parts already exist in our own code as options (`catalog/definition.ts:109-135`, `party/definition.ts:100`, `location/definition.ts:80`). They are switched on for every company in `app/builder.ts:87-108`. This is the best news of this lane.

**4.3 Nothing can be put away.** RAN: a form with only its required fields is refused, "Every bound field needs exactly one compatible placement" (`layout.ts:607`). A company can move a field, or show it only for some answers, never leave it out. *Second way, READ:* of 116 kinds of change (counted, RAN) five begin with remove, retire, end or un; none takes off a type, field, choice, link or line table.

| Can be taken off | Cannot |
|---|---|
| Number, starting value, copy, "+ New", change history, template, company rule, look-up, drawing | Type, field, choice, day with time, address, link, lines, fill, list inside a list, shown value, stored value, calculation in a field |

**4.4 One company or shared.** The question is asked of everybody (`customize-screen.ts:4059`) and "Shared across companies" is filled in. RAN: the same design was made twice. Shared, nine groups of parts are not offered: costs of a record, booking, templates, deadlines of a stage, clocked time, work log, a list inside a list, steps on linked records, stock on lines. *Second way, RAN:* the change itself is refused for two of them, "Choose a record type you built that belongs to one company." and "The cost object needs a company-scoped record read.". No kind of change sets it later. **This is a one-way door on the first day, with the wrong side open.** H would find out in its second year, and would have to make a new type and type everything again.

**4.5 The form for a new kind of record: 197 boxes, 52 of them open** (RAN, counted in the HTML; the whole Customize page has 54 forms with 468 boxes). It asks for 6 fields with units, scales and currencies, 6 line fields, 4 links with a "customer link recipient", 8 stages and 12 actions, before the type exists.

**4.6 Numbers typed by hand.** Number, SKU and Code are required and empty. `declareNumbering` refuses all nine shipped types that were tried: "Choose a record type you built." (`own-numbering.ts:119`, RAN).

**4.7 Words that are taken.** RAN: a company cannot call its own type "Stock", "Contacts", "Catalog", "Books" or "Locations": 'A record type called "Stock" already exists.' There is none. The check looks at menu groups (`record-type.ts:42`). It does accept a second "Item" and a second "Party", where a warning would help.

**4.8 Small ones.** Our own inner tables are offered as targets of a link ("Inventory movement", "Posted stock balance"). "A new choice" and "New address field" stand in Customize while there is nothing to add them to.

## 5. What each part shows
All 63 rows with page, words, line and how each is kept away are in `RECORDS.json`. By place:

| Place | Finding |
|---|---|
| Menu | Own types under one group "Custom"; it is not there without one. Good |
| Lists, columns | "Show archived" always; other columns only as added |
| Forms, "More details" | 4.1 to 4.3. A field added to a shipped type goes under "More" by itself; our own extras do not |
| Record pages, row menus | 4.1, 4.2; files always |
| Choices | Choices of our fields are closed, also harmless ones such as payment terms: "belong to the platform" (RAN) |
| Confirm steps | Only archive asks for a yes (`record-expansion.ts`). Right |
| Messages | 4.7; and raw words of the compiler, section 7 |
| Customize | 4.5, 4.8 |
| Roles and rights | Five rights for each type, only once it is there |
| Papers, reports, import, export, search, scan | Nothing of this lane without the part. An import page offers a numbered field no longer once numbering is on (`declare-numbering.ts`, READ) |
| Assistant | Told of the kinds of change, with their rules, whatever the company has. Handed to ASSIST; NOT CHECKED at work |
| People outside | Nothing of this lane |

## 6. What stays guarded when it is not seen
1. **Data of a part that was put away.** A credit limit that is not shown but still stops an order is wrong. The rule must be: *put away means it does not work either*, and the day it is put away the person reads what stops working and how many records hold a value. Three things may never be put away while they hold something, and the refusal says why: stock followed by lot or number while there is stock, an amount still owed, a booking still open.
2. **A value worked out or a rule that reads a field.** The field cannot go before what reads it. The person sees the list and may take both off in one change.
3. **The last guard is in the engine.** Unique values, one writer for a number, no list inside itself, links only inside one company: checked by the database or the save, not by the screen. None of this changes.
4. **Rights.** A field that a role may not see stays hidden when the part comes back. Kept grants must be asked again, not silently given back.
5. **Import and connections** that still send a field that was put away: refuse with its name, never drop it silently.

## 7. Adding it later
RAN, on "Kites" with one record in it. Each publish took 24 to 30 seconds on this machine.

| Added later | What happened to the older record |
|---|---|
| Field that may be empty | Live; empty on it |
| **Field that must be filled** | **Refused.** The change engine takes it, then the compiler refuses. The answer the caller gets is raw: `COMPILER_BACKFILL_INADMISSIBLE ... declare a default or coalesce-at-read rule that keeps every residual unbackfilled row correct` |
| Number by itself | Live; the older one has none, the next one is K-0001 |
| ... "in order" for older ones | Live; still none, until somebody presses "Give numbers" (`give-numbers.ts:37-44`, 1,000 a press, each saved under the ordinary checks). A good pattern |
| Number off again | Live; numbers given stay |
| Lines | Live; none on it |
| Change history | Live; it reaches back to the first day, since every change was always kept |
| Link to a contact | Live; empty on it, and always optional |

**One-way today:** the answer in 4.4; every row on the right of 4.3; the kind of a field; whether a field must be filled; whether a value stands only once ("can be declared when adding a new field"). Only the last change as a whole can be rolled back.

**A part no longer used (H sells its rental side).** The types, their fields and their menu places stay for ever. H can arrange a list or take rights away, and that is all.

## 8. The top end
Only limits that stand in the code.

| Limit | Number | Where |
|---|---|---|
| Kinds of lines on one record | 12 (13th refused, RAN) | `apply/shared.ts:159` |
| Fields in a new kind of lines | 15 | `patch.ts:651` |
| Links on one line | 4 | `line-rows.ts:11` |
| Linked records shown on a page by itself | 4 | `apply/shared.ts:157` |
| Columns of a list, fields of a page, actions | 16, 48, 24 | `apply/shared.ts:154-156` |
| Lines under lines | not possible (RAN) | `apply/line-table.ts` |
| List inside a list | 8 deep, 5,000 rows | `structure.ts:26-27` |
| Values that build on values | 4 deep | `line-totals.ts:232` |
| A small program | 24 values in and out, 200 rows, 16 columns | `logic-block.ts:40-47` |
| Types with a history, a copy or "+ New" | 128 of each | `change-history.ts:15`, `record-copy-schema.ts:5`, `new-beside.ts:16` |
| Changes in one set | 100 | `patch.ts:1380` |
| Currencies stored with an amount | 3: CAD, USD, EUR | `logical-field.ts:42` |

**What G misses first:** a link or lines on a contact (RAN: both refused); a field on 19 of the 22 shipped types (6 tried, the rule read: `layout.ts:40-46`; two of its five names, the orders, are not shipped any more); a fourth currency; and the real sign-in. There, 9 of the 19 kinds of this lane are closed: 7 wait for a review of their own (number, starting value, "+ New", copy, history, fill, list inside a list) and 2 are never opened (the small programs) (`staff-review-kinds.ts`, READ).

## 9. People
In a company of 40, one or two make types and fields. Everybody else meets only the result.
- Needed by few: what a field starts as, templates, merging, history (a bookkeeper, the owner), small programs.
- Can the others be spared? A role can be kept from fields (`declareRoleReads`) and from actions. But it is a list of what to hide, made by hand for each role, and it is closed in the real sign-in. Without that list, a driver who may read a contact gets the whole contact page (NOT CHECKED in the application).
- "Sees the names" (`shared-names.ts:41`) works for six shipped types and by its own words never for a type a company made. A private door; handed to PEOPLE.

## 10. What we propose

### 10.1 What the engine needs
1. **A shipped type is a core and named parts, written as the same saved design a company writes.** Widen what exists: the options of 4.2. Each option becomes a part in the design of a company and not a constant in `builder.ts`. No second item, no simple item.
2. **An engine reads a field of a part through one question, "has this company the part, and what is the value".** Without it: the plain answer (not followed by lot, no limit, one unit). READ: engines name such fields by ID today, for example `item_inventory_policy` in 7 files of the provider.
3. **"Put away" as one act for a type, field, choice, link, lines and calculation.** Not a delete. The definition already knows `lifecycle: 'retired'` and other lanes use it (`list-view.ts:522`, `approval.ts:153`). The column and its data stay; adding it again brings the same field back.
4. **Give what is missing by a press.** Widen "Give numbers" to "fill in what the older records lack". Then a field that must be filled can come later: it is asked on new records at once, and is a must once no older record lacks it.
5. **Numbers on shipped types.** Drop the wall in `own-numbering.ts:119` for types a person makes. Not for those an engine writes.
6. **From one company to shared, or back.** To shared only by a clear yes, since others then see the records. Back only while the records of one company alone are in it.

### 10.2 What the screens need
1. A form takes a field that is put away off, and does not refuse the arrangement (`layout.ts:607`).
2. A new type asks for one thing: its name. Then its own page offers "add a field, a link, lines, a number", one at a time. The same change kinds; no new block.
3. "Show archived" shows once something is archived. Files are a part.
4. The check of names looks at types, not at menu groups, and says which one is there.
5. Refusals in plain words: "14 kites have no colour yet. Ask for it on new ones only, or fill these in first."

### 10.3 What the shared mechanism must be able to do for this lane
- Hold a part of a **type we ship**: fields, choices, links, tables, buttons, reads and list columns under one name, added and put away together.
- Say what a part needs first, and add that too, in one yes.
- Keep a part's data and identity while it is away, and bring the same back.
- Answer an engine, a page, a role, an import and the assistant alike: is it here?
- Know the moment of need from what a person types or says, offer once, and remember a no.
- Work per company: five companies share one application (G), and one company's part must not show in another. READ: a type and its fields are one definition for all companies of a customer. NOT CHECKED: whether anything can differ for each company below that.

**The hardest case.** H, in its third year: five types of its rental side hold 40,000 closed records. A total on the contact adds them up, a report shows them, two roles read them, a document prints one of their fields. It puts "Rental" away. Nothing may ask for it again, last year's figures must stay as they were, a paper sent then must print the same, and an auditor must still find a record. Two years on it adds the part again, for one of its companies only.

### 10.4 Each part: where, what, without, first five minutes
"Declared" is the saved change in the company's own design, except where said.

| Part | What appears | Without it, the engine | First five minutes of who adds it |
|---|---|---|---|
| Several companies | The question, on a new type only | Every record belongs to the one company | On the day of the second company: "Which lists do both use?" Each is ticked; the rest stays |
| Item, contact, place extras | The part's fields, buttons, tables | Plain answer, 10.1.2 | Types the limit or the reorder point on one record, and is asked once |
| List of choices | A box with choices | Text | Types the words, one a line |
| Day with time | A box for day and time | A day | Says it once; the place's own time zone is taken |
| Checked address | A box that finds addresses | Text | Types one address and picks it |
| Money, quantities | An amount with its currency or unit | Whole numbers and text | Says "a price"; the company's one currency is filled in and not asked |
| Only once | A refusal when it stands twice | Allows two | Is shown the ones that stand twice now, if any |
| Numbers | A number on each new record | None asked | Sees "K-0001" and says yes, or changes the letters |
| Starts as | A filled-in value and where it came from | Empty | Picks the field it comes from |
| Links | A box to pick, "Open ..." | None | Picks the other type; "+ New" is offered in the same yes |
| "+ New" | A button beside the link | Goes to the other list | One tick |
| Lines | A table on form and page | One plain form | Names the table and its first field |
| Fill from linked | One button | Typed by hand | Picks from where, ticks what goes along |
| Copy | One button | Typed again | Ticks what goes along |
| List inside a list | A box on the line; refuses a circle | Flat lists | Picks "a line can be a list of its own" |
| Worked out | A value nobody types | Typed or none | Says it in words, sees three examples worked out |
| Small programs | What it proposes | Nothing runs | Says the wish; reads the example; says yes |
| Who changed what | A section on the page | Kept all the same, not shown | Sees the changes from the first day |
| Stored example | A choice on the form | Empty lines | Saves one good record as the example |
| Two made one | One button | Both stay | Is offered it when two look alike |
| Files | A section on the page | None; an upload is refused | Drops one file |

**Later and taken off:** as in section 7, with 10.1.3 and 10.1.4 in place: added again, each comes back with its data; put away, it stops working and says so.

### 10.5 One test for each part, on a made-up company (a kite club)
Each reads the pages, the assistant's word list, the import columns and the roles for the part's words, once without it and once with it.

| Part | "Not added, not there" |
|---|---|
| Core | A new application without a type of its own shows no "Custom" and no word of one |
| Several companies | With one company no page, form or question holds "shared" or "company owned" |
| Item extras | A club without reorder, cost and lots finds none of those fields on form, page, list, import, or in a refusal |
| Contact extras | A contact shows number, name and contact; an order goes through with no limit asked |
| Place extras | A place has no parent, no status and no "Change status" |
| Changing a shipped type | A link from contact to "Kites" is made, published and put away as from an own type |
| Choices | "A new choice" is offered nowhere while no field has choices |
| Day with time | No form asks for an hour |
| Address | No form or page speaks of an address or map |
| Money, quantities | A type with a name only shows no unit, currency or decimals in Customize |
| Only once | Two kites called "Red" can both be saved |
| Numbers | No form or list has a number, and no list has "Give numbers" |
| Starts as | A new flight begins empty and has no "comes from" |
| Links | "Flights" shows no box, column or button for a kite |
| "+ New" | No form with a link has "+ New" |
| Lines | The form of "Kites" is one plain form without "Add line" |
| Fill | "Flights" with lines has no button that brings lines in |
| Copy | No page has a copy button, and the assistant offers none |
| List inside a list | A line has no box for another list |
| Worked out | No page shows a value nobody typed |
| Small programs | A press runs no program, and leaves no trace of one |
| Who changed what | The page has no list of changes; once added, it shows the change made before |
| Stored example | The form offers no example |
| Two made one | No item or contact page speaks of merging |
| Files | The page has no "Files", and an upload sent by hand is refused |

### 10.6 The order
| | Takes away | Work | Risk |
|---|---|---|---|
| **1. One company: no question, and the records belong to it** | A one-way mistake for all of A to F, 2 leaks | Small: `recordTypeForm`, the assistant's draft, the default | Low. Types that exist stay as they are. Rights: never make a shared type of an old one by itself |
| **2. Contact, item and place shrink to the core; the rest are parts** | 28 of the 43 leaks | Large, one engine at a time, beside STOCK, TRADE and COST | **Money and stock:** an engine that reads "no field" as nought instead of "no limit" stops every order; a lot that is not asked for breaks a count. So each part goes with a test that the engine answers alike with the part away and with the field empty. Part 2a, by itself and with little risk: take the extras off the form for a new record, since they can be set later on its page |
| **3. Numbers for contacts, items and places** | 3 typed boxes on the three commonest forms | Small to middle: open one wall, a first letter for each | Low. Two people at once: the engine already locks the series. Imports bring their own numbers and must still be able to |

Next: put away (10.1.3), without which H stays stuck; then the form for a new type (10.2.2), which has no risk for data; then filling in older records (10.1.4).

## 11. On their way (branches pushed since 28 December, READ)
1. CHOICE-MEMORY-1 and FIRST-GUESS-1 (open): a field starts from what was chosen before, or from a guess. **A part**: "without it the field is as before". They widen "what a field starts as".
2. LOOK-ONLY-1 (open): a ready role that sees the books and changes nothing. **A part**, off for all until ticked.
3. BOOKS-IN-1, BILL-IN-1 (open): records with lines from a file or an email, for any type named. **Parts**.
4. NEW-BESIDE-1, COPY-RECORD-1, FORMULAS-1, BUILT-IN-OUT-1 are in main already. The first two are parts. BUILT-IN-OUT-1 took the orders and bills out of what we ship, 40 types to 22: the same road as proposal 2, further on.
5. None of the open ones that were read takes a field off, or makes the shipped contact, item or place smaller. 21 open records carry the line "a company adds this by"; it belongs in every record.

## 12. Handed over
STOCK: tracking, policy, status of a place. TRADE: reorder, price lists, roles, ship-to, credit. COST: standard cost. COMPANIES: three fixed currencies; the company form. BOOKS: 19 buttons about the books on the company page. PAPER: files. PEOPLE: 54 forms on Customize at once; `shared-names.ts`; the closed kinds. SCREENS: menu, list tools, the closed form. FLOW: stages and actions on the form for a new type.

Belonged to nobody, taken here: names that are taken (4.7), and the merge button.

## 13. Not checked
The real sign-in; the pages with their script running; the assistant with a model; speed with many records; how a stored calculated value reaches older records; the 13 shipped types whose refusal of a field was read and not tried; a roll back of a choice, which a test of the project covers and which was not run here.

Checked at the end: the `.json` parses, all 19 kinds of the lane stand in a part (no engine belongs to it), its table and the one in section 3 say the same, and `scripts/check-records.sh` names neither file.

## 14. Questions for the owner
1. **When a part is put away, does it also stop working?** A credit limit nobody sees would then stop nobody. Recommendation: yes, and the system says so that day, with how many records hold a value. Stock, debts and bookings that are still open refuse it.
2. **May customers, items and places number themselves from the first day?** Recommendation: yes, starting at C-0001; a company can use its own numbers instead.
3. **With one company, may we stop asking who owns a kind of record, and let it belong to that company?** Sharing it later would need a clear yes, since other companies then see it. Recommendation: yes.
4. **May a company give our customer its own links and lines?** Today that is refused. Recommendation: yes, but never a link from a shared customer to a record of one company, as now.
5. **Which closed parts open first for people who sign in?** Recommendation: numbers, change history and "+ New", each after its review. They move no money and no stock.
