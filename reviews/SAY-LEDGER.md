Verdict: REVISE
Commit read: d04675b54817925808fd960d248c2fbc5cb5124a (`packet/SAY-LEDGER`, against b4d65b8848)

- **For the owner.** The part about a company's own booking rule is good: what it needs, who may press it and what it holds is told as the program does it.
- Of the bank, the journal and things that are kept, refusals are left out in five acts. The bar was two.
- **Example.** A journal is matched with a line of the bank. "Turn back this journal" is then refused until the match is undone. The check lists that act as possible and does not mention it.
- One of my four designs can never book, and the check says "nothing found" of it.
- Nothing I found books money wrongly. The cure is small: five sentences, and a tool that SAY-1-CURE has already.

## 1. The habits of the elder brother

- **Quiet, READ.** All four entries in the two files hold; none hides a refusal.
- **Who reads, RAN.** Whoever books for a job has to be able to read jobs: stated, and true (W2). It is a little too strict: without a job on the record the same person may book, and the check says they cannot. The safe side; no cure asked.
- **A limit beside a check of its own: S1, RAN (W1).** Every `limit` in both files counts as met whatever the company's own checks say. The refusal is a hint, the verdict "nothing found", and the check's own way fails at "Give it". Cure: `keptTo` of `packet/SAY-1` (b9150dfd0) on each limit that names a box; for the amount of a line too, which names none today (config-blocks-ledger.ts:346).

## 2. Six acts (I had seen the packet's record before I read the engine; my list was pushed before the check ran)

A rule books: nothing left out but S1. A rule is taken back, and what it holds: nothing; that a line cannot be brought back meanwhile is said in other words (RAN; I had expected a gap). The other four, and the wear of a month beside them:

- **B1, blocking, RAN. A journal is turned back** (`turnBack`, config-blocks-books.ts:994). The entry passes the guards on `ledger_entries`, and none is stated: `bank.entryMatched` (0465, `bank_receipt_void_guard`), `bank.entryFinished` for a day within a finished bank month, `fixedAsset.sourceCapitalized` where its cost stands in the register (0344). READ: `fixedAsset.sourceDisposed`, `taxReturn.filedEntry` (0455), `stockCost.sourceInUse` (0348). The same guards are stated for a rule that is taken back, so the words are there.
- **B2, blocking, RAN. A bank fee or interest is booked** (`bank_line_post`, :471). A line dated before the first day of the books: `ledger.beforeBooksStart`. The statement itself is taken without a word, so its line cannot be booked from there; and once a statement is there the first day cannot move (`ledger.booksStartUsed`, READ). Cure: say it here, and as a hint at "Bring in a bank statement".
- **B3, blocking, RAN. An account that was switched off since**, on its own page, in three acts:
  - Money goes to the bank, and the account where it waits is off: `ledger.accountInactive`. Only the bank account is stated.
  - A thing is put in use: `fixedAsset.accountRefused`. Only that accounts were chosen is stated.
  - The wear of a month: `fixedAsset.runIncomplete … (fixedAsset.accountRefused)`. Neither code is stated.
- All of these are silent by name too: in no "not known" of their type. The types do read "not known", for other reasons; the acts themselves have no finding and stand among those that can be done (RAN, `check.mts`).

## 3. Settings

- RAN, on R1 and R2, the check alone: a rule without a way back is a fault, by name; one that ended and one with a balance hold; one that books for a shop is "not known", by name. READ: an amount that is worked out, and an engine in the same action, are "not known" (`gapOf`); so are a job, a shop and a tax on the lines of a journal; of the three parts of `monthlyBooks` one is stated and two do nothing any more. No silent setting found.

## 4. Four designs (`designs.ts`; `EXPECT.md` was pushed first; `press.proof.ts`, where a red test is the finding)

| Design                                                            | The check                                               | Pressed                                                 |
| ----------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------- |
| R1 money put down for a repair, in the till                       | nothing found                                           | 2 of 2 ways went                                        |
| R2 costs line by line; hours for a job, booked by a role          | nothing found                                           | 6 of 6 ways went, and the role's own press              |
| W1 money given back, typed with a minus by a check of the company | **nothing found**                                       | "Give it" refused, always: `postingRule.negativeAmount` |
| W2 as the hours of R2, the role may not read jobs                 | nothing found; the role is not among those who can book | refused with a job named; went without one              |

## 5. When `RULE-ACCOUNT-1` lands (its branch is not there yet; from its order, READ)

- `namedAccount`: becomes the account a paper asks for (`accountFor`), with its page and right; "no page of this application names one" goes.
- `postingRule.roleUnmapped`: "named, or the only one in use". A new need beside it: two in use and none named, by the code that lands.
- `ledger.accountInactive`: only of an account that is named; the only one switched off is then "none there".
- The act that names an account gets a statement of its own, or is "not known"; today it has no operation.
- "Add or change an account": a second one of a kind stops every rule that named none. A hint there.
- The helper `bookkeeping()`, the test that looks for "no page … names one", and fault 1 of the record. What takes a booking back stays: it uses the accounts it was booked on.

**NOT CHECKED:** other currencies, stock in the books, a journal that repeats, a payout; whether somebody who may not read the accounts can still choose one on the page; the packet's gates, counts and 300 worlds. Of its eleven worlds I ran one (green). RAN means at the gateway on PostgreSQL 16 in this sandbox, or the check itself where I say so.
