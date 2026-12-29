# BOOKS-HANDS-1: the assistant can book what a person can book

Status: DESIGN
CI tier: pull request
Branch `packet/BOOKS-HANDS-1` from `packet/AI-JOIN-1` 24ca2bebca. A company adds nothing for this: it is a repair of what the assistant is refused where a person at the same screen is not. No new button, field, list, page, migration or grant.

**RULE ZERO.** Which blocks make this: none is new. The five tools stay five. They read the operation's own binding (what kind of act it is), never a record type, page or trade. A company can build the same papers itself in Customize; the proof runs on types made up in the test.

## What is refused today, and why (read in the code)
1. **Currency** (`session.ts`, `#unsupportedValue`): a code passes only when a screen offers it as a choice. Where none does, even the word of the person does not help: the code is not in `offered`, so it is "not a currency code".
2. **Two bank accounts:** the review throws `CashAccountChoiceNeeded` with the choices in it. The page draws them; the assistant gets `ledger.ambiguousRole` and has no argument for the answer.
3. **Money on its paper:** the plan refuses any list in `arguments`. Using a payment is `{lines: [...]}`, taking it back `{applicationIds: [...]}`.
4. **Seen beside it:** a refusal of the books that a page says in words reaches the assistant as a bare code (`ledger.unbalanced`). The table of words lies in the web part.

## What is widened
**1. Currency.** Known to the program = the currency the screens start with (as today), those the books of this company hold, and those of the price lists of the design.
- Books: the balance sheet read and the read of the company's own cash and bank accounts, both there already, both under this person's own right. Whoever may read neither is told nothing by this way.
- Price lists: the design names them itself (a starting price says where its currency stands); read as a list, as this person.
- One known currency is told as the default. Several: all are told, none as the default, and the assistant asks which when nothing it read says so. Known ones need no word of the person. Any other real code (the ISO list of the import) needs the person's word in this request or a record that carries it. A made-up code is refused whoever says it.
- A company without an entry, price list or screen that says a currency has none: the assistant asks once.

**2. The account.** `arguments: {"account": "1010 Bank"}`: its number, its name or both. The host finds it among the choices of the review itself, so only an account this person is offered can be meant. None given: refused with every choice by name and how to answer; the assistant asks the person and never picks. Two of the same name: the number is asked for. An account given where nothing is to choose is refused, never dropped in silence. The card names the account. A kept plan (AI-BASE-1) is reviewed again before it runs, with the same account; another posting than was shown does not run.
- The same way for the other list a review offers: which cost ends early. Whether what a credit takes back whole is billed again stays on its page, as with a void (MONEY-ASKS-1): the page shows the lines that become due, the card does not.

**3. Lists.** One schema for each binding that has a list, in the canonical model beside the binding: the use of money and its taking back. The booking set keeps its own. Any other list or object stays refused.
- The assistant writes `{"lines": [{"target": id, "amount": "500.00"}]}`. The host mints the number of each line. Every target must be a record it looked up, of the type the binding names. Papers named twice, an amount of nothing or with too many places: refused in words before the card.
- Before the yes the host reads the money and each paper as this person: same currency, not more than is open on the paper, not more in all than is left of the money. The card shows a row for each: paper by number, open, put on it. The engine decides again under its locks, as for a person.

**4. Words.** The program that opens the session hands it the table of refusals the pages read (`refusal-words.ts`); there is one table.

## Fixed
Confirmation, rights and company are asked where they are asked today: `prepareIssueConfirmation`, the ordinary grant at the yes, the gateway's own policy. Issue and use of money stay "needs a yes". The company is always the host's. Once-only: the key of the plan's step, as before; the numbers of the lines are made at the plan, so a repeat is the same press. Nothing opens in the real sign-in. Cost: the two reads of the books and one list for each price list type, once for a session and release, only where the screens name no default or a plan names another code.

## The walk (point "the rest of the same kind")
A test drawn from the catalogue: every entry of `STEP_CATALOG` and every operation of a made-up posting type is put into one of: does it, asks a person on purpose (with the reason), cannot (with the piece it belongs to). A new act without an answer makes the test red.

## Refusals and proof
Each of bill, journal, payment from the second account and its use on two bills: planned, confirmed, carried out by the five tools; entries equal to the cent to those of a person's clicks beside it; each refused in words for a wrong value; a second company gets nothing and its accounts and papers cannot be named. Controls: an account of no choice, more than is open, a paper of another company, a changed posting after the yes, a currency nobody said.
