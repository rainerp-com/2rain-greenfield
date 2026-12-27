Verdict: ACCEPT
815bfd2cfd18c90d2157b3f89cfc0bfef77e3f8d

Second read, 27 December: the cures only, 203685704..815bfd2cf. Read, not run. Both blocking points are cured. Tick B (due costs and bank match) may join batch 281. **One thing is owed before the join: the record was not changed and still describes the removed page** (last section).

**1. The hand-made page is gone.** Page, button, address, gateway, both SQL functions that served only it, and its entry in the list of allowed pages are out; `app-server.ts` is again as on the base. Nothing in `apps` or `packages` names them.
- *Tick A is offered nowhere.* It is not in the list Customize draws from, not in the assistant's text, in no starter, and `staff open-kinds` knows no name for it. Sent all the same, `RoleChoicesSchema` refuses it, so no design can carry it. In the sign-in's database it still waits for `rolePartiesAdd`, which nothing can open.
- *Its wall stands and is tested as before.* The tests now press through the gateway instead of the page: adding, fields, kinds, the other company, the address, the email field, two connections, taken off. The tests of the page itself (same name, number taken, choice of company) went with it and belong to ROLE-SHARED-2.
- *Controls:* 22. The 20 old ones still remove the same lines; four of them now name the new test names, the new answer or one more test they turn red. Two are new, one for each cure. I checked all 22: each text to change stands exactly once in its file, and each test it names exists.

**2. Nothing due: cured in the database.** `'spreads'` is empty for who gets through by the tick alone; the owner reads it as before. Tested both ways: after January's 120.00 Priya gets 0 bills and Nora 1; with a cost that begins in 2098 Priya reads "No month is due to be booked now" and no 1440, on the real page. The hint how to end a cost early is gone for her too.

**3. Joining notes.** Still true: 0365 and 0375 are the texts to add to, the provisional numbers, the import, ROLE-LINE-1, SOLE-GIVER-1, `party_of_one_company`. Changed by the cure:
- CLOSED-WORDS-1 asks only `prepares_month`; nobody can hold `adds_parties`.
- Keep the row `rolePartiesAdd` in 0375's text and the `adds_parties` row in 0365's: the first keeps tick A shut in the database, the tests of the wall need the second.
- Do not add `addParties` to `ROLE_CHOICES`, `ROLE_CHOICE_ORDER` or `STAFF_PARTS_OPENABLE` while merging the lists of the other role pieces.

**Owed in the record before the join (words only, no new read):** it still lists `role-party-press.ts` and `?roleContact=`, says "closed under two names", counts 20 controls, tells the installer to open `rolePartiesAdd` (that command is now refused) and the owner to add Ruben Oak on the page. It does not say why tick A is closed, nor what ran on this head.

**For ROLE-SHARED-2:** `askRolePress` in the general writer still looks for `party_role_kind`, and the gateway for `addParties` by name. Nobody can reach either today; they go when the ordinary form is pressed by a tick.

---

# First read, 203685704: REVISE (kept as it was)

Verdict: REVISE
203685704961e55e18615ba9217707e969cf70bd

Read only, against the design read (e0ee20fb6), the owner's yes of 26 December and RULE ZERO. Nothing was run by me. **The wall is right: I found no way by which either tick reaches a press, a field or a company beyond the owner's words.** Two things stop it: the contact page is made by hand (point 1), and one list shows a role cost figures it was not given (point 2, one line of SQL). Tick B can go into batch 281 with point 2 cured; tick A can follow.

## Blocking
**1. RULE ZERO: "Add customer or supplier" and "Correct contact" are a hand-made page.**
`apps/web/src/role-party-press.ts` writes the form itself: Number, Name, "Contact (phone, contact person)", Customer/Supplier, seven address boxes, with their words, limits and order. It has its own address (`?roleContact=`, `app-server.ts` 1603), a button pushed into the finished contacts page as text (`withPartyPress`, `surface-runtime.ts` 21536), its own line in the list of allowed pages (`surface-runtime-seam.ts` 664), and a wire that serves this one page (`rolePartyPress`, `postgres-provider/src/role-party-press.ts`).
- *Could a company make, rename and rearrange this in Customize? No.* Scene: a hire firm calls its contacts "Clients", its number "Account no.", and adds "Region", which by a rule of its own every client must have. The owner sees that form. Priya sees ours: "Number", no Region. The rule refuses the write; `pressRefusal` knows three answers and a rule's refusal is none of them, so it is thrown on: no sentence that names Region, and no place to enter it (read in the code, not run).
- *The wire.* `askRolePress` in the general writer looks for `party_role_kind`; the gateway asks for `addParties` by name; `CONTACT_PRESSES` puts its names together from "party" and "create" so that the check on named operations does not see them (the record says so openly). That passes the check; it is not what the rule means.
- *Does the exemption hold?* Its last section spares work "already accepted (batches 277 to 281)" and asks that each such page be named as debt. This piece was not accepted when the rule came, and the record neither names the page as debt nor answers the one-line test. Only the owner can make an exception. My own design read accepted the piece without objecting to this page; it was written before this rule was applied here, and I correct it now.
- *Cure, in general parts.* (a) The contact's ORDINARY forms, as the company designed them, go by a tick: the form asks "for which company", sends `issueTickPress` when `previewTickEligibility` says yes (what `tickCompanyOf` already does for the company's own page), and leaves out what `pressTickAllows` refuses. (b) "For which company?" and "this name is there already" become parts of every form of a record all companies share. (c) The writer hands the press, whole, to the database's question, without knowing one of its fields. (d) If the design requires a field the tick may not write, the form says so before anybody types. (e) Proof on a made-up shared record type, or in the record why the owner's yes names contacts only.
- *What may stay.* The closed list of what the tick opens, `role_party_press` and `party_of_one_company`: they say who may do what, and that stands above RULE ZERO.
- *Smallest step now.* Take the page, its button, its address and its gateway out; leave tick A off the role form and unopenable in the sign-in; keep the wall and its tests at the gateway and the database. Tick B uses the company's own page and Tasks and adds no page.

