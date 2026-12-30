# PEOPLE: sign-in, roles, first pages and Customize, for the simplest and the most complicated business

**For the owner.** A house cleaner who works alone meets things today that are only there for bigger companies:
- To change anything in the application, they must first create a stock location ("First add a location"). They have no stock.
- Customize then offers them "Staff role", "Approval of a move" and "Bookings that move stock". They have no staff and no bookings.
- The list of staff roles already holds a "Mechanic/Driver", in every company, whatever it does.

A small shop that hires its first helper has it worse. The form for a role shows **124 tick boxes**. 107 of them carry
names from inside the program ("party_address restore"). 69 of them do nothing at all for a helper. The helper then
signs in and reads: "Nothing here for your role yet. Use the menu."

What works well: the menu mostly follows the person. In a company with 41 menu entries for the owner, a clerk saw 5 and a
technician 8. That cannot be said of the page where the owner makes changes.

What the biggest company lacks: a person can hold only **one role in each company**, there can be only **32 roles** in all,
and a role can never be removed. With 400 people in five companies those three together run out.

**What I propose, in one example.** Nadia has a small shop, alone. Nothing about staff is on any page. One day Nadia
chooses "Someone else will work here too". The system asks for a name and "What will they do?", with choices made from
what the shop has: "Sells and writes invoices", "Counts and receives goods", "Only looks". Nadia picks the first. It says
in plain words what the helper will see and do, and what not ("not what goods cost you"). Nadia says yes once. The helper
signs in and begins on a page with today's invoices and a button for a new one. When Nadia adds jobs a year later, one
question comes with it: "Who of your people will work with jobs?" Nobody gets anything that Nadia did not tick.

What a person does not see is still guarded. Where something hidden stops them, they are told so, and who to ask.

---
Everything below is about main `412a72fd2054fd4f9db5a28e8af2fe3ae4aad9b8`. `RAN`: I ran it and saw it. `READ`: from the code.

## How it was measured
- **Empty company, real sign-in, a real browser** (`test/helpers/staff-browser-fixture.ts`, blank, deployed processes,
  `STAFF_ERP_CUSTOMIZE=on`, nothing else opened): the owner; a person with no role; a person with "Mechanic/Driver".
- **A larger company** (`three-in-one-setup.ts`: buying, selling, jobs, rentals): the owner, "Rental clerk", "Technician".
- **The full Customize page** drawn from the shipped design and from the larger one (`customizationTargets`, `renderCustomizeScreen`).
- Counts come from a script over the saved pages: `<form`, visible `<input`, `<option`, and boxes named `previewRolePermission`.
- Commands: `node --import tsx --test blank.mts driver.mts three.mts` (browser), `node --import tsx overview.mts roles.mts` (design),
  `python3 -I count.py <page>` and `builder.py <page>` (counts). A menu count is the links inside `#shell-sidebar`, the company's name included.
- These were scripts outside the repository. No product code was changed.

There are **two Customize pages**, and they must not be mixed up:

| Page | Who has it | Empty company | Larger company |
|---|---|---|---|
| Customize on a location (the Builder) | every owner, real sign-in | 8 forms, 167 inputs (124 are role boxes), 60 options | 16 forms, 440 inputs (360 are role boxes), 323 options |
| "All your changes" | the same, if switched on | 1 form, 6 inputs | not measured |
| Full Customize | only without the real sign-in | 39 forms, 203 inputs, 824 options, 5,128 words | 275 forms, 1,338 inputs, 14,423 options, 91,081 words |

All `RAN`. So the answer to question 2 is: yes, the full page shows every block that fits any record type, all at once,
and grows with each record type. The real sign-in is spared most of it only because those kinds are still **closed**. The day
they are opened, an owner gets the third row.

## 1. The core, and what must be filled in today
| Asked for | Needed? | What asks |
|---|---|---|
| Passkey of the owner | yes | sign-in, `apps/api/src/staff-identity-http.ts:378` |
| A location, before Customize can be reached | no; there for stock | the only Builder stands on `location_detail`: `packages/domain/src/app/builder.ts:490`; `surface-launcher.ts:347` `RAN` |
| A second yes on another site for each own change | one yes is needed; the trip is not | Decisions, migration `0209`: the sole owner approves alone |
| "Verified recovery contact" of a helper | yes, for a lost passkey | `staff-identity-http.ts:382` |
| Staff ID and company ID | no; a name is enough, and with one company there is nothing to choose | `staff-identity-http.ts:448` `RAN` |
| A role made of single rights | no; the system knows what a job needs | `component-registry.ts:4482` `RAN` |

