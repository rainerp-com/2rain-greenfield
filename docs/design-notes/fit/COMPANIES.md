# COMPANIES: one company or several, currencies, the clock, sales tax

**For the owner.** This is about three things a small business should never have to think of: that there could be a second company, a second currency, or a sales tax it does not charge.

**What a small business meets today that it should not.** We started the application with an empty company and looked.
- The top of every page says "Default legal entity". There is a menu entry "Companies", with a form that asks "Is default".
- Every order asks for a currency, and the box is empty: CAD, USD or EUR must be chosen every time. An item has six money boxes, a price and a cost in each of three currencies.
- There are two places for sales tax, and they do not know each other. In the one that stands in the main menu you can type a tax code and give it to a customer. No invoice ever uses it.
- The company page offers three buttons for bookings between companies, to somebody who has one.

**What goes wrong on the day a second company is added.** We did it.
- The first page of the application shows an error to everybody until they click on one of the two companies.
- The new company cannot take a single piece into stock, and no page can change that.
- Everybody whose right is "all companies" sees the new one at once. Nobody is asked.

**What the biggest business lacks.** Goods and bills between its own companies are refused as soon as one of the two has a sales tax number, so for nearly every real group. All its companies share one clock, set to Alberta. Figures of all companies together are worked out but shown nowhere. There are three currencies and no more.

**What we propose.** The application knows the company, its day and its currency, writes them on everything, and does not speak of them. "Several companies", "Other currencies" and "Sales tax" are three things you add on the day you need them.

**One example.** Nora cleans houses. She types her name and her town. Her first invoice asks for a customer, a text and an amount: no currency, no tax, no company. In May she gets a tax number and says so. The application asks where, which rate and from which day, and her next invoice has a tax line. Her old invoices stay as they were. In the third year she opens a shop as a second company. The application asks its name and town, whether it keeps goods, and who may see it. Only from then on does a company's name stand on her lists.

---
All statements are about main `412a72fd2`. `RAN` = seen in the shipped application, started with an empty company through `test/helpers/starter-world.ts` (local demo server, Node 22.22.2, PostgreSQL 16). `READ` = opened at that line. Every place a part shows itself stands in `COMPANIES.json`.

## 1. The core, and what is asked today
The core is: **one company with a name, a day and one currency.** No engine needs more for a right figure.

| What is asked or fixed today | Needed? | Can it be filled in unseen? | Where |
|---|---|---|---|
| Company name "Default legal entity", code DEFAULT | the name, yes: it is printed | no, ask it once | `module-storage-materializer.ts:3889` READ, RAN |
| Time zone America/Edmonton, day from 00:00, for every new company; no page changes it | yes, dates of money and stock rest on it | from the town | `composition-root.ts:170` READ; stored row RAN |
| First month of the book year: 1 | only with books | yes | `0073_business_calendar.sql:47` READ |
| Currency on every paper that carries money: required, starts empty | the value yes, the question no | from the company | `linked-document-draft.ts:1497` READ; purchase order RAN |
| "Is default" and "Status" of a company: both required, both start empty | no | yes: the first one, active | `inventory/definition.ts:341-353` READ, RAN |
| Tax | no. Nothing asks for it until a type of paper works with tax | - | `document-tax.ts:119` READ |

- **There is no currency of a company at all.** The code says so itself (`operations-agent/src/business-context.ts:7-11`, READ). So every paper has to ask.
- The ready-made set, with all its steps, makes 10 types with a required "Currency" and gives none of them a starting value (RAN on the applied design: `CUR 10 0`).
- "Is default" decides nothing a person can see. It allows one yes for each owner (`compiler/src/storage.ts:2004`), and a second yes is refused with "Another record already has this value" (RAN). The choice of the company to start in does not read it (`apps/web/src/workspace-entry.ts:110-130`, READ).

## 2. The parts

