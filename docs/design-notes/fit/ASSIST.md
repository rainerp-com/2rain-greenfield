# FIT-ASSIST: the assistant says only what a company has

**For the owner.** The assistant is told about the whole system before you type a word, whatever your company uses. In a brand new, empty company it gets a list of 22 kinds of record and 108 things it can do. A person who cleans houses needs about 6 percent of that list; a small shop about 23 percent. The rest is bank statements, depreciation of machines, holding stock, blind counts, price lists and money between own companies.

**What a small business meets today that it should not**
- It asks which currency, although the company has only ever used one. Today it refuses to make a price list in dollars until you type the word yourself.
- It can suggest following soap by batch number and ask for your yes. You say yes, and then it fails, because your company never switched batches on.
- If you say "from today we must know which batch each box came from", it answers that this is a change to the application and that it cannot help. That is the very moment it should offer the part.

**What the biggest business lacks**
- Only people who may change the application have the assistant. A driver, a mechanic or a clerk has none.
- One talk works in one own company. "What do all five owe the bank?" cannot be asked.
- When a company has many kinds of record, the assistant loses sight of the fields and the buttons, all of them at once, not a few at a time.
- In a company with the ready-made trading set, asking in words for a new rule or a new button is too long for the budget of one talk in our demo, so nothing is made.

**What I propose, by one example.** Berry's shop sells soap and has never heard of batches. The assistant does not know the word either: it is in no list, question or suggestion. In March the owner types: "A supplier called back some soap. I need to know who got it." The assistant answers: "Your app does not follow batches yet. It can: each delivery gets a number, and you can see who bought from it. Goods you have now stay as they are, without a number. Shall I show you what would change?" If the owner says no, it is not offered again unless the owner brings it up. If a shop hand says the same sentence, the assistant tells them that the owner can add it. Nothing is ever added without the owner's yes.

It is not a second, simpler assistant. It is the same one. It reads the list of what your company has added, and nothing else.

---

All below is about main `412a72fd2`. RAN: run and seen here. READ: read in the code. A scripted model stood in for the real one, so what a real model says is NOT CHECKED. No provider was called.

## 1. What was run

| | What | Result |
|---|---|---|
| R1 | The list (`renderBusinessMap`) from the shipped release, with every right | 22 types, 108 actions, 100 queries, 22,540 characters |
| R2 | The same on a live database, signed in as the owner of an empty company, taken from the call to the model | 22 types, 108 actions; the same as R1 |
| R3 | The same after all steps of "Buy, stock and sell goods" | 52 types, 268 actions, 221 queries, 44,441 characters |
| R4 | R1 with more copies of the type "Customers and suppliers" | all up to 50 types; at 51 every field is gone; at 62 every button too. The types of R3 are shorter: 52 of them still fit whole |
| R5 | A change asked for in words: size of each request | see 4.5 |
| R6 | The guide of each shipped role in an empty company | Admin: 28 places, 22 types, 147 fields, 93 tasks, 456 steps. Mechanic/Driver: 1 place, no task |
| R7 | Live: a new item; the same with batches; a price list in CAD | made; yes asked, then failed; refused |
| R8 | Live: a need said in words; a person without the right to change the application | dead end; the chat is not there (404) |

R1, R3, R4 to R6: a script over `test/agent/compiled-view.ts`, `test/helpers/starter-rounds.ts` and the public functions named here. R2, R7, R8: a throwaway test over `withStaffBrowser` and `scriptedChat`, run with `node --import tsx --test`, passed and removed. Nothing of it is on the branch.

What the live list is made of (R2, 22,858 characters, each line given to one part by its type or its words):

