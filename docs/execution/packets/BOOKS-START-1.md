# BOOKS-START-1: the first day of the books

Status: BUILT (slice 1 of 4, not read by anybody yet; slices 2 to 4 are the design below, mended after its read at c9369cb254)
CI tier: pull request
Branch `packet/BOOKS-START-1` from `packet/BOOKS-PARTS-1` df6d767efb. Critical: money, rights. Merged: BOOKS-PARTS-1 at 6d55fb11a6. What is said of the code was read in it.

**A company adds this by** nothing: it is offered once, to who may set up the books, while the company has none; **sees then** what it said yes to and nothing else; **and without it** (or after "Not for me") never sees it again.

## Slice 1, as it is built
**New for the owner, nothing else:** three functions for the login `north_star_runtime` (`ready_set_read`, `ready_set_keep`, `ready_set_go`, migration `0408_ready_sets.sql`, provisional) and four tables no login may read or write. No right, role or login. All closed in the real sign-in: the pages are wired in the local app only (`readySets` is absent from `pilot-composition-root.ts`), and `declareReadySet` waits for its own review (`staff-review-kinds.ts`).
**A company makes one itself** in Customize, "New set", or by a sentence to the assistant: it picks acts, and the set asks what they need. Its design holds it (`readySets`), and it is changed and taken off there. Nothing of ours is shipped yet: "Start the books" is slice 2.
| Where | What |
|---|---|
| `ready-set-schema.ts`, `ready-set.ts` | What a set is, why one cannot be used, what its answers come to, how it goes back |
| `step-catalog.ts` `inSet` | An act says itself that it may stand in a set, what it says there, and how it is taken back. Two do: `setBooksStart`, `putAccount` |
| `ready-set-run.ts`, `ready-set-screen.ts` | The one runner and the one page, at the address `readySet` |

**Decided while building**
- **A rehearsal before the yes.** All steps are done for real in one transaction that is undone. So a refusal is known before the yes, also of a step that rests on another.
- **Done is told by the receipt** the act itself left under the one key of its step; no row of ours says it. The step is let through in the same transaction that writes it.
- **Everything an act says is compared**, not only its figures: also a changed company name stops it, and both are shown.
- **First day:** until slice 2 can take it off, it stays, and so do the accounts of the same set (must 2). That is said before the yes. An account by itself is switched off, and switched on again when the set is done anew.

**Not in slice 1, though the design names it:** the design change as step 1 of the one yes (now a set whose act stands nowhere says which one is missing); posting acts and their lines by account, side and amount (no act that posts may stand in a set yet, and one that may has to give them); rows for "Records from a file"; copying a set of ours; the mark of what the assistant filled in (its tool is slice 4). `needs` is said to the database by the program, as for file imports (0377); each act asks its own right again.

## Test it yourself
1. Customize, "New set": "Open the yard", acts "Set books start" and "Put account", offered while there are no records of a type you have none of. Publish.
2. Today offers it. Fill in half, "Save for later", close the browser, come back: it is there.
3. "Read what it does", untick one, "Yes, do all of this". Then "Take it back".

## For the reader
1. `ready_set_go`: may anything but the next step of one's own yes come through? 2. Is `needs`, said by the program, enough for `ready_set_read`? A caller that leaves a right out could read answers, never do an act. 3. `ready-set-run.ts` rehearses an act and undoes it: does any act that may stand in a set leave something outside the transaction? The two of today leave nothing.
**Next:** slice 2 waits for BOOKS-EASE-1 and FIRST-STOCK-1 (batch 290), as ordered.