**Core:** one person signs in, owns the company, may change it, and every page and press asks their rights.

## 2. The parts
Core: *one owner*, *rights are followed everywhere*, *changing the application*. Parts, each addable by itself:

| Part | Needs first | Cannot stand beside |
|---|---|---|
| More people | core | |
| Roles of the company's own | more people | |
| What a role sees of shared lists, files, papers, figures | own roles | |
| Fields a role does not see; own records only | own roles | |
| Record types given by name only | own roles | |
| An action kept from one role; only its own lines | own roles | |
| The first page of a role | own roles | |
| Somebody else approves changes to the application | more people | approving alone |
| A person linked to their contact record | more people | |
| The same person in several companies | more people, several companies | |
| Several roles for one person in one company | own roles | (does not exist) |

The six kinds of change of this lane: `saveStaffRole` (own roles), `declareRoleReads` (fields and own records),
`declarePermissionByName` (by name), `narrowPermission` and `unNarrowPermission` (an action kept back), `declareFirstPage` (first page).

## 3. What each part shows
Every place, with file and line and how it is kept away, stands in `PEOPLE.json`. In short:
- *More people* and *somebody else approves* are **always there**: on Manage staff, on Decisions and in Customize.
- *Fields*, *by name* and *an action kept back* appear only once a record type or a selectable role is there (`only with data`).
- *What a role sees of shared lists* is a **switch of the installer** (`roleChoices`, `staff-review-kinds.ts:494`).
- **In the real sign-in** `declareRoleReads` and `declareFirstPage` wait for a review (`:174`, `:179`); `narrowPermission`,
  `unNarrowPermission` and `declarePermissionByName` can never be opened (`:65` to `:67`). So a real owner today can make a role, but can
  not hide a field from it, cannot give it a first page, and cannot let it see customers unless the installer opened that.

Papers, exports, notices and pages for people outside: this lane adds none of its own; they ask the rights of the reader.

## 4. The leaks: 19, worst first
How often a person of A or B meets each decided the order. The first five were checked a second way.

| # | Leak | Where | Proof |
|---|---|---|---|
| 1 | Customize is reached only by opening a location, so a company without stock needs one | `builder.ts:490` | `RAN` (Today says it), `READ` |
| 2 | Customize offers "Staff role" and "Approval of a move" to somebody alone | `component-registry.ts:5965` | `RAN`, `READ` |
| 3 | The role form has 124 boxes on an empty company, 360 in the larger one: one for each right, in one flat list | `component-registry.ts:4482`, `staff-role-selection.ts:355` | `RAN` twice (page and function) |
| 4 | 107 of the 124 are inside names; 69 do nothing for a role, and the form says so only in the preview | `role-choice-words.ts:64` | `RAN` (`staffRoleChoices`, `idleRoleRights`) |
| 5 | Whoever has a role without a first page begins on "Nothing here for your role yet. Use the menu." | `surface-launcher.ts:742` | `RAN` (3 of 3 roles), `READ` |
| 6 | "Mechanic/Driver" stands in every company. It is the name of a trade, and it may do one thing: see the company | `builder.ts:401` | `RAN` |
| 7 | Decisions offers 12 kinds, among them "Enable hosted card collection" and "Retry suspended workflow" | `staff-identity-http.ts:436` | `RAN` |
| 8 | To give a role you fill in "Target IDs" and "Company ID", also with one company | `staff-identity-http.ts:448` | `RAN` |
| 9 | "Not open here yet: 22 more steps" | `component-registry.ts:4242` | `RAN` |
| 10 | "Ask another person to review", also to somebody alone | `component-registry.ts:5977` | `READ` |
| 11 | "Go-live settings: when a reviewed upgrade is approved by another person" | `customize-screen.ts:7902` | link `RAN`, page `READ` |
| 12 | Everybody's account menu has "Diagnostics" with six inside numbers | `surface-runtime.ts:23181` | `RAN` |
| 13 | Manage staff shows recover, deactivate and link record before anybody was invited | `staff-identity-http.ts:382` | `RAN` |
| 14 | "Warehouse" stays in the menu of every role: start pages are left out of the check | `linked-records.ts:191` | `RAN` (3 of 3 roles) |
| 15 | "Who owes us" and "What we owe" are named to a technician and a clerk who may read no invoice | `surface-runtime.ts:23109` | `RAN` |
| 16 | A search box for stock documents and items for everybody, whatever they may read | `surface-runtime.ts:23303` | `RAN` |
| 17 | "Inventory value" stood in the technician's menu; the page answered "Not yours to open" | `linked-records.ts:177` | `RAN`; the cause is NOT CHECKED |
| 18 | The approvals page and a person without a role get menu places ("To reorder", stock lists) they may not open | `surface-runtime.ts` (menu) | `RAN` |
| 19 | The full Customize page starts with 39 forms, among them "Tax on journal lines" and "Monthly books" | `customize-screen.ts:3559` | `RAN` |

