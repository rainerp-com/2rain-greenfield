Verdict: ACCEPT
4789962d65044f3f0d231da04b68621fee0f9ac8

Second read: only the difference 178dbe5ade..4789962d65 (speed, and the five points of the first read). Read with git alone; I ran nothing, and the times are the lane's own. Nothing blocks. No new right, grant, role or migration.

## 1. Rights read once
- The lock is real. The epoch row is held with a shared lock to the end of the transaction, and every change of a membership, role or grant must update that row in its own transaction. So a right taken away during a press waits, and the whole press counts by the rights it began with. Taken away before the press, it is refused.
- The lock is taken by the host between two lines, so a line that is undone does not let it go. The rights live with that one transaction and that one person; the reader checks the identity again.
- Only the list of grants is read once. Each line is still decided by itself from it: company, role, hidden fields, own records. It is the same rule that page reads use already. An AI employee, scheduled work and a workflow's ceiling still ask the database every time.
- The source lines are read in one snapshot. If rights moved meanwhile, all is read again.

## 2. The yes compared in its own write
- What was written is made into the same review inside the transaction, and kept only if the writer's mark and all that the page said are the same. Else all is undone and the new review comes.
- What the page sends back only says which values to leave to the setup. The mark is made with a key of the host, so a changed answer cannot pass; an unreadable one makes the yes look for itself. It fits in what a page may post.
- By hand: (a) a price goes from 2.00 to 2.50 after the review: refused as changed. (b) A line's quantity is changed: the same. (c) An optional linked record is archived: the sentence on the page differs, so changed; a required one is refused in words by line. (d) Only the name of the customer changes: changed. (e) Two presses of one form: the second finds what the key made and is told of it; one copy.

## 3. Each line as by hand
- Each line still goes through its own ordinary create: required fields, rules, calculated fields, history and followers are as before. Rules over all lines are asked once at the end, as at the first read.
- Prices are not worked out once for all. By hand: 5 and 50 pieces of one item, where the list has a step at 10, take two prices, since each create asks with its own quantity, customer and currency.
- Once for all lines are only the grants, the design's own catalogue, each linked record opened, and names. None of them differs by line.
- Where the setup has no price today, the old one is given back and one more look is made; that is said on the page as before.

## 4. Others who use the writer
- Without the new "anew" and without the new comparison, the writer takes its former way, and its keys and marks come out the same. The assistant only gains the quicker rights.
- File import, bulk changes and "Fill lines" do not go through this writer and never hold the rights, so their decisions are taken as before.
- The look for differences now makes only the lines it asks about. If a rule over the lines refuses that smaller set, each line is tried by itself, so no difference is lost.

## 5. Whom the lock stops
- Not other people's ordinary work: they take the same shared lock beside it.
- For up to about nine seconds wait: whoever changes roles or people, and whoever makes a numbered record of the same number series. The review takes the same locks as the yes. Both were so before, for longer.

## 6. The five points
All done: built-in posted papers are not offered, with the reason in words and found by the condition of their own create, not by name; the two sentences of the record are true now; a price left to the setup shows no old list; 500 lines are far from the limit.

## Small, does not block
- The gates of the neighbours, the production build and the architecture folder were not run again on this code. The change in the policy reader sits under every write, so the batch's full run is needed for it.
- A file import waits only one second for a lock, so its rows of the same number series may be told to try again during a large copy. The record could say so under Limits.