| Part | Share | Actions | Part | Share | Actions |
|---|---|---|---|---|---|
| Books | 18% | 19 | Holding stock | 4% | 6 |
| Bank | 14% | 8 | Ship-to addresses | 3% | 4 |
| Counts | 11% | 13 | Other codes of an item | 3% | 4 |
| Price lists | 8% | 12 | Sales tax | 3% | 4 |
| Stock documents | 7% | 9 | Places | 2% | 4 |
| Fixed assets | 7% | 4 | Stock on hand | 2% | 0 |
| Several own companies | 5% | 3 | Spread income | 1% | 2 |
| Customers and suppliers | 5% | 8 | The company | 1% | 4 |
| Items | 4% | 4 | Credit limit, salesperson | 1% | 0 |

A needs customers and the company: 1,342 characters, 6%. B needs items, stock and a count as well: 5,254, 23%. Fields inside an item or a customer that belong to a part (reorder, batches, three currencies) are counted with the item or the customer, so the true need is smaller still.

## 2. The core

**Ask and do in words**: read what the person may read, plan, ask for a yes, do, check. Before first use four things are needed:

| Asked for today | Needed? | Where |
|---|---|---|
| A key and a switch of the installation | yes, by us, never seen by the company | `apps/api/src/staff-assistant.ts:77` |
| A monthly limit | yes, it is money | `packages/postgres-provider/src/assistant-spending.ts:44` |
| A written agreement, with its day and a role | yes, words leave the company | `apps/api/src/staff-assistant.ts:243` |
| Which currency | **no**, when the company uses one | `packages/operations-agent/src/session.ts:1048` |

The assistant is itself a part. Where it is not opened there is no button and no panel (`apps/api/src/staff-chat.ts:130`; RAN: `test/postgres/staff-chat.test.ts`). That is right and stays.

The checks that never go away: the person's own rights at every read and act (`session.ts:581`), the yes, the check afterwards, the limit before each call.

## 3. The parts of this lane

| Part | Needs first | Today |
|---|---|---|
| The assistant for people who do not change the application | core | missing: tied to the right to change the application (`staff-chat.ts:26`, R8) |
| Change the application in words | core | in the chat behind the real sign-in: not there. On the Customize page: 6 kinds of change at most (`apps/api/src/staff-customize.ts:193`) |
| Notice a need and offer the part | core | missing (R8) |
| Read a file into a form | core | a switch of the installation (`pilot-composition-root.ts:579`) |
| AI employees | core | demo only (`composition-root.ts:230`); refused in the signed-in chat (`assistant-endpoint.ts:448`) |
| What an AI employee may do without asking | AI employees | ten kinds of act in the database (`0156_ai_employee_accounts.sql:73`), no page |
| Ask over several own companies | core, several companies | missing |
| A guide and a tour for each role | nothing | demo only (`composition-root.ts:438`), and no page links to it |

None of them shuts another out. The other 19 rows of the `.json`, `told.*`, are parts of other lanes: what the assistant says of them. Their core and their engine belong to those lanes.

## 4. The leaks, worst first

36 places, counted by the script that wrote the `.json`: every line under a part with "always there".

**4.1 The list names every part, for everybody, on every message** (RAN R1 and R2; `business-map.ts:176-255`). It takes all actions of the release and leaves out only what the person has no right to. No code asks whether the company has the part, because the shipped release holds all parts for everybody. This is good news: a type a company adds comes in by itself and one it takes off goes by itself (R3). **The assistant is a true mirror. What leaves the release leaves the assistant.** Only fields and choices inside a type that stays (an item's batches, a customer's credit limit) need something more.

**4.2 It asks for the currency** (RAN R7; READ `session.ts:1023-1050`, `business-context.ts:92`). The default is read from the choice on an order form, says the code itself; the shipped application has no such form any more. The default is empty in an empty company and with the trading set (R1 and R3). A currency nobody typed is refused. The same message tells it that customers start with CAD (R2), so it is told two things. A meets this at the first price, B at the first price list.

**4.3 The moment of need is a dead end** (RAN R8; `assistant-endpoint.ts:984-991`). The sentence even goes to an owner, who may change the application, and tells them that somebody who may do so can help.

