Verdict: REVISE
5803ddd0a695928659f900c127e4013a07317d85

Read with git only, nothing run: the design; the brief; in the code 0150, 0412, 0413, `connector-transport.ts`, `connector-secrets.ts`, `notice-source.ts`; the records of BANK-LINES-1 and BANK-MATCH-1; how packet/MAIL-1 ties a login to a kind of key (its 0403 and 0404). All examples are invented.

**The shape is right and stays:** a general "a connection brings rows" with takers beside it, pending rows that never become lines, a ticket for each asking, no transaction open during the call, one login that opens one kind of key, a file's line never changed from outside, a person for all that cannot be told. Rule zero holds: no service, bank or country is named, and the second source is no money. Eight things are missing. Each cure is small. With them both slices may be built; no second design read is needed, the code read looks for each by its number.

## Musts

**1. A row can lose its line, and nobody hears of it.** The design ties a settled row to a line that came by a file (section 3.2). Then the file is taken back, or the reconciliation it was typed for is discarded, or a later file says of a line "gone" or "changed". The line goes (`bank_withdraw`, `bank_keep`). The row is known and unchanged, so no fetch brings it again. The balance does not show it either: section 4 compares the balance with the rows the service sent, not with the lines that stand. Example: 250.00 came by file and by connection; the file is taken back; 250.00 is in no list any more, and all looks right.
*Cure:* one rule, held by the database: every settled row from the chosen first day on **stands on a live line, or waits, or was left by a person by name**. Whatever makes a tied line go puts its rows on "waits" in the same transaction; if another line replaces it, the row moves to that one. The best place is one trigger on `bank_lines` where `live` ends, as `bank_lines_matched_stay` is, not a sentence in each writer. The list and the balance say also: settled rows without a line, how many and how much. Tests: file taken back, reconciliation discarded, "gone" and "changed" by a later file.

**2. A coming-in must not claim days it did not show.** The finder takes every day strictly between `first_day` and `last_day` of a `bank_imports` row as shown whole (`edges` in `bank_lines_plan`). For a file that is true. A fetch that brings a changed row of 3 May and a new one of 20 May would claim 4 to 19 May. A later file that begins on 10 May then counts a like payment as "here" where today it asks, and a real payment is dropped in silence.
*Cure:* first and last day of such a coming-in are the days the service showed **whole**, `whole` is true only then; else both are empty. Never the smallest and largest day of its rows. The balance goes on it only from a finished fetch (must 5).

**3. With `rows-in` as the connector of all, a key can go to the wrong service.** The transport compares the connection's `connectorId` with that of the definition and refuses another one (`connector.connectionMismatch`). It is the only wall between the key of service A and the address of service B. If every connection of this kind is called `rows-in`, every adapter is too, and the wall always says yes.
*Cure:* each registered service has a connector ID of its own, as MAIL-1 has two for one login. The kind "brings rows" is a property of that ID: the list `connection_key_logins()` gives them all to the rows login. The stand-in has two services, and a control sends the key of one to the other.

**4. The answer does not say currency, account or sign.** Section 2 has "whole minor units" and no currency. 1000 is 10.00 in one currency and 1,000 in another; a service that switches to another account under the same login would fill this one.
*Cure:* each answer names the account it is of and its currency. Another one than the connection's: nothing of it is kept, broken at once, and it says which currency came. The amount comes as a decimal text; the program makes minor units with the ledger's own digits and refuses more digits than the currency has. The contract states the sign in the program's words: plus is money in; on an account that owes a purchase is minus, and 500.00 owed is -500.00. The balance the same.

**5. More than one page is not settled.** "At most 500 rows a page" and "is there more", but one ticket is used once and the answer is one transaction. On page 1 of 3 the days are not whole and the balance does not fit: false "missing" and a false sum. "Gone" on page 1 and its replacement on page 2 look like a loss.
*Cure:* one ticket is one page. Rows are kept page by page with the bookmark. `whole`, the balance, "not shown any more", withdrawals and changes are worked out **once, after the last page**, over all pages of that fetch. A fetch that did not reach its last page says nothing of these. At most 40 pages in one go, the rest next time. The next fetch begins at the bookmark of the last page that was kept.

