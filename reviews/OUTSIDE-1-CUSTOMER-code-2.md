Verdict: ACCEPT
26d2df90afa1e508b950516f8d2a98e162f4984c

The must of the first read (M1) is cured. No new must. I read only the difference from 0aa1cd1621, by git; I ran no test and measured nothing, so what ran and the times are the record's word. Everything stays closed.

## 1. Lines that name another customer
- The condition stands inside the one statement, before the hundred lines are cut: each link of a line to the customers' kind is empty or names this customer. Several links are each asked. A line that is left out is gone whole, with its linked fields.
- Where no list says whom a link names, or a link has no column to ask, no line goes out. It fails to the closed side.
- **A link added in a later release:** the links and their lists are in the signed digest of the lines, so the lines go dark until an owner signs again. The same if the right to such a list is lost.
- **The count:** the customer learns only that this record has more lines, not how many or whose. An archived line, or one of another company, does not even say that. A line that changes hands while somebody looks is seen at one moment.
- **Totals on the record (P1, not a must).** If the owner also shows a total of the record, it still holds the lines that were left out. With one such line, the customer can work out its amount, though not whose it is. It is the total of their own record and the owner chose to show it, so it does not block. But the owner should read it: add one sentence to the terms and the form, such as "A total of the record still counts the lines that are left out". Before a page opens.
- What stays as before, and as the words say: a line that names only a thing which belongs to another customer goes along with its own text; that thing's fields do not.
- The preview follows the same rule, reads on until it has a hundred that go out, and shows staff the reason. If this person may not see whom a line names, it shows no lines.

## 2. A line that is itself a customer
Right. It goes only to that customer, and its other links are asked as well. The link that makes it a line names the record it stands on. That record has already passed the question whose it is, so asking again would only hide lines that are theirs.

## 3. The place that is remembered for a transaction
- It is as the lane says. Only the check at commit uses it (`outside_access_lapsed`). Letting somebody in reads the storage document itself, and every read asks the plan of its own door. So nothing is ever shown because of this setting.
- Can a caller set it? Yes, a login of ours that writes SQL can set it in its own transaction, as it can every setting of this kind. Then the end of an access might not be stored. While the customer is archived they still read nothing. But if the customer is brought back later, the old access would live again.
- Why it does not block: no person and no company can reach that setting through the application, and a login that writes free SQL can already name itself any tenant. A forged value can only make the check look in a wrong table for one ID; it shows and changes nothing. A broken value stops only the caller's own change.
- The release is in the key, so a design that changes in the same transaction is asked anew. The record's measurement (10,000 changes, 5,000 accesses, under one second) answers the first read's question. Its design was 776 KB and not several MB, but the document is now read once, so the size matters little.

## 4. For everyone, and the controls
- For everyone the statement is the old one: lines carry no "whose" there, so both added pieces are empty text. Read by me piece by piece; the record also compared 16 statements.
- The new control takes out exactly the condition on the lines, and its test then sees another customer's line. All 23 controls in this piece's own file find their text exactly once.
- The test for `customer_session_start` says why nobody may run it and what must come first, and proves that it would see a grant. As asked.

## For the join
The migration's number and its restated functions must be made to fit the accepted join: keep `lines ? 'whose'`, `theirs`, and `more` with its second half.