| Part | Needs first | Today | Checked on another business |
|---|---|---|---|
| Several own companies | core | half there, see 5 | a bakery that opens a café under another name: needs it, but nothing between the two |
| Another clock or book year | several | cannot be reached | a dance school with a studio two hours east: needs it on its first day, for its clocked hours |
| Amounts booked in two companies | several, books | always there | a dentist and the company that owns the building: only this one, for the rent |
| Goods to another own company | several, stock | company adds the button | a nursery and its flower shop: this one, no invoices |
| An invoice becomes the bill there | several, invoices, bills | company adds it | a printer and its design office: this one, no goods |
| Several companies as one figure | several, books | engine only | a family with three cafés: once a year |
| Other currencies | core | always there | a translator with one client in Boston: yes; a plumber: never |
| Sales tax on what you sell | core | on papers added; around them always there | a music teacher: often never |
| Tax on what you buy | sales tax | company adds it | a food truck: yes, to claim it back |
| Tax code by rule | sales tax | always on the page | an online shop that ships to several provinces |
| Customers not charged a tax | sales tax | always on the page | a print shop that sells to a school |
| Tax on a journal typed by hand | sales tax, books | company adds it, offered to all | a bookkeeper's own office |
| What is owed for a period | sales tax, books | right | whoever files |

Nothing in this lane excludes another part. Two rows sit close to neighbours: books belong to BOOKS, papers to OWED.

**Not smaller than this.** Places, rates, tax numbers and tax accounts are one part: none of them is of use alone (`apps/web/src/tax-settings.ts:351` lists them as "still missing" together).

## 3. The table

| Part | A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|---|
| One company, one day, one currency | needs | needs | needs | needs | needs | needs | needs | needs |
| Several own companies | never | never | never | never | later | never | needs | later |
| Another clock or book year | never | never | never | never | never | never | missing | later |
| Amounts booked in two companies | never | never | never | never | never | never | needs | later |
| Goods to another own company | never | never | never | never | never | never | missing | later |
| Invoice becomes the bill there | never | never | never | never | never | never | missing | later |
| Several companies as one figure | never | never | never | never | never | never | missing | later |
| Other currencies | never | never | never | later | only some people | later | needs | later |
| Sales tax on what you sell | later | later | needs | needs | needs | needs | needs | later |
| Tax on what you buy | later | later | later | needs | needs | needs | needs | later |
| Tax code by rule | never | never | never | later | later | never | needs | later |
| Customers not charged a tax | never | never | never | later | only some people | later | needs | later |
| Tax on a journal typed by hand | never | never | never | never | only some people | only some people | only some people | later |
| What tax is owed for a period | later | later | only some people | only some people | only some people | only some people | only some people | later |

"Missing" is explained in section 6. H "later" always means: with what was there before kept as it was.

## 4. The leaks: 28, worst first for A and B
Counted as the rows marked `leak` in the JSON (`grep -c '"leak": true' docs/design-notes/fit/COMPANIES.json`). The five worst were checked twice.

1. **Currency on every paper.** RAN: new purchase order, `Currency *` with an empty first choice. Second way: the applied design, 10 types, no starting value. A or B meets it on every single paper. A wrong pick is worse than a slow one: two papers in two currencies are never added up.
2. **Two sales tax places, one of them dead.** The menu "Tax codes" (`builder.ts:193`) is the old list. The page "Sales tax" does not use it (`tax-settings.ts:27`: "which this page does not use"). "Default tax code" on a customer and its button "Set default tax code" (`party/workspace.ts:165,423`) point to the old list. Second way: a search in all of `packages/*/src` and `apps/*/src`. No engine reads the customer's code. The old rates are asked only for lines of built-in orders (`settlement-capability-executor.ts:416`), and the shipped application has no such record type any more (its 22 types were listed by script). So a person can set up tax, give it to a customer, and no invoice will ever carry it.
   - The menu is meant to drop the old list while it is empty (`surface-runtime.ts:23973`). It did not (RAN): the application's own check of a new version had left 10 archived test codes in it, and archived ones are counted.
3. **Six money boxes on an item**, three of each (`catalog/definition.ts:165-174`, RAN). Plus "Default currency" and "Set order defaults" on a customer, and a currency typed as text on a price list and a journal (`order-entry.ts:422`).
4. **"Default legal entity"** as the name of the business at the head of the menu: 148 of the 151 pages opened (`grep -l "Default legal entity" *.html | wc -l`), RAN. Renaming works (RAN), but one has to find it under Contacts, Companies.
5. **"Companies" in the menu** with its list and form (147 of 151 pages), and on the company page "Set intercompany accounts", "Post intercompany step", "Reverse intercompany step" (RAN; `bookkeeping/intercompany.ts:102,113,134`).
6. The link "Sales tax" in the own menu (RAN, also for the second demo person), and on that page rules, proofs and "shared by all your companies", all before there is one tax (RAN; `component-registry.ts:6810,6848`).
7. Customize: "Shared across companies / Each record belongs to one company", "Across all companies / Within each company", "Always CAD / Always USD" at every new field; "Tax on journal lines"; the button "Move to another company" offered on 22 record types of an empty company, 52 after the ready-made set (RAN over `buttonOffers`).
8. "Company" as a choice of one on "Open accounts" and the tax report (`component-registry.ts:11463,11859`, READ).
9. Three rights for bookings between companies in every list of rights (`intercompany.ts:29`, READ).