**Question 1, does a person see only what their work needs?** Lists: nearly. What a role may not read is left out.
Around the lists: no (5, 14 to 18). Also the opposite happens: the clerk who writes rental orders was shown
"Customer is not shown to you, so this list cannot be searched, or sorted by it" `RAN`.

## 5. What stays guarded when it is not seen
- A right is asked at the press and at the read, never by the menu. Hiding a menu place gives and takes nothing. This must stay.
- A person stopped by a hidden field, stage or right is told that something is there and who to ask. Good today: "You may not open
  Inventory value. Ask who gives out roles here." `RAN`. Keep that sentence for every part.
- A role that names a right it cannot use must not be saved in silence. The composer already asks for the missing view
  (`apply/staff-role.ts`, `draftedRoleMissingRead`). The same check has to run on ready-made jobs.
- **Where hiding would do harm:** if a part is taken off while a role still names its rights; if own-records-only is dropped without a
  word when the link it goes by is retired (it is refused today; keep that); if the owner hides the way to Customize (found by the
  review of MENU-VISIBILITY-1, blocking point B1; still true on main because of leak 1).

## 6. Adding it later, and taking it off
- **Old records** need nothing for any part of this lane. They name who made them.
- **People are the hard side.** "Nobody gains an added permission until an owner assigns this version" (`component-registry.ts:4505`
  on). So each time H adds a part, every person who should work with it has to be given their role again, one press with
  a passkey for each. That is safe, and it is right that nobody gains in silence; it needs one question instead of forty presses.
- **One-way steps today:**
  1. A role cannot be taken off. `saveStaffRole` only adds or replaces; an empty role is refused `RAN` ("expected array to have >=1 items").
     Renaming works `RAN`. A tried or wrong role therefore stays in the list and counts towards 32.
  2. Going back takes rights away and going forward again does not return them (`declare-permission-by-name.ts`, `ROLLBACK_ACCESS_SENTENCE`).
     The same holds for "given by name only".
- **Taken off again:** fields, own records, kept-back actions and first pages go back to nothing cleanly `READ`.

## 7. The top end
| Limit | Number | Where | For G |
|---|---|---|---|
| Roles in the whole application | 32 | `canonical-model/src/schemas.ts:4406`; the 33rd refused `RAN` | five companies share them, and none can be removed |
| Roles of one person in one company | 1 | unique index `staff_company_assignment_active`, `db/migrations/0118:8` | whoever does two jobs needs a role made for both; this uses up the 32 |
| First pages; parts on one | 32; 12 | `canonical-model/src/first-page.ts:13` and its schema below | enough once roles add up |
| People or things in one decision | 32 | `apps/api/src/staff-identity.ts:145` | giving a role is for one person at a time (`max_targets` 2) |
| Companies until the menu stops leaving lists out | 10 | `linked-records.ts:35`, `:207` | with 11 the person sees every company list and is refused on opening |
| Fields hidden from one role on one type | 64, own fields only | `role-reads-schema.ts:32`, `role-reads.ts:641` | a built-in field, such as a credit limit, cannot be hidden from one role alone |

## 8. People
In a company of 40, only the owner and perhaps one more need roles, first pages, approvers and Customize. The other 38 are spared these today
(`/?customize` answered the driver 403 `RAN`). What they are not spared: leaks 5, 12, 14, 15 and 16, every day.

## 9. The table
"Built, but closed in the real sign-in" is true of the parts marked *; the table says what the business needs.