**4.4 It asks for a yes to something that cannot happen** (RAN R7; `inventory-write-invariants.ts:58`). Batches have a switch for each company already. The list, the choices and the plan card do not know it; only the engine does, after the yes. Nothing wrong is written: the engine holds. But a yes that fails teaches people not to read the card.

**4.5 Drafting a change spends its room on everything else** (RAN R5; `ai-draft.ts:264-296`).
- "Add a field" carries 102 rules, 37,041 of 45,975 characters of the instruction. 36 of the rules name stock, booking, bills, tax, clocks, posting or signatures.
- Every draft carries the names of all other kinds; the first step lists 109.
- By the program's own upper estimate, against the 1.50 dollars of one talk (`assistant-endpoint.ts:44`, price for writing 5 dollars a million):

| Request | Empty company | With the trading set |
|---|---|---|
| Add a field | 40,965 tokens, 0.20 | 45,662, 0.23 |
| Add a rule | 123,368, 0.62 | 433,009, 2.17: **no room, never sent** |
| Add a report | 570,075, 2.85: **no room, never sent** | NOT CHECKED |

"No room" was checked a second way: `SpendMeter.outputBudget` returns 0 for both. This is the chat of the demo; the page behind the real sign-in is counted against the monthly limit instead and offers 6 small kinds.

**4.6 The guide teaches 93 tasks** (RAN R6; `learn-guide.ts:579`). "Put account", "Set intercompany accounts", "Mechanic/Driver" in a cleaner's guide. Demo only today, so few meet it. It is made from the release, so it follows by itself like the list.

**4.7 Fixed words** (READ). "Salesperson, tax code, default ship-to address" in the working rules (`tools.ts:167`), "stock, money or capacity" (`tools.ts:163`), the Equipment example on Customize (`customize-screen.ts:3981`).

Not a leak: the choice of AI employees is hidden until there is one (`assistant-panel.ts:654`), and BULK-1 and BOOKS-ASK-1 on their branches say nothing of what is not open.

## 5. What stays guarded when it is not seen

| Case | Today | Must be |
|---|---|---|
| A part taken off, its data still there | not known: no part can be taken off as such | One sentence when asked, with the count: "4 items still carry a batch number from before. They are kept." |
| The engine stops something because of a part | the engine's own refusal, after the yes | the same check **before** the card, in the same words |
| The person has no right to something the company has | silence: the same as if it did not exist | "Your company has this, but not for you. Ask an owner." Never the name of a record or a figure |
| An unknown state of a part (read failed) | does not arise | say "I cannot tell just now" and plan nothing on that part |

Where hiding would do harm: if the assistant does not know that a part exists **and is in use**, it may say "you have 10" while 3 are held, or "it is paid" while the bank says no. So the list hides what is **not added**, never what is added and unused, and every figure keeps the words of its engine. Rights are asked as today, after and besides the parts; the parts can only take away from what rights allow.

## 6. Adding it later, and taking it off

- **Records from before.** The assistant keeps nothing of its own, so nothing is converted, counted again or filled in. The list is made from the release in force and kept by its fingerprint (`business-map.ts:91`). A plan made before a release is planned anew (`session.ts:4350`). READ.
- **A talk that goes on over the change.** Its earlier words stay, its reasoning is left out (`loop.ts:325-330`). After a part is taken off, old answers in the same talk may still name it. Cure: one line in the next message, "since then removed: ...", from the comparison of the two releases that the guide makes already (`learn-guide.ts:614`).
- **One-way.** Only retiring an AI employee (`0156_ai_employee_accounts.sql:276`): it cannot be resumed, and a new one has to be made. What it did stays under its name. Stopping can be undone, so offer "stop" first and "for good" second.
- **AI employees and a new part.** An AI employee may by default create, change, archive and do many at once without asking (`0156_ai_employee_accounts.sql:81-84`). If its role holds everything, a new part could be in its hands the same day. NOT CHECKED whether the role has to be confirmed again. It must not happen by itself: see 9.
- **H sells its rental side.** Types and actions leave the list with the release. The past stays readable to who may read it, and the assistant names it as past.

