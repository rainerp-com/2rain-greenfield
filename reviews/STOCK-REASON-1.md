Verdict: ACCEPT
3562d9b8f2ef1a05b7a63fcdcfc939f8c534d561

For the owner: I found no way to get a wrong number, a wrong cent or a right nobody gave. A company is asked why, or not, as its owner says, and no other company notices.
The two buttons do what the page of a stock document does today, for the same people, with fewer boxes. They take no goods that are booked.
Know this before you add them: once "Add" and "Take off" stand on a page, nobody can take them off again in the real sign-in yet. Without the right to correct stock a person does not see them.
One old page still sends people the wrong way: moving goods without a Reason says "give the code to an administrator" (S1).

**opening: yes** (the commit 1c0ab200f, `0499`, alone).

## Musts
None.

## Shoulds
- **S1. A transfer without a reason is a dead end in words** (older than this work). RAN in the real sign-in: Reason is not marked; the yes answers "a reason this application cannot yet present in plain language. Give the refusal code to an administrator", `INVENTORY_TRANSFER_REASON_REQUIRED`. A count outside the books says "Say why the count differs." and names no box, while the empty one is Narrative (READ). The record names the unmarked boxes, not these answers. Cure: two lines in `refusal-words.ts`, like the new one for corrections. Red today: `refusalWords` of the transfer code is null.
- **S2. "It can be turned back"** (record, line 5) is true of the name, not of a button that is live. RAN: after `close-kinds` the button still stands and no new one is admitted. The record says further down that it cannot be taken off. Cure: say it in line 5.
- **S3. The yes to switching off says "The number is enough".** On the page of a stock document a Reason is still wanted (RAN). The settings page says so, the page with the yes does not; while the buttons are not opened that page is the only way. Cure: repeat that one sentence there.
- **S4. "A new company does not ask"** (settings page) will not hold for a second company after the join: `packet/COMPANY-2` (`0472`) copies the setting of the first (READ). Cure: there, "begins as your first company did".
- **S5.** A reason no list offers, sent by hand ("NO_SUCH"), is taken where reasons are asked; the review shows it as it is (RAN). Cure: refuse what is not in the list.

## 1. M1 and S1 to S4 of the first read: cured
- M1, RAN over HTTP: the review has Reason, Day, Company and State, and What happened where asked. Reason and words sent unasked, with the form and with the yes, are not on the paper. Switched on or off between review and yes: "Something changed", nothing written. `stock-add` 26 and `stock-add-books` 10 passed, 0 failed.
- S2, S3, S4: RAN in `stock-add`. S1: `company-rule` is green. Eight unit files and two of architecture that name what is touched: 298 passed, 0 failed (RAN).
## 2. The worst the two buttons could do
- RAN: three times 0.1 in and 0.3 off is 0; 0, minus, 1e3, 19 decimals and 38 digits are refused in words. In the books three at 0.333333 stand at 1.00, then 0.67, 0.33, 0.00.
- RAN: 10 there, 8 booked for an order: 3 refused by button and by page, 2 go. Goods of one company are not taken for another. A closed month: refused before the yes, and at the yes when it closed between. A cost that still waits for the books (the kernel's refusal forced): said, nothing written.
- RAN, real sign-in, nothing opened: a colleague who is no owner puts in 5 by the page. So the people are the same. After the opening, without the right to make the paper, to make its line or to post, there is no button, and pressing by its name is refused (403).
- RAN in the lane's tests, READ again: lots and serial numbers, a place in quarantine, two at once, an amount that wants an approval.
- READ: robot, assistant, workflow, own code and outside programs have no way in (`notAStep`, no `byAssistant`). RAN: 18 pages can have the button, none is a list. A place offered elsewhere: NOT CHECKED.
## 3. The switch
- RAN: two customers in one database whose companies have the same ID: one switches, the other stays; its owner sees nothing of it; both start again as they chose. Five companies: one alone changes.
- RAN: four yeses at once by two owners: one change, one row. 48 tries by four people against 185 turns of the switch: what stands is what was done, nobody hung, no row twice.
- RAN: a draft saved before the company asked is refused, edited and posted; it is not stuck. An act prepared by a program: NOT CHECKED.
- RAN: no other way to the setting for the pages' login; a colleague reads whether it asks, no names; a stranger nothing. Start, upgrade, back: the lane's test, 0 failed; every other setting is still compared.
- READ: an open count has its own setting (`stock-count-route.ts:493`). Who was asked stays so: `0498` writes no row.
- The missing "why" is said when one switches off (RAN). A new company is told only on the settings page; nobody tells it at the start.
## 4. The opening alone
- RAN in the database, both names opened: refused are a field beside it, a set in a set, the act as a list, another act under its name, a second target, a second act within, another kind; and every other act of the product page. The assistant may propose the button too, as with "Set the time zone"; two people still say yes.
- RULE ZERO (READ): no page or type is named; the buttons come from the catalogue.
- At the join: `packet/OPEN-FOUR-1` writes `staff_act_opened` whole as well, in a file also numbered 0498. The later one needs all six names, or these two close again.
## 5. Runs (PostgreSQL 16, Node 22.24.0, not the pinned 22.22.2)
- The lane's six files: 0 failed. Its four controls: red for their own reason and restored.  My own six files are beside this.
- NOT CHECKED: a full run, both type checks, the pages by eye, a company's own warning on a stock document, the switch against a go-live in the same moment.