| Part | A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|---|
| One person who signs in and owns the company (core) | needs | needs | needs | needs | needs | needs | needs | needs |
| The menu, pages and presses follow the rights of the person (core) | needs | needs | needs | needs | needs | needs | needs | needs |
| Changing the application (core) | needs | needs | needs | needs | needs | needs | needs | needs |
| More people | never | later | needs | needs | needs | needs | needs | later |
| Roles of the company’s own | never | never | later | needs | needs | needs | needs | later |
| What a role sees of the lists all companies share, files, papers and figures * | never | later | needs | needs | needs | needs | needs | later |
| Fields a role does not see, and own records only * | never | never | later | only some people | only some people | only some people | only some people | later |
| Record types given by name only * | never | never | later | later | only some people | only some people | only some people | later |
| An action kept from one role, or only its own lines * | never | never | never | later | only some people | only some people | only some people | later |
| The first page of a role * | never | later | needs | needs | needs | needs | needs | later |
| Somebody else approves changes to the application | never | never | never | later | needs | later | needs | later |
| A person of the company linked to their contact record | never | never | later | needs | later | needs | needs | later |
| The same person in several companies | never | never | never | never | never | never | only some people | later |
| Several roles for one person in one company | never | never | missing | missing | missing | missing | missing | missing |

**Checked on a business that is none of these:** a choir with a paid conductor, a treasurer and 60 singers. It needs more people,
two jobs ("keeps the money", "keeps the list of members"), a treasurer who is also a singer (two roles: missing), and no stock.
Today: a location before Customize, 124 boxes, "Mechanic/Driver", and Warehouse in the treasurer's menu.

## What I propose

### The core
One owner; rights asked at every press and read; Customize with **a door of its own** in the account menu, shown to who may change the
application. The account menu holds the person's own things. "Diagnostics" moves behind "Get help".

### More people
- **Declared:** in the design, as added by the company, together with the first person. **Without it:** no word about roles, staff, approvers or
  "another person" on any page. Decisions shows only what waits. The engine still checks every right, with one owner.
- **Moment of need:** "Someone else will work here too", one line in Customize, or said to the assistant.
- **First five minutes:** a name; "What will they do?"; what they will see, do and not see; one yes; a link to hand over.
- **Later:** nothing to fill in. **Off again:** when nobody but the owner is active.

### Jobs instead of single rights
- Each part of any engine says its **jobs** in the company's own words: "looks", "does the daily work", "decides". A job is a list of
  rights and ticks that already exist. The role form shows jobs of the parts the company **has**, and nothing else.
- "Choose single rights" stays one click away, sorted by record type under the names the company uses. Rights that do nothing are not offered.
- A role is the sum of its jobs. The preview keeps listing the exact rights, as today: that is what the approver binds to.
- We ship no role. The ready-made set for goods brings its jobs with it (today it brings no role: 0 `saveStaffRole` in `starters.json` `RAN`).

### The first page of a role
- When a role is made, its first page is **filled in** from its jobs: their lists and their "new" buttons, on the existing block
  (`declareFirstPage`). The owner can change it at once. A role without one opens its first list, never an empty page.

### Fields, own records, by name, an action kept back
- Four separate forms today, in two groups. They answer one question, so they become **one place on the role**: "What this role does not see or
  may not do". The four kinds stay as they are underneath. It is offered only when a role is there.

### Somebody else approves
- Offered when a second person is there who may approve, in one question. Until then no page speaks of "another person".
- For somebody alone, reading the change and approving it are one page and one passkey, not a trip to a second site.

### Several roles for one person
- Rights add up. A field is hidden, or an action kept back, only if **every** role of the person does so; for actions this is what the
  form says today ("if one of their other roles grants it"). The company of a role stays as it is.

### What has to change, and where
| | Change | Existing thing that is widened |
|---|---|---|
| Engine | several roles for a person in a company; a role can be taken off when nobody holds it and nothing names it; the limit of 32 goes up | `current_policy_memberships`, `saveStaffRole` |
| Engine | giving one role, or one more job, to several people with one yes | the existing decision kind, `max_targets` |
| Screens | a door of its own for Customize; the forms of a part are listed only when the part is added; each other part is one line at its moment | the menu's own check, `overviewGroups` |
| Screens | the account menu, search and start pages ask the right of the person, as lists do | `closedLists` |
| Screens | role form by jobs; first page filled in | `staffRoleChoices`, `firstPageChoices` |

No second, simple role engine; no list of switches; no edition. No new kind of change is needed but for taking a role off, which is `saveStaffRole` widened.

### What the one shared mechanism must be able to do for this lane
1. Say, for a part, which **rights** and which **jobs** come with it, so that the role form, the first page and the assistant read one list.
2. Answer for one person, not only for the company: "is it there for you, and if not, does it exist and who can give it?"
3. Offer a part once at its moment, only to who may add it, and remember "no".
4. Keep a form out of Customize until its part is there.
5. When a part is added, ask who will work with it, and give that in the same yes. Never by itself.