**2. Nothing due: the role is shown every spread cost.** `ledger_recognition_review` (0353, `'spreads'`) is not narrowed for the tick. Scene: Priya books January's 120.00 and presses "Recognize revenue" again. Nothing is due, so `ledger-capability-executor.ts` 1077 answers with the choice "end a cost early": the insurance with CAD 1320.00 left, 11 months, the last 2026-12, and every other spread bill of the company, also ones that begin later. Her tick says she sees "the amounts and accounts of the costs it books" and "does not end a cost early". The press behind it is refused; the figures are already shown. After any booking the review also tells her how to end a cost early.
- *Cure:* `'spreads'` is `[]` when `role_press_only('prepareMonth', ...)`. She then reads "nothing is due". Test: her second press after January, and a bill whose months begin later.

## Traced and right
- **Every door.** Policy still says DENY; only the outermost press with `issueTickPress` counts. Every press inside another, a follower, a linked step, the import, the assistant and the API get an invocation of their own without it (all issue sites in the gateway read). `previewTaskEligibility` never honours a tick, so no import page or other button is offered. A workflow is refused by its ceiling, robots and AI employees by `role_press_held`.
- **Company separation.** The company comes from the invocation, stands in the digest of the yes and is kept with the press; a posted `legalEntityId` is refused; the mark must be held in exactly that company, in the policy and again in the database.
- **Contacts.** Credit limit, hold, currency, terms, tax code, number on a correction, own fields (a bank account among them), own links, Worker, Salesperson, archive: refused at the gateway and in SQL. A later address or kind is a correction. One that another company uses is refused under the merge lock and the row lock; I compared the list of platform tables with `merge-points-at` and the schema picture: what is not in it hangs on a record that is asked. The email address is filled once.
- **Bank.** All callers of `bank_apply_head` read: only statement and match pass. Own matches only, no line with a posted fee, every line asked before the first changes. A statement cannot replace an open one.
- **Month.** `ends` and a single row of revenue are refused by row, under the locks, in the run and in the review; the last run is left out if it had revenue. Closing, journals, accounts and taking back are not reached.
- **A role that may not read costs** sees in a due run: bill number, month, amount, account. That is the owner's yes itself and the tick says it. Only point 2 goes further.
- **Taken away between showing and pressing:** refused in both, asked under the policy lock; tested.
- **Restated SQL:** all seven functions compared line by line with their last texts at 4b057c004: only the named additions.
- **For everybody else** nothing narrows: `role_press_only` lets through who holds the engine's right and reads every company.

## Tests and controls
24 PostgreSQL parts and 7 unit tests name every refusal on the coordinator's list. The 20 controls each take away one real refusal and must fail for its own reason. Owed: point 2's test; a mixed run through the real page (now a stored role is altered by hand in the test).

## What the record says did not run
The whole matrix, `check:reachability`, `check:language-coverage`. The 25 neighbour files ran before the last two code commits; 27 older controls ran by the lane's own script, 17 of them before the last code commit. Said honestly; the join's full run must cover them. No reason to block.

## Joining batch 281
- `staff_choice_grants`: add the two rows to 0365's text; `staff_part_waits`: to 0375's. Never the other way. Likewise `ticksOffered`, `ROLE_TICK_PARTS`. Migration 0353 and reader 261 are provisional.
- Both ticks and ROLE-SEND-1's on one role: she cannot correct the address emails go to. One joined test.
- CLOSED-WORDS-1: menu and "not yours" page ask `prepares_month` for the company's page (and `adds_parties` once tick A comes).
- IMPORT-FILE-1: no page, no direct post, no taking back for a holder of only these ticks. ROLE-LINE-1: the ticks open no linked reads.
- A new table of 281 that names a contact by its id (ASSET-LINES-1, BILL-ACCOUNT-1, READ-LINK-90-1) joins the list in `party_of_one_company`.
- SOLE-GIVER-1: "Correct job time" with either tick stays refused for oneself.

## Filed
- The Task is called "Recognize revenue" although it books costs; the company can rename it.
- A statement she brought in wrongly can only be discarded by the owner; the tick's words could say so.
