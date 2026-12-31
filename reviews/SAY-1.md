Verdict: REVISE
Commit read: b4d65b8848466873e1370ad2843195525981d5c7 (`packet/SAY-1`, against `origin/packet/SETUP-CHECK-1`)

**For the owner**

- Most of it is true: issuing, voiding, using money, billing and goods are described as the program does them, and what is new or odd mostly says "not known".
- But six refusals are left out, and the bar was two. Of three of my designs the check says that they work, and the program refuses the same act every time.
- **Example.** A shop bills a job when it is Done, then closes the job, and issues the bill the next day. The program refuses for good; only a bill typed by hand is left. The check says "nothing found", and advises to press "Bill it" once more; that empties the bill.
- **Second.** A storekeeper may receive goods, but may not see stock movements. The check names the storekeeper as somebody who can receive them. The program refuses.
- Nothing I found books money or moves stock wrongly. The three faults of today that the record names are all true.
- The cure is small: two parts have to become "not known" or be stated, four sentences are missing.

## 1. Every act that is stated (`SAY-1/REFUSALS.md` has them one by one)

- **B1, blocking, RAN.** `holdStateIds` stands under `quiet` ("when it has to be written once more before it is issued", config-blocks-bills.ts:388). That is wrong: a line holds only while its record stands in those stages, or in the button's own where none are said (docgen-bill.ts:597), and Issue refuses outside them (open-item-capability-executor.ts:5112, "the button does not help there", :4891). Pressed: W1 and LATER, `openItem.lineSourceChanged`; the advised second press "succeeded" and left the bill without lines (`openItem.noLines`). Design: not known, unless every stage that can be reached from the button's stages holds the line; and another cure than "press once more".
- **B2, blocking, RAN.** Goods in at a cost, and READ goods back: whoever presses has to read stock movements and every arrival with a cost (document-stock-dependencies.ts:484). The tick "without seeing the cost" stands in only for goods that go out (inventory-posting-service.ts:4094). `sees` (config-blocks-goods.ts:232, :373) names neither. Pressed: the keeper `{"missing":"stockCost"}`, the owner went. Design: add those reads where `costing` is `actual`.
- **S1, RAN.** Void of money that is matched to a bank statement: `bank.entryMatched`. The record says so, the check does not. The match was written straight into its table.
- **S2, RAN.** Taking off money in another currency books a gain or loss today, so closed books refuse it: `ledger.closedBooks`. The act states no need at all. The closing day was written straight into its table.
- **S3, RAN.** A line that says an account set aside for another company: `openItemPost.lineAccountReserved`, beside four like it that are stated.
- The hand-made lists of `claude/list-money-1` (opened after mine) are of the built-in orders and bills, which no company can press; they add none.

## 2. Settings

- RAN, the check on R1 with each option written into the design, one by one (not published): `sending`, `dueTerms`, `carryIn`, `heldAs`, cost objects, marks, months, several kinds of account, a kind nobody pressed, taxes, the button's rules, one currency for all, online payment, the condition on Issue: all "not known", by name or by "an engine makes some of its moves". Silent: the stages that hold (B1).
- READ, batches 293 to 301: the start of the books is asked; months are "not known"; several currencies are one sentence on Issue, and nothing on taking off (S2) or on the bank account (part 3).

## 3. Company facts

- RAN: each of the four left untold is "not known", and left out is a fault, with its page.
- **S4, RAN, a fifth is missing.** Dollars received straight into a company's one bank account, which is in Canadian dollars: `ledger.ambiguousRole`, though the check says one account will do. With the account said: `ledger.clearingAccount: 0`. It went once an account "in between" was there. Design: money straight to the bank in another currency is "not known", or asks for that account.
- READ: lot and serial numbers have to be turned on for the company (`INVENTORY_TRACKING_SWITCH_OFF`, inventory-posting-service.ts:6585). No statement asks. A company that is "not active" cannot be: the design has one status only.

## 4. Eight designs (`SAY-1/designs.ts`; `EXPECT.md` was pushed before each check ran; `press.proof.ts`)

| Design                                                      | The check                                          | Pressed                                                 |
| ----------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------- |
| R1 jobs billed, money used                                  | nothing found                                      | 19 of 19 ways went                                      |
| R2 supplier's bills, payments, credits                      | nothing found; credits not known                   | 7 of 7 ways went                                        |
| R3 goods in at a cost, a keeper who may read movements      | goods not known, the rest nothing found            | 8 of 8 ways, and the keeper went                        |
| R4 Issue needs a yes                                        | nothing found                                      | 9 of 9 ways went; without the yes refused               |
| W1 the job is billed when closed, the line holds while open | **nothing found**                                  | refused, always (B1)                                    |
| W2 as R3, the keeper may not read movements                 | the keeper can; goods not known for another reason | keeper refused (B2)                                     |
| W3E a check of its own: what is owed is below nothing       | **nothing found**                                  | "Bill it" refused, always; the check's own way fails    |
| W4 a check of its own: payments are below nothing           | **nothing found**                                  | Issue refused, always; 2 of the check's own 6 ways fail |

- **S5, RAN.** W3E and W4: a "limit" counts as met whatever the company's own checks say. The refusal is told as a hint, the verdict is "nothing found". Design: state amounts above nothing as a condition (`holds`), or "not known" where a check of the company names that box.
- Three wrong designs of mine (W3, W3B, W3C) cannot go live, the compiler refuses them; the check named two of the three. W3 named a second fault wrongly: "every line needs a box for Amount", where the box is there.

## 5. Three faults of today: all true

- **A paper from before the books, RAN.** Void: `voidBeforeBooks`, since 29 November (0083:280). Later money: `carryInRequired`, the same rule since then under another name (0083:324, 0155:501). A person can use money that was itself issued before the books; and void or settle everything before the first day is set. Afterwards there is no door: taking over an issued paper is built in the database and offered nowhere (open-item-capability-executor.ts:1002, READ).
- **"Take goods in again", RAN.** Refused with "credited or back in stock already", though nothing is. It takes only from `stock_return_credits_due` (0348:670), where nothing stands outside the books. The drafter always makes both types and has no choice without it (supplier-return-draft.ts:240, READ). Since SUPPLIER-CREDIT-1, 22 December. A person can receive the goods on one more arrival of the same order (RAN).
- **The same delivery billed twice, RAN.** Three bills of one delivery went, one at three times the price; before a fourth a person reads only the total and the two accounts. Nothing is compared unless the stock is in the books (0181:147). Since such bills can be made, 15 December. A person can only look at the order's bills before the yes, and void the second.

**NOT CHECKED:** stock in the books; papers between own companies; several people at once; `packet/SAY-1` after this commit; the 300 worlds, the gates, the counts of the record and the packet's own tests. RAN means on PostgreSQL 16 in this sandbox, as people signed in, at the gateway.