**My hardest case.** H takes its rental side off. Eleven people hold three roles that name its rights; two of these roles do other work as well.
One role's first page shows a rental list; an approval names the role "Rental approver". Old rentals must stay readable for the
bookkeeper. The mechanism has to: name all of this before the yes; take the rights out of the roles without breaking them;
leave "looks" with those the owner names; and, if the part comes back a year later, say who had it and ask again, because rights never return by
themselves. `BOOKS-PARTS-1` (not on main) already declares parts with buttons, lists and what rests on them, but says nothing of roles.

## The order: most taken away for the least work and risk
1. **Jobs in the role form, no role shipped, and the words of the company** (leaks 3, 4, 6). Risk: rights. A job that holds one right too many gives
   it to everybody with it. Guard: the preview and the approver read the exact list, as today; a test per part compares job and rights.
2. **A door for Customize, and only the forms of parts that were added** (1, 2, 9, 10, 11, 19). Risk: small; nothing is granted. The door must be impossible to hide.
3. **No empty first page, and the account menu, search and start pages by right** (5, 12, 14 to 18). Risk: small; reads only. If it cannot be told, keep it and let its page answer, as today.

After that: several roles for one person (a migration, Critical: a full run and one read), then roles that can be taken off.

## One test for each part: not added, not there
Company: "Kettle Choir", with a made-up record type "Rehearsal".
- *More people:* no page the owner opens holds the words role, staff, approver or "another person".
- *Own roles:* with one ready job given, Customize shows no box named after a right.
- *Shared lists, files, papers:* a role without the tick reads no customer on any page, export, search or paper, and is told who to ask.
- *Hidden fields and own records:* without it, the helper's Rehearsal page equals the owner's, byte for byte, but for the buttons.
- *By name only:* no page says "by name" until one type is marked.
- *An action kept back:* no form speaks of it until a second role exists.
- *First page:* a helper with one job never sees "Nothing here for your role yet".
- *Somebody else approves:* a sole owner makes a change live and no page mentions another person.
- *Linked contact:* Manage staff has no "Record ID" until a design holds a link that names a signed-in person.
- *Several companies:* with one company no page asks for a company to give a role in.
- *Several roles:* the treasurer who also sings holds both, and losing one takes away only what that one gave.

## What is on its way (read from the records of the branches, 30 December)
- `BOOKS-PARTS-1`: the books in parts a company adds; comes **as parts**, with a registry any engine can use. Closed in the real sign-in at first.
- `LOOK-ONLY-1`: a ready role "Looks at the books" and "Keeps the books", three new rights, each off until ticked; comes **as a part**, by ready roles.
- `MENU-COUNT-1`: a number beside a menu entry; the company adds it. `PAGES-1` (on main): pages of a company's own, also as the first of a role.
- `APPROVAL-STEPS-1` and `ASK-PERSON-1`: approvals in steps, and questions put to a person; both added by a company.
- `EXPLAIN-1`, `CHOICE-MEMORY-1`, `FIRST-GUESS-1`: added on a report or a field; nothing for everybody.

## Questions only the owner can answer
1. **May one person hold several roles in one company, with the rights added up?** It changes who can do what. I recommend yes.
2. **May "Mechanic/Driver" go from what we ship, so that a new company starts with no role but the owner's?** I recommend yes; companies that gave it keep it.
3. **May a real company hide fields from a role, set first pages and tick what a role sees, once each has had its review?** Two wait, one is opened by the
   installer; restricting an action and "by name only" are closed for good by your ruling of 23 December. I recommend opening the first three, and
   looking again at the last two, because both only take rights away. Undoing either gives rights back, so the undoing keeps its full approval.
4. **When a part is added, may the same yes give it to the people the owner ticks?** Today each needs a decision of their own. I recommend yes, with every name and right listed.
5. **May somebody who works alone approve their own change on the page where they read it, still with the passkey?** You allowed approving alone on
   20 December; this only saves the trip. I recommend yes, but not for changes to rights, money or stock.

## Handed over
SCREENS: the owner's menu, hiding a list, the full Customize page as a page. STOCK: the link "Lot and serial numbers". TRADE: the ready-made set and its 22
closed steps. FLOW: "Approval of a move" for one person. ASSIST: being told about roles before there is a second person. OWED: leak 15. BOOKS: 17 of the boxes.

## Not checked
A real installation's own switches; more than ten companies (read only); a phone; the role form with a screen reader; the assistant with a real model;
the cause of leak 17. The larger company is a test design, not a customer.