## 7. The top end

| Limit | Number | Where | Who meets it |
|---|---|---|---|
| The list | 60,000 characters; then all fields go, then all buttons (R4) | `business-map.ts:362` | F, G |
| Last form of the list | no limit at all | `business-map.ts:366` | G |
| One plan | 12 steps | `session.ts:2249` | E, G |
| Lines made at once | 500, and not behind the real sign-in | `tools.ts:19` | E, G |
| One talk | 1.50 dollars, 40 rounds, 30 minutes without a word, kept in memory only | `assistant-endpoint.ts:44`, `:66`; `loop.ts:412` | all |
| Talks | 5 for each person, 200 for each server | `assistant-endpoint.ts:66` | G |
| Drafts | one at a time, 4 waiting | `staff-drafting.ts:49` | G |
| Kinds in one change | 12 | `ai-draft-kinds.ts:941` | E to G |
| Files read into a form | 5 files, 12 MB, 20 pages | `file-read.ts:35` | E, G |
| Companies in one talk | 1 | `session.ts:218` | G |

R4's step is the one to cure first: at 62 types the list is 17,470 characters, less than a third of the room there is, and yet nothing but names is left. It should drop the detail of the types furthest from the page and the question, one after another.

## 8. People

In a company of 40: the owner and one or two others change the application; all 40 could ask questions; perhaps 5 want files read; one looks after AI employees. Today the first group has everything and the other 37 nothing. Inside the chat a person is told only what their rights allow (`test/postgres/staff-chat.test.ts`, step 6; RAN), so a driver's list would be short by itself. Checked on a made-up business, a riding school with 9 people: stable hands ask "who rides at four", need no drafting and must never be offered a part, only told whom to ask.

## 9. What I propose

**Nothing new is built for the assistant alone.** It stays a reader. What is widened: the list (`businessMapStructure`), the one intent `customization` of `erp_plan`, and the platform rules of the drafter.

| Part | Declared in | When added there appears | Without it | First five minutes |
|---|---|---|---|---|
| Core | the opening and the limit | the button | nothing | "Ask me about what you see. I ask before I change anything." One real question about the page |
| For everybody | a tick on a role | the button for that role, reading and doing by its rights | no button | the owner picks a role and sees what that role could ask |
| Change in words | a tick on the assistant | drafting in the chat and on Customize | needs still lead to an offer, not to a draft | one sentence, one drawing of the change, nothing live |
| Offer at the need | with the core, never by itself | one sentence at the need | the plain "your app does not do that" | none, it is not set up |
| Files into a form | a tick on a form | one button on that form | none | one paper, checked next to the form |
| AI employees, and what they may do alone | a role of its own; each new part must be handed to it | a choice in the panel, a page with the ten kinds of act | no word of it | name, role, company, then one trial with everything on "ask" |
| Over several companies | several companies | "in all my companies" for questions only | one company | one question, answered company by company |
| Guide and tour | the role | a link in the menu of the account | no link | the first task of that role |

**The engine side**
1. *What the company has* is asked where rights are asked now (`session.ts:581`), as a second filter, for one company. It must reach fields, choices, buttons, states, lists and starting values, not only whole actions. The plan is checked against the same answer, so a thing not in the list cannot be planned either.
2. *Currency*: one currency in use, take it and show it on the card. More than one: ask, as today.
3. *Every check that can be asked before the yes is asked before the yes.* What only the engine can know stays with the engine.
4. *The drafter's rules*: each rule belongs to its kind of change, as some do already (`authoring-rules.ts:81`). Sent are the rules of the kinds chosen, plus the general ones. The same for the record types and buttons it is shown: those the request names, and their neighbours.
5. *The list shortens evenly*, never all at once.

**The screen side**: the dead-end sentence becomes the offer; the example on Customize is made from a type the company has; a link to the guide once the guide follows the parts.