## Gates
- **PostgreSQL:** `ready-set-clicks` (10 parts: offered; kept for the next day; read whole; cut off by a lost server and gone on with, two presses at once, each act once; a refusal known before the yes; taken back but not what somebody changed since; begun again; an act that says something else than agreed; a cut-off taking back put back; a second company gets nothing) and `ready-set-people` (5 parts: who lacks a right, who holds none, a second person's own yes, the walls of the database by themselves, "Not for me"). Beside them `books-parts` (all five files), `step-buttons-clicks`, `application-grants`, `merge-records`, `file-import-rights`, `migrations`, `staff-open-kinds`, `bill-first-today`: green.
- **Unit:** `declare-ready-set-customize` (form and assistant make the same set; every refusal in words) and those that walk every kind of change. **Architecture and compiler:** every file. Types, lint, `regen-shared --check`: clean. Both schema snapshots made anew from PostgreSQL.
- **Controls:** 7 red and restored (`test/evidence/BOOKS-START-1.expected-red.json`): answers without every right; a step under another's yes; an AI that says yes; what is done rewritten; other than agreed; a yes to something else; another company's set.
- **Looked at** in a browser: the offer, the form, what is read before the yes.

**Red, and not from here:** `staff-review-kinds` (part 2) wants a line for `declareEnginePart`, and `link-set-later` (part 7) one for `company-act-step.ts`: both of BOOKS-PARTS-1, cured on its newer commits, which nobody has accepted yet. `repository-hygiene` (1) and `dependency-boundaries` (3) need real docker.
**Not checked here:** `test-lock-observability`: 13 parts green, part 8 red (root may write everywhere) and then it hangs; the same at 6d55fb11a6. A real assistant, and a person who had not seen it before. The whole PostgreSQL suite was not run. The shipped record forms were not compared by picture: `step-button.ts` only hands two of its functions on.

# The design

**RULE ZERO: which blocks make this, and can a company build the same without us?** One block is widened, the ready-made set (`starters`, `starter-parts.ts`). Today it holds parts of a design. It learns to hold **questions, acts of the step catalogue, and rows for a page of "Records from a file"**, to be kept half filled, to be agreed to once and to be taken back. "Start the books" is one such set, as data. A company makes its own under "New set" in Customize (new change kind `declareReadySet`, closed in the real sign-in), or copies and changes ours. The proof is a made-up set, "Open the berth yard", with a made-up part, act and type. No engine learns of a set, and no page is made by hand.

## Looked at first
- **START-1:** I use its way of going on (rights asked anew at every step, the same key, a step under way found by its receipt, a failed step let go on by a person) and nothing of its clock.
- **MOVE-IN-BOOKS-1:** I use its transfer that changes no value, so opening stock may be counted at one place and moved later; the opening papers and stock themselves are MOVE-IN-1, IMPORT-BOOKS-1 and FIRST-STOCK-1.
- There already: Set books start, Put account, Set up stock accounting, open papers of the start day, opening count, Sales tax page, the parts. Missing: a set that asks and acts, somewhere to keep it, the typed start balances (BOOKS-IN-1 brings them), tax proposals anybody can read.

## For the owner: new functions and rights (none taken as given; all closed in the real sign-in)
| Function | Login | Reads or writes | What it asks inside | In plain words |
|---|---|---|---|---|
| `ready_set_read` | north_star_runtime | reads | a person of that company. With every right the set's acts need: all of it. With only some of them: which rights are missing and that somebody began, **no answers and no amounts**. With none: nothing | What was answered, by whom, what is done; or what you lack |
| `ready_set_keep` | same | writes | the same, and the revision that was read | Keeps the answers, or "Not for me" for this person |
| `ready_set_go` | same | writes | every right; never an AI, automation or robot | Keeps the one yes, and lets a step through only for who gave it. A step counts as done by the receipt of its act, never by our word |
| `published_start_rows` | same | reads | a signed-in person; holds no company's data | Accounts to start with and published tax rows of a place, each with address and day |

**Said anew, same callers:** `ledger_set_books_start` (see Undo). **New place that hands the ledger a person's yes:** the runner of a set, for the steps that yes covered. No new role, right, login or kind of account.
**Stored (0438):** `ready_sets` (company, set, answers, revision, state, digest of the yes, who, when) and `ready_set_steps` (step, what it was to do, receipt, outcome); append-only once agreed, row security forced, no table grant. `tax_starter_rates` gets the address of the official page and the day it was read; a row without both is never shown.

**For the owner to say yes to, beside the table:** the runner hands the books one yes for several steps, only while a person who holds each right presses. The first day may be moved or taken off while nothing but openings and their exact opposites stands there, each day at 0.00, never once stock has moved. Papers issued before the books enter them at what is still open. Taking back leaves: entries with their opposites, the empty invoice type, customers and suppliers, confirmed rates, and the stock accounts with all that must stay with them.

## What a person sees
1. **The offer.** One line on Today, in the words of the set, with "Start" and "Not for me". WHEN a set is offered is data of the set: a source of the catalogue that has no row for this company. Today names no set, and a company's own is offered the same way. Who holds only some of the rights sees the line too, with the sentence which are missing. A company that has issued papers is not offered the start until `adopt` is built (must 1), and is told why. After "Not for me" the set still stands among the ready-made sets, where anybody looks for it.
2. **Six questions, one form** (BUTTON-FORMS-1, with the lists, days and ticks of BOOKS-EASE-1). All can be left for later:
   country and province; first day (the first of this month stands there) and currency; bank accounts and cards, each a name and what it holds or owes; who owes us and whom we owe; stock, yes or no; "Do you charge sales tax?" with the number and its first day; old books: a file, or none.
3. **By talking** the assistant fills the same answers with one general tool, "answer a set", and reads the same review back. It cannot say yes: it gives the link, a person reads and presses. The questions come in its second step, so its first call grows by nothing.
4. **The proposal**, whole, on one page: parts and the page they go on; an invoice type if the company has none; every account with number, name and kind; taxes; opening papers, stock and balances with their sums; what cannot be undone. Each row can be changed or unticked. Unticking what something else needs is refused by name. What the assistant filled in is marked. "Your year begins in January" stands there, with whom to ask if that is wrong.
5. **One yes.** It is bound to a digest of all of it. Then "Step 4 of 7: accounts", and what is left to do: "Confirm the taxes".

**Accounts.** The rows of the starter for that place are shown and put in one by one by "Put account", so what is unticked never exists. A second bank gets the next free number. A card is an "Other current liability"; BANK-LINES-1 already lets such an account have statement lines. A country without rows: from the old file, or typed; none is made up.

## The steps after the yes
1 the design change, by the ordinary way of a release (a company that wants a second person's approval waits for it here) · 2 first day · 3 accounts · 4 stock accounts · 5 opening stock · 6 open papers · 7 balances of the day before.
- Each step is the act that is there, with its own right, review and single-use grant, in its own transaction (the ledger takes one opening entry in each). What each step will post is worked out before the yes, by account, side and amount, and stands in the digest. Before each write the engine's own review must say exactly that, with no line, account or warning more. If not, it stops and shows both; the person changes that step and says yes to what is left, or takes all of it back.
- **Not one transaction, and said so.** Everything that can be known before is checked before the yes. Whoever may not do one of the steps is told before it, with the name of the right.
- Cut off, a restart, two presses: a step's key comes from the set and its number; "Go on" does what is left. The right is asked again each time. A design that changes on the way: what is done stands; the rest is drawn up and asked anew.
- **Two people:** one open set for a company. The second reads "Kim began this on 4 January", reads the whole and gives an own yes to what is left: from then on the writes go by their name and rights; a save over a newer revision is refused and shows what changed.

## Tax: proposed, never charged by itself
- A proposal is a row of the program: name, rate, share claimed back, from which day, the official page, "read on 4 January 2027", "confirm with your accountant". The program calls nobody outside. No row for a place: "We have no published page for this place. Enter what your accountant gives you."
- The four rows in 0072 name a law but no page. The builder reads the official page for every province and writes address and day; a rate that is not found there gets no row.
- The one yes does **not** put a rate in the tax catalogue. It turns tax on for the invoice type and names the code. The code is not in the catalogue, so the database refuses the invoice as it does today (`tax.codeUnavailable`): no new wall. The sentence is new: "Tax A 10 % is proposed, not confirmed. Ask your accountant, then somebody who sets up accounts for all your companies presses 'Confirm proposed taxes'. Nothing was issued."
- **"Confirm proposed taxes"** is an act of the catalogue, and "Taxes not confirmed yet" a source; the set places both. The act goes through `tax_review` and `tax_confirm`, one tax after the other, with the account of each. Rates are shared by all companies of a customer: that is said, and one already confirmed there is shown with who and when. "No, we charge none": tax is not turned on, and no treatment is written anywhere.

- "Confirm proposed taxes" also enters the tax number with its first day, by its own right. The share claimed back needs a page and day of its own, or stays empty. A code confirmed already for another own company at another rate is shown before the yes and never replaced. Not answered is not "no": "Your invoices carry no tax until you answer this." Open drafts that tax will stop are counted before the yes.

## No amount twice, none missing (must 1)
- **The file wins.** With a file every amount comes from it; what was typed is only compared, and a difference is shown before the yes.
- **Without a file** I hand over the typed accounts, the sums of the papers and stock of this same proposal, and the rest on "Opening balance equity" as a row the person sees. BOOKS-IN-1 step 3 takes that form; it stands in both designs.
- **Papers issued here before the books:** dated before the first day and still open, they come in as themselves (`open_item_carry_in`, mode `adopt`). Dated on or after it, they are named with their sum, and the first day is chosen so that there are none, or they are voided and issued anew first. Until that is built the set is not offered to such a company.
- With opening amounts the first day is not later than tomorrow.

## Handed over to BOOKS-IN-1, and taken back
| I hand over | I take |
|---|---|
| company, first day, currency; the file; for its four pages the columns the person agreed to | accounts found, with a kind proposed; sums of papers and balances; refusals by row; one press that takes each back |

I call its steps 1 to 3 and, if wished, 4 (history), each callable by itself. Typed balances go through the same step 3 as rows. I read no file and post no balance myself. Without a file the rest stands on "Opening balance equity", and it is said that the accountant divides it.

## Undo
- **"Take back the start"**, one yes, last step first: balances and papers by their exact opposite, the opening count by its reversal, accounts out of use, parts off. Possible until the first entry that the start did not make; then: "Invoice INV-1 of 4 January is in the books. From now on each thing is changed by its own button."
- **First day and accounts go together (must 2).** The undo takes the first day off, and then the accounts go out of use: the company issues again as before. Once stock accounts are chosen the first day has to stay, and all accounts of the start stay in use with it; that is said before the first yes.
- Each step of the undo asks again under the lock of the company's row. An entry of the company in between: it stops, says which, and offers to put back what it had taken back. It takes out only what the start made and nobody changed since; the rest stays, by name.
- **The first day may move or go** when, under that lock, every entry is of the opening kind, every single day comes to 0.00 for each account and currency, nothing is closed and no bank statement is started. Never once a stock movement exists.
- **What stays, said before the first yes:** the entries and their opposites, the invoice type (empty), confirmed rates, and the two stock accounts, which can never be changed. Stock is therefore not ticked by itself.

## Figures the tests are held to (invented rates: A 10 %, B 4 %)
| | |
|---|---|
| Start | Bank 5,000.00; card owes 320.00; customers 1,200.00 and 300.00; supplier 450.00; stock 10 at 12.50 = 125.00. Assets 6,625.00, debts 770.00, opening equity 5,855.00 |
| First invoice | 99.99, A 10.00, B 4.00: 113.99; refused before the taxes are confirmed; receivable then 1,613.99 |
| First bank line | statement 5,000.00 to 4,995.50, fee 4.50 booked: bank 4,995.50 |

**Done when** (`books-start-clicks`, `books-start-talk`): from nothing to there by clicking, and once more with a scripted model; all entries equal but for their IDs. The hour is measured by the clicks and the waiting; a person the owner names does it once. From a file: every account equals the old list to the cent. Also: left on one day and gone on with the next; taken back, another first day, started again; "Not for me"; a second company sees nothing; the made-up set.
**Controls:** a yes to other figures; a step twice; an AI that says yes; another company's set; a tax charged unconfirmed; an undo after the first own entry; a first day moved while an entry stands.

## Slices, and what each waits for
1 the set that asks, is kept, acts and is taken back, on the made-up set (BOOKS-PARTS-1); acts that may stand in a set say so themselves in the catalogue, with how they are taken back, and are the first day and the account · 2 "Start the books" without a file, and the taxes (BOOKS-EASE-1; FIRST-STOCK-1 with the owner's yes, else no stock question) · 3 old books and typed balances (BOOKS-IN-1 part 2) · 4 the talk (AI-JOIN-1).
**Left out:** several currencies, filing tax, history before the year, a set across several companies.