## 5. On the day H needs it

**A second company.** All RAN: made through its form, then used.
- **It cannot move stock.** The first company took in 10 pieces, the second was refused: `INVENTORY_POSTING_CONFIGURATION_UNDECLARED`. Only `platform.provision_inventory_scope` writes that setting. In the code it is called for the one fixed first company, and again only for companies that have it already (`composed-application-runtime.ts:2160,2194,2225`). Tests that use two companies call it by hand (`test/helpers/company-move-world.ts:95`). The refusal says "Ask whoever looks after the application" (`refusal-words.ts:1330`), and there is nothing that person could press.
- **The first page breaks.** "Something went wrong. Legal entity required. This data is scoped to a legal entity and none is selected." Seen again in a browser as the second demo person: the error, one click on a company, then the page, also the next time. That click is remembered only in the memory of the running program (`workspace-entry.ts:22`, READ), so it comes back after every restart. Menu links have no company in them either and end in the same error.
- **Everybody with a right for all companies sees it at once.** The second demo person had the new company in the left column without anybody giving it (RAN).
- **One-way:** a company is archived, never removed. What was booked stays with the company it was booked in, and that is right.

**Another clock.** One-way in two directions. A calendar of its own from the beginning is refused once that company has books or stock settings (`0073_business_calendar.sql:113`, READ). A later one begins on a coming day. No page, button or program calls the writer (`git grep business_calendar_put -- packages apps scripts`: nothing).

**Another currency.** What was written stays as it is. Books that hold two currencies already can never be added up, because nobody knows the old rates.

**Sales tax.** What was issued stays without tax. Open drafts ask for a code on each line before they can be issued (`document-tax-draft.ts:312`). **There is no way to take it off a type again:** the change has no "off" (`patch.ts:856`, READ). "Tax on journal lines" neither. Whoever gives up a tax number uses a code without a tax.

**No longer used.** "Amounts booked in two companies", goods, bills and combined figures can go without harm: they add no field to old records. The company that is sold stays, archived, with its years.

## 6. The top end (G)
- **Tax stops business between companies.** Goods and bills are both refused when either company has a tax number that has not ended (`0383_companies_taxed.sql:8`, used at `0384:129` and `0385:185`, READ).
- **Our own ready-made set cannot use "bills between own companies".** With every step taken, the change offers no pair at all (RAN: `ownCompanyBillsOffers` gives an empty list), because the bill needs something its invoice does not say.
- **Combined figures:** 2 to 50 companies (`companies-together.ts:30`), one currency only (`:84`), no screen. Its record measured that books of 50,000 entries for each of 3 companies were refused every time by the 2 second limit.
- **Currencies:** CAD, USD, EUR, written into the code (`logical-field.ts:42`, `billing.ts:150`). Paper layouts also know GBP, approvals only CAD and USD (`staff-approval-screen.ts:216`).
- **Had only once:** one calendar for the whole owner with one version, so it can never be changed; one bill type for each invoice type, 16 at most (`own-company-bills.ts:43`); 100 lines in a move or bill; 200 pairs read at once.
- Linked records of several companies are read for 10 companies (`linked-records.ts:35`).
- **One design for all own companies.** What North adds, South gets. G has five trades: see the hardest case in section 9.

## 7. What stays guarded when it is not seen
- **The company, the day and the currency are always written** on every record and entry, also when nobody sees them. Not asking must never mean leaving it empty. An empty currency would be the one way this proposal could cause a wrong sum.
- **Data decides before the design does.** If one paper, account or price is in another currency, that currency is shown there, with its name, whether the part is added or not.
- **Two live companies: the name is always shown**, on lists, papers, the yes-step and refusals. With one it is only printed.
- **Tax:** a company with a tax number that issues an invoice of a type without tax must be told before the yes. NOT CHECKED whether something says so today. The other way round is held: a paper that works with tax refuses to go out without a code or a number (`document-tax-refusals.ts:9,13`).
- Checks that never go away: company separation, right in both companies, the closed month, one currency in a sum, a frozen rate on an issued paper.