**6. "Live calls stay refused" is not true everywhere.** `selectConnectorTransport` gives a live transport in the demo when `NORTH_STAR_CONNECTOR_DEMO=1` is set. The owner's word is: a stand-in only.
*Cure:* as ruled for MAIL-1: until the owner opens it, nothing in the rows process binds the live transport, whatever the switch says. The tests hand in the stand-in; no setting can choose it. Closed is a reason of its own ("The part that asks is not running"), said before the yes, and no connection is called broken for it. A test sets the switch and shows that nothing goes out.

**7. "End" ends it on our side only.** The key stays good at the service. Sealed keys are never deleted here (`no_delete`), and a backup from the day before, put back, has the connection live again with its key.
*Cure:* "End" says before and after the yes: "The key still works at the service. Take it away there too", with the words of the adapter where that is done (text, no link out of an answer). The list keeps "key not yet taken away there" until the person says it is done. The same when a new key is given. If a service has a call that ends a key, its adapter may offer it as the one thing beside reading, asked for once at End; End here never waits for it.

**8. An account typed by a person must not be unique over all customers.** `connections_account_once` (0150) is unique on the whole installation once live. Customer X types the account number of customer Y: Y can no longer connect their own, and X learns from "taken" that somebody has it. `connection_list` would also give it to every active member of the company: it asks only for membership (no page calls it today).
*Cure:* as MAIL-1 does: `account_ref` stays empty in `connections`. Service and account there stand in `outside_feeds`, unique among live ones **inside one customer's environment**. In a second company of the same customer it is refused: "This account already fills another account." The company is named only to who may see it there. Lists show the last four signs of the account, the passkey page all.

## Rulings on the open points (build so)

**The four choices of the design.** (1) "Cannot tell" waits for a person even where day and amount agree: yes. (2) A line that is only absent stays, and it is said: yes. (3) 20 as the limit: yes, but counted **over 24 hours and all fetches of the connection**, "ask now" does not start it anew. Per fetch it is no limit for a service that was taken over. (4) Only the owner's seat connects: yes, and the person also holds the right the taker names (for a bank `bank_reconcile` itself, not the tick). Both are asked at each `outside_begin`.