**How a need is noticed.** The model sees no list of parts that are not there; that would spend the room and tempt it to sell. When the request fits nothing in the list, it uses the one intent it has. The host then compares the person's words with the short "when you need it" sentences of the parts not added, and a refusal of an engine names its part directly. The host returns at most one part, in the part's own words, with what happens to records from before. The assistant says it once. The answer is kept for the company, so it is not repeated. Only a person who may add parts gets the question; others are told whom to ask. Words inside records and files never count as a need (`tools.ts:169` stays).

**What the shared mechanism must be able to do for this lane**
- answer "which parts does this company have" in one quick read, and give the same answer to the page, the list and the engine;
- say for each field, choice, button, state, list, starting value, rule and fixed sentence which part it belongs to; one thing may belong to two parts and shows when both are there;
- hold for each part: its plain name, one sentence on when it is needed, a few ways people say it, what it needs first, what happens to old records, whether it is one-way;
- say "taken off, but 4 records still carry it";
- keep "offered, answered no" for a company;
- say what changed between two releases as parts, not as fields.

**The hardest case.** G has five own companies in one release. Batches are switched on in one of them. A buyer works in two. The same person, the same type "Item", the same release: in one talk the batch field exists, in the other it does not, and the AI employee works in the second with a role that covers both. So "what a company has" cannot be read from the release alone, and the copy kept by the release's fingerprint may hold only what is the same for all five. Then the first company takes batches off, with 40 pieces still in stock: the word has to vanish from the list and stay in the answer about those 40.

## 10. The order

1. **Currency by itself** (4.2). Little work, met by A and B in the first hour. Risk: money in the wrong currency. So only when exactly one is in use, always shown on the card, never for a customer or supplier with another one.
2. **The need gets an answer** (4.3, 4.4). First without the shared mechanism: a truthful sentence and a link to where it is added; then the offer. Risk: it nags or sells. So once, one part, no list. No figure changes.
3. **The list and the drafter follow the parts** (4.1, 4.5). Most of the gain, and most of the work lies in the other lanes: what they take out of the release leaves here by itself. Risk: a part in use is hidden and an answer is wrong. So "in use" always wins over "not added".

## 11. One test for each part, on a made-up company

A beekeeper's company with types "Hives" and "Jars" that the code never names:
- Core: not opened, no page holds the panel and no call is made.
- For everybody: a role without the tick gets 404 and no button; with it, its list holds only what the role may read.
- Change in words: not added, the request "add a colour to Hives" gives no draft and sends no drafting instruction.
- Offer: a need for a part that is not there gives one offer; asked again after "no", none; from a person without the right, never a question.
- Files: without the tick the form of Jars has no such button and the address answers 404.
- AI employees: without one, no page and no answer holds the words "AI employee".
- What it may do alone: a part added today is not in the reach of an AI employee made yesterday.
- Several companies: with one own company the words "all my companies" and the company's name stand nowhere in the panel.
- Guide: for a company without counts, the guide of every role holds no word of counting.
- Every `told.*` row: the whole call to the model (instruction, list, context, tools) for a company without the part holds none of the words that the part declares.

The last one is one test over all parts and is worth more than the rest together.

## 12. The table