## 8. People
In a company of 40, about three touch any of this: the owner, the bookkeeper, whoever sets up a new company.
- Sales tax: a clerk sees the tax line, not the page. Today the link goes by the right to set up accounts, which is a fair rule (`tax-settings-page.ts:29-37`).
- "Companies" is in the menu of everybody who may read companies. The ready role "Mechanic/Driver" has exactly that one right (`builder.ts:404`, READ), because papers print the company's name. Reading a name and having a menu entry are the same right today.
- Buttons between companies need the right in both. That is checked by the engine and should stay.

## 9. What we propose

**Widen what is being built.** `packet/BOOKS-PARTS-1` has a register where an engine names a part once, with its buttons, lists, pages and what stays (`engine-parts.ts`); what is not placed is not in the company's version at all. That is the right base. This lane needs it to hold **fields, menu places, choices, rights and words** too, and to **run a setup step** when a part is added. No second register.

| Part | Declared by | Appears when added | Without it the engine | First five minutes |
|---|---|---|---|---|
| Core | the company record | name, town | writes company, day, currency on everything by itself | "What is your business called, and where is it?" |
| Several companies | the company engine | "Companies", the switcher, a company's name on lists, the two choices in Customize | works in the only live company | name, town, "Does it keep goods?", "Who may see it?"; one yes sets stock, clock and rights together |
| Another clock | the calendar | "Day and book year" on that company | uses the calendar of all | comes with the town of the new company; asked only if it differs |
| Between companies: amounts, goods, bills | each engine its own | its own buttons, on the pages chosen | refuses, and says which button is missing | "What does one do for the other?" Each has its accounts proposed for both sides |
| As one figure | the combined reader | a report | adds up nothing | choose the companies, see what was taken out |
| Other currencies | the currency engine | the currency box on papers, prices in it, rates, gain and loss | fills in the home currency; refuses another one by name | which currency, who types the rate, today's rate |
| Sales tax | the tax engine | the page, the code on the lines, tax on the paper, the period report | no tax, no word of it | "Where, which tax, your number, from which day?", then the papers that carry it, ticked |
| Rules, proofs, journal tax | the tax engine | their own section, only then | asks the code by hand | from the first line that needed it |

**The moment of need, offered once:** a second company: somebody makes a customer with the name of the owner's own other business, or says so. A currency: "$ US" typed in a price or an imported file with USD. Tax: a tax number typed anywhere, or a supplier's bill with a tax line. Never by turnover: that would be tax advice.

**What the engines need**
1. A home currency for each company, said once, frozen by the first entry. CURRENCY-1 builds this. It must also **fill in every paper's currency**, which its record does not say.
2. Adding a company sets its stock settings and its clock in the same transaction. This is a fault today, not only a wish.
3. "No longer from this day" for tax on a type of paper, as `endPostingRule` does it for the books.
4. The answer on tax between own companies (question 1), instead of refusing both.
5. A list of currencies as data, in one place, instead of three codes in several files.

**What the screens need**
1. With one live company, nothing says "company", "legal entity" or "shared by all". The words "legal entity" go from every sentence (`message-catalog.ts:386,546`).
2. With several, the application opens in the last one used, else the main one ("Is default" gets its meaning), and never in an error.
3. A field that has only one possible answer is filled in and not drawn. That rule serves every engine: one place, one unit, one currency.
4. The old "Tax codes" list, "Default tax code" and its button go.

**What the shared mechanism must be able to do**
- Hold a part's fields, choices, rights, words and assistant sentences, not only its buttons and lists.
- Fill in what is not asked, and keep it stored, so that adding the part later finds it there.
- Ask the DATA as well as the design: show a part's facts where they exist, although it is not added.
- Run one setup step for each own company with one yes, and say which companies are not ready.
- Know that a part becomes visible by a fact (a second live company), not only by a press in Customize.
- **Our hardest case:** an owner has five companies and one design. South trades in dollars, North does not. "Other currencies" is added once, for all five. North must still not see a currency box, South must, and the combined report needs both. So a part has to be **added for the owner and used by a company**, without two designs, and without a person who works in both being shown two different forms of the same paper by surprise.