- **Numbers.** The service's own number stays in `outside_rows` and never goes into `bank_lines.bank_number`. That column takes only what the adapter calls **the bank's own number**, a field apart that may be empty. Else no line of a file ever agrees and every one is asked.
- **"A tied row names its line"** holds inside one live connection. A new connection for the same account starts with free lines, so its rows find those that stand.
- **A person's word lasts.** "Gone", "leave it", "another line": a row that comes again unchanged changes nothing. It is asked again only when the service says something new of it.
- **Settled, then pending again:** treated as gone, by the same walls. **An amount of zero:** kept as a row, never a line, for `bank_lines` refuses it. **A settled row dated more than a day ahead:** waits. **The same number twice in one fetch with different content:** against the contract.
- **"Closed month"** means both: the day lies in a finished reconciliation, or on or before the day through which the books are closed. For a changed row the old and the new day are both asked.
- **An account that takes no more lines, or is out of use:** the connection pauses and says so; no line comes in.
- **How often:** the design does not say it. Every 6 hours when all is well, spread over the hour; "ask now" at most once in 10 minutes. "Busy" waits as long as it says, at most 24 hours. Against the contract: tried again once a day. One slow service holds up no other: at most 20 due in one go, one call at a time for each service.
- **If the balance does not fit,** the next finished fetch asks once from the first day on. An old line that was added late is outside ten days and would never come. If it still does not fit, it is said. The first fetch has nothing to compare: say that, not "fits".
- **Locks.** `bank_apply_head` locks the company first. So everywhere: company, account, then the connection's row, then the reconciliation. `outside_answer` reads which company it is, takes these in that order, then compares ticket and state again. With the connection first, as written, a press and an answer can stop each other.
- **Who and by what.** The functions take customer, company and person from the stored connection and never from the worker. The ticket's ID stands where a line asks for an invocation. History says "by the connection, made by ...", never only the person's name.
- **Where it can be led.** The bookmark is a text of at most 2,000 signs and goes out only as one value of a parameter. An address out of an answer ("next page at ...") is never followed; the adapter takes the value from it. No redirect, as the transport has it. Address and paths stand in the adapter; nobody types them.
- **Text.** Words and numbers lose control signs and signs that turn the writing direction before they are kept. The error a person reads never quotes the service. If the key itself stands in an answer, nothing of it is kept.
- **`bank_keep` cannot be used as it is:** it refuses the whole list when one line is asked or bound. A writer of its own over the same finder is right; its two walls stay the triggers of 0412 and 0413.
- **Telling.** "What you are told" keeps nothing today and is worked out from views of records. Let any list of the catalogue say "these rows are told to that person", without a name of this one. If that needs more than a day, the list with the break is enough for slice 1, and the record says so. "Once" is one row for as long as it is broken.
- **Smaller than written:** leave out `connection_secret_put` for the rows login. No adapter here renews a key, so the login needs no right to write one. It comes with the first service that asks for it. That is one line less for the owner, and a taken-over process cannot change a key.
- **An adapter is our code, one file for a service,** and a company cannot add one itself. The record says it so. The name of a service stands only there. A company's own way in is its own code, later and apart.
- **Base and numbers.** Stay on 1f70cd21c3. Other lanes use 0414 too (BANK-MATCH-1 slice 2, BANK-RULES-1), so the number is provisional. Take the bodies of `bank_lines_plan` and `bank_apply_discard` from 0413, not from 0412. BANK-RULES-1 writes `bank_line_bound` anew; you do not.

## Shoulds, no new round

- The passkey page says what is given: "reads all movements and the balance of this account from 1 May on; everybody who may match its lines sees them". The list says who connected it and since when.
- Before the first lines come in, the person sees how many are new, how many are here and how many will wait, and may choose a later first day.
- "Is this the line that is here?" shows the day and the words of both. At most 200 for one answer, as BANK-LINES-1 has it.
- `bank_import_name`, `bank_source_lines` and `bank_source_statements` call a coming-in without a file "Typed": here it says "By the connection, 7 May".
- Two tests more: a stop between the service's answer and `outside_answer` (the same rows again, once), and an answer that comes after "End".

## The owner's list

**Decided by the owner's rules, no question:** all is built closed, against a stand-in. Which service, its contract, its price and its key are the owner's own choice, later, with a table of services beside it.

**For one yes, when it is to be opened. The table of the design, with these corrections:**
- One new login, `north_star_rows_worker`: no table, no right of a person. It opens the sealed keys of the connections that bring rows, of every customer of the installation, and no other key.
- For that login four functions: which are due; begin; answer; read a key of its kind. **Not** the writing of a key.
- `outside_answer`: the first way bank lines come in without a person's press. It books, matches and pays nothing.
- For the pages: connect, new key, end, ask now, and the review before the yes (owner's seat). Two lists for those who may match the lines of that account. For a source that has no taker of its own, only the owner's seat reads.
- Five new tables; none may be read by a login directly.
- A key file of its own on the host. The serving process reads it too, because it seals what is typed.
- Said anew and missing in the design's list: `bank_apply_discard` or the trigger of must 1, `bank_source_statements`, `bank_import_name`, the kinds a coming-in may have, the guard on connections and keys, and `connection_staff_authority`, `_terms` and `connection_consume` by name.
- No address on the internet is called, and no page of ours is opened to a service.

**Questions for the owner, none stops the building:**
1. May lines that came by a connection be booked by a rule without a person? Built: no, until the company ticks it. Advised: keep it so.
2. Opening the first real service: a yes of its own, after the short list.