| Part | A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|---|
| Ask and do in words | needs | needs | needs | needs | needs | needs | needs | needs |
| The assistant for people who do not change the application | never | later | missing | missing | missing | missing | missing | missing |
| Change the application in words | later | later | only some people | only some people | only some people | only some people | only some people | needs |
| Notice a need and offer the part once | missing | missing | missing | missing | missing | missing | missing | missing |
| Read a file into a form | later | later | later | later | only some people | only some people | needs | later |
| AI employees | never | never | never | never | later | only some people | needs | later |
| What an AI employee may do without asking | never | never | never | never | later | only some people | missing | later |
| Ask over several own companies at once | never | never | never | never | never | never | missing | later |
| A guide and a tour for each role | never | later | only some people | only some people | only some people | only some people | only some people | only some people |
| Lots and serial numbers | never | never | later | only some people | only some people | only some people | needs | later |
| Holding stock | never | never | later | needs | needs | needs | needs | later |
| Counting with review, blind counts, corrections | never | later | only some people | only some people | needs | needs | needs | later |
| Stock documents and transfers | never | later | only some people | only some people | needs | needs | needs | later |
| More than one place, kinds and condition of a place | never | never | later | later | needs | later | needs | later |
| Reordering | never | later | later | later | needs | only some people | needs | later |
| Price lists | never | never | later | later | needs | later | needs | later |
| Standard cost and value of stock | never | never | later | later | needs | needs | needs | later |
| Credit limit and hold | never | never | later | only some people | needs | later | needs | later |
| Salesperson of a customer | never | never | later | later | later | later | needs | later |
| Ship-to addresses | never | never | later | later | needs | later | needs | later |
| Other codes of an item | never | later | later | later | later | later | needs | later |
| Sales tax | later | needs | needs | needs | needs | needs | needs | needs |
| More than one currency | never | never | never | never | later | later | needs | later |
| Several own companies | never | never | never | never | never | never | needs | later |
| Books | never | never | later | later | needs | needs | needs | later |
| Bank statements and deposits | never | never | later | later | needs | needs | needs | later |
| Fixed assets | never | never | later | later | later | later | needs | later |
| Income spread over months | never | never | never | later | never | never | needs | later |

From "Lots and serial numbers" on, the rows are parts of other lanes, as far as the assistant should know them; where such a lane says otherwise, that lane is right.

## 13. On their way since 28 December

- AI-BASE-1, CHAT-BLOCK-1, AI-JOIN-1: chats that are kept and run on, limits by step and amount, the panel made of general blocks. Limits and blocks come as parts; closed behind the real sign-in.
- ASK-PERSON-1, AI-SEND-1: the AI asks or tells a colleague. A company places the list and the button itself: parts. Closed there as well.
- BULK-1: one change to many records. The assistant is told of it only where it is open: a part.
- BOOKS-ASK-1, EXPLAIN-1: questions with sums, and what changed. A source counts only once the company has added it: a part. The new working rule about sums goes to everybody.
- CHOICE-MEMORY-1, FIRST-GUESS-1: a field starts from what was chosen before. The company says so on a field: a part.

## 14. Handed over

- COMPANIES: no company has a currency the system can read; three currencies on every item; "Default legal entity" on every plan card.
- STOCK: the switch for batches exists for each company, and field, choices and boxes are there without it.
- PEOPLE: every new company gets a role "Mechanic/Driver" (`builder.ts:402`), a trade's name in an empty company.
- BOOKS: 33 of the 108 actions of an empty company are books, bank, fixed assets and spread income.
- RECORDS, BILLING: the form "Describe a new record with lines" makes an invoice only if its lines also take stock (`linked-document-draft.ts:650-655`). A cleaner cannot get an invoice that way.
- SCREENS: what you leave out of the release needs no second list here.

## 15. Not checked

How a real model behaves; whether an AI employee's role takes in a new part at once; the pages in a browser (lane SEEN); reading a real file into a form; a report asked for in words in a company with the trading set.

## 16. Questions for the owner

1. **May everybody have the assistant, by role, and not only people who may change the application?** That was your rule for the first opening. I recommend yes, role by role, with the monthly limit shared. It costs more money.
2. **May the assistant offer a part when somebody clearly needs it?** I recommend yes: once, one part, only to people who may add it.
3. **When a company has only ever used one currency, may the assistant use it without asking?** I recommend yes, and it always stands on the card you say yes to.
4. **May one question look into all own companies a person may read?** I recommend yes for questions, never for changes: those stay in one company.
5. **When you add a part, may your AI employees use it straight away?** I recommend no: you hand it to each of them.