## 10. The order
1. **One currency, filled in.** Takes the emptiest question off every paper and four boxes off every item. *Risk (money):* a paper stored without a currency, or a company in dollars filled in as CAD. So: fill in from the company only, refuse when it is not known, and check at issue. Existing prices in USD or EUR keep their boxes.
2. **One company, no word of it.** Menu entry, three buttons, two choices in Customize, the page's sentence; and in the same piece the setup of a second company with stock, clock and rights, and a first page that opens. *Risk (rights, stock):* a right for "all companies" reaches the new one unasked; a second company whose stock is half set up. Both are there today.
3. **One place for sales tax, as a part.** The dead list, the customer's dead code and its button go; rules and proofs appear when used. *Risk (money):* small, since nothing reads the old list. Codes typed there are listed once so that somebody can enter them in the right place.

## 11. A test for each part (made-up company, types no code names)
- **Core:** "Tidewater Kites" issues a "Flight note" for 40.00; no page shows a currency, tax or company box, and the stored row holds CAD, its company and its day.
- **Several companies:** without it no page of "Tidewater Kites" has the word "company" as a choice; with "Harbour Kites" added, that one takes in 10 pieces at once, and a person nobody named does not see it.
- **Another clock:** "Harbour Kites" in Halifax books an entry at 00:30 its time on the new day, while the first is still on the day before; without the part no page names a zone.
- **Amounts in two companies:** without it the word "intercompany" and its three rights are nowhere in the version of the company.
- **Goods:** without it "Add a button" offers "Move to another company" on none of its types.
- **Bills:** without it an issued "Flight note" to the other company shows no button and no choice.
- **As one figure:** without it no report source in Customize names several companies.
- **Other currencies:** without it a pasted price list with USD is refused by name and offers the part once; no form has a currency box.
- **Sales tax:** without it neither menu, customer, line, paper nor the assistant's list of parts in use has the word "tax".
- **Tax on what you buy:** with only tax on sales, a supplier's "Sail bill" has no box for a printed tax.
- **Rules, proofs, journal tax, period report:** with sales tax alone, each of the four sections is absent until added.

## 12. On their way (branches since 28 December)
- `CURRENCY-1`: other currencies with rates, gains and month's end. Comes as a part; the home currency is for everybody, unseen. Its record does not say that a paper's currency is filled in.
- `BOOKS-PARTS-1`: the register of parts. "Between own companies" becomes a part, so the three buttons go from the company page.
- `TOGETHER-1`: several companies as one, as a report a company makes. Comes as a part.
- `TAX-BOXES-1`: boxes of a tax form, and filing. As parts, but the tick "the company owes this tax itself" stands on the code form for everybody who has the page.
- `BOOKS-START-1`: first day of the books by place, offered on Today. Comes as a part; its taxes are not built.

As far as their records say, none of the five cures: the empty currency box, the second company without stock, the broken first page, the one clock, the two tax places.

## 13. Questions for the owner
1. **Tax between your own companies.** Today goods and bills are refused as soon as one has a tax number. *We recommend* asking the accountant whether they may be treated like any other sale: tax on the invoice, claimed back on the bill, with an agreement between two companies that switches it off.
2. **Who sees a new company?** Today everybody whose right is for all companies. *We recommend:* only the person who adds it and those they tick.
3. **Prices in three currencies on every item** and **tax codes with a fixed rate** were your decisions (named as rulings in the code). *We recommend:* USD and EUR prices come with "Other currencies", and the old code list goes, now that "Sales tax" keeps rates by date.
4. **May the currency of a new company follow its town** (Canada: CAD), shown once and free to change until the first entry? *We recommend* yes.
5. **A company that gives up its tax number:** may tax be switched off for a type of paper from a day on, with everything before kept? *We recommend* yes, by a person who may set up the books.

## 14. Handed over
- STOCK and TRADE: "Reorder point percent" and "Lists only" on a company; "Company rule" on an item (`inventory/definition.ts:363-378`).
- BOOKS: the other Books and bank buttons on the company page. TRADE: credit, salesperson and ship-to buttons on a customer.
- PEOPLE: Customize shows everything at once. ASSIST: what it is told of acts of parts not added.
- SCREENS: "Diagnostics" with tenant and release in the own menu; `COMPOSITION_CHILD_EMPTY` on a customer's page.
- FLOW or PEOPLE: the check of a new version leaves archived test records in a company's lists ("Show archived" on Tax codes: 10 rows that nobody typed).

## 15. Not checked
- The real sign-in. Every page was opened in the local demo server.
- How a real customer's company gets its first settings. In the code only the one fixed set was found.
- Whether anything warns when a company with a tax number issues a type without tax.
- The menu of a person with one job; the page of a customer invoice (its currency box was read from the applied design).
- How much of the assistant's room moves between companies take.
