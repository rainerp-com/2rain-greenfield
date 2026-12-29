Verdict: REVISE
c7702e00fde97a041e6035cc6b845ab91eb41148

Read with git only, against the code it names; nothing was run. The base is right and rule zero is met: one more source in "What a field starts as", for any field of any type and line, no second way and no second store. Building goes on with the cures below. Put them into the design; the code read checks them, no second design read.

## Musts
1. **Who chose is not known the way the design thinks.** It says the words beside a field tell whether somebody looked at a proposal. Today's code (`startFromPlaces`) breaks that both ways:
   - A value that is sent and equals what the rule finds gets the words of the rule. A proposal a person read and saved would then stand as "Proposed" and never count; nor would the same choice typed by hand.
   - Any other value that is sent gets "Chosen by a person", also when the AI or a timed step wrote it. The AI's own guess becomes the newest choice and wins over a person's correction.

   Cure: three cases, each with words of its own, and the writer taken from the change document (person, AI, automation), not from the words.
   - *Chosen*: a person gave another value than the proposal, or there was none. It counts and can be the newest.
   - *Confirmed*: a person saved the proposal, or typed the same. It counts in "how often", but does not become the newest. Else somebody who sees only their own records is proposed an old choice, saves it, and undoes for everybody a correction they could not see.
   - *Filled in*: by the program, the AI or a timed step, with no yes of a person to it. It does not count until a person says yes to it. What came from a linked record is no choice either.

   Tests: two records, one confirmed, then "3 times"; the AI writes another account after a correction, and the correction is still proposed; a person kept to their own confirms an old one, and a colleague still gets the correction.
2. **The stored words give a hint.** "Proposed: chosen before when “Supplier” was the same" stays on the record. A person who may open this record but not the older ones reads there that an older one with this supplier exists. Cure: store words that are the same whether it came from older records or not ("Filled in by the program, not checked yet"). "Chosen before", the count, the day and the name are worked out at reading, for a person who passes the same question as at the press.
3. **The fact is the wrong door for other engines, and it can tell.** A fact is a yes or no about a saved record, decided with the server's own reads. A move that waits for "chosen before at least 3 times" would tell a person by its refusal what is in records they may not open. And it does not give what the engines need: a bank line or a bill that has just come is no record with the field filled in, and they need the value. Also, an account is "only suggested", so outside the form it stays empty, and BILL-IN-1 would get nothing.

   Cure: one function on the server: type, field, the "same" values, company, and the rights of whoever asks. It answers a proposal (value, times, last) or "nothing", writes nothing, and answers for "only suggested" fields too, marked as such. There is no way to call it without somebody's rights; a run without a person has those of its own role, and what it proposes is shown only to who may read the source. Leave the fact out now; BANK-RULES-1 brings it if it still needs a yes or no.

## Shoulds
1. **A press with many lines.** The question is asked while the record is being written, and others may wait. A file of 500 lines with a text as "same" is 500 times 34 ms, 17 seconds. Ask each different question once in a press, and all questions of one field in one read. Measure 500 lines by a file and by a button.
2. **No right, and a next place.** Say that the search goes on to the next place exactly as for "nothing". Today a place that is not shown stops the search; the difference would be the hint.
3. **More than 2,000.** The 5,000 newest changes are those of all companies and of any field. A busy second company, or many edits of remarks, pushes a living habit out, and the proposal disappears without a reason anybody can see. Count only this company's records and changes of this field towards the 5,000, with a higher ceiling on what is walked; the list says "not proposed: too long ago".
4. **Order of two choices.** The change documents have `stored_order`. Use it after the time, before the record ID: the rows of one file then keep their order.
5. **"By whom"** goes by the naming rule of the record's History, which does not give the name of somebody of another company. Needed for types all companies share.
6. **Forget.** Say on the page what is proposed next ("Then 6010 is proposed"). The fingerprint holds the field, the names of the "same" fields and their values in one spelling ("12.0" is "12.00", capitals and spaces as in the comparison), or a forgotten choice comes back.
7. **The list** needs a way in by one "same" value. A company with more than 5,000 pairs is refused, and could then neither see nor forget anything. Its cost on 200,000 records is not measured; do that too.
8. **Bank text.** The memory sees only what stands on a record. For "text has RENT" the record made from a line must keep the line's text in a field. Write that down for BANK-RULES-1.

## Answers to its questions
1. Yes, fill in a harmless field outside the form, with the words of must 2 and not counted (must 1).
2. Yes, the index is worth it, and now: on a large table it is harder later. Say what it adds to a write, as every company pays it, also without this part.
3. Yes, the newest wins, by must 1: the newest that a person *chose*.
4. Not quite. Also: may read the type, the field and every "same" field, may change this field, in this company, and is not kept to their own records. All of it asked again at the yes.

## What holds as designed
Drafts count; archived do not; an empty "same" gives no proposal; a retired choice is passed over; a changed record counts with what it says now; stages a company names do not count; the company in every statement; own records inside the statement; forgetting writes a row and touches no record; opening a form costs nothing more. The reading of change documents needs no new right: the same login reads them today, also from inside a write.

## Too big?
No. Only the fact waits (must 3). If time runs short, the list with "forget" can follow as a second step: the proposal works without it, and a correction already changes it.
