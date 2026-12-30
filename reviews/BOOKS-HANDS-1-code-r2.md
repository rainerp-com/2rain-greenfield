Verdict: REVISE
77ebf94735c9d8b7c0192f5bf4564c73914d3876

Difference read with git only, 5764d9eae3 to this head: the two musts, the should, and what they touch. M1 is cured. M2 is cured in its build, with two gaps left through which an account nobody named is still booked without a yes. Both are a few lines; I need to see only those lines again.

## M1, the limits hear of the lines: cured
`#factsOf` tells the limits the type the step writes beside the money it acts on. It is the one place that a plan, a kept chat and the check right before the deed all go through. The test holds "never" and "asks first", for all steps and for the named one, putting on and taking off, kept chat or not, and that a limit on something else stays silent. The control takes the line out and turns red for that reason.

## M2, an account nobody named: one must left
What is right: a proposed account stands on the card with number and name and waits in a kept chat, for an AI employee whose owner lets it do everything, and in a chat with cards. Nothing is booked before the yes; the yes books it there. The person's words go before a record. Said for one payment is not said for the next request. The record, the head of the file and the claim of the control say what is true now.

**The must: two ways round it.**

**a. "from the bank statement" is heard as "from the bank".** (`saidIn` in `review-asks.ts`) After the name only a word with a capital letter stops it. "Book what is missing from the bank statement", "Pay it with the bank fee", "use the bank line of Tuesday": each names the account called "Bank". If the statement is that of the US bank and the assistant proposes 1010, it is booked on 1010 at once in a kept chat. For a bookkeeper that is an everyday sentence. The list in the test has no such case.
*Cure:* after the name comes the end, a punctuation mark, the word "account", or one of a short list of joining words ("today", "please", "and", "on", "for", "to"). Any other word means that something else is named, and the card asks. Too narrow costs one card, too wide costs a wrong booking. *Test:* the three sentences above, and the ones that stand there now.

**b. After 50 records the assistant's own word counts as a record.** (`#recorded` in `session.ts`) What it wrote itself says nothing, but that is looked up in `#touched`, which keeps the last 50 records only. "Pay these 60 bills", in a company whose payments have a field "Account": the assistant writes 60 drafts and fills in 1010. The mark of the first ten is gone, and those ten are booked without a question. What a job over many records wrote is not marked at all.
*Cure:* the ids that this chat wrote are kept in a set of their own, without a bound, handed on after a restart as the others are; what a job of this chat wrote counts as written. *Test:* one draft with its account filled in by the assistant, 50 other records read, then the plan still waits.

## The should: cured
What a paper comes from goes before the only currency the company knows. Tested with an order in USD in a company with CAD alone; the control turns red for it.

## Shoulds
1. **A number in a linked record may be somebody else's.** Every field whose name ends in "account", "account_code" or "account_number" is read, also on the supplier. Our customer number there may be 1010 too. On a linked record take the name or number and name together; a bare number only on the paper itself.
2. A record that another chat of the assistant wrote counts as a record. The record says so. It is fair for now; the history knows who wrote a field, so it can be closed there later.

## On AI-JOIN-1
It does **not hold 293d33724d yet**: the common point is f97f08017a. The three commits since then change six files (`page-part-answers.ts`, the record of AI-JOIN-1, two test helpers, two tests). BOOKS-HANDS-1 changes none of these six, so the merge has no conflict, and I see nothing in them that the cures lean on.

## Not read
The unchanged parts of the packet, read at 5764d9eae3. The six files of AI-JOIN-1 by name only, not their content. Nothing was run; that (a) is heard so follows from reading the pattern.
