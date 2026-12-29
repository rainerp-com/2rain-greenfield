Verdict: REVISE
0aa1cd1621d7269f2b8bf1ccafd3172c53d0bb6b

One must (point 2). All else is sound. Nothing is open today: nobody can be let in and no session begun. Read by git only: 0398 whole, the program's changes, the design note, the record and the tests. I ran no test and measured nothing; times below are estimates. No separate orders for this piece were found, so the note and the record served as such.

## The must
**M1. A line that names another customer goes out with its record, and the owner is told otherwise.**
Family A's job has a line "asked by Family B". A does not read B's name, but does read the chosen fields of that line: text, price, place. The owner signs "a linked record of another customer is not shown" and "each customer sees only the records whose link names them, with their lines". Nothing says that a line may belong to somebody else.

## 1. Can A learn anything of B?
Apart from M1: no.
- Records, pages, order, "more" and the place to go on from all carry `link = this customer` inside the one statement. Customers get no count. The customer comes from the session, never from the caller, and is asked again after the read.
- A linked record is shown only if every filled link of it to the customers' kind names this customer, and at least one does. If no list can say whose it is, it is not shown. In one statement a link that changes meanwhile is seen at one moment.
- Every refusal is the same empty answer; an error gives only its number. A guessed ID of B gives nothing; the difference in time is that of one look-up by key, and IDs cannot be guessed.
- Archived or merged: access ends in the same commit and the read asks too. Coming back or a copy gives no access back.
- Two companies: account, access, session and door each belong to one company; tenant and environment are also held by the row rules.
- What remains is told to the owner: a linked record of a kind that names no customer goes along as it is, even if it hangs on B by two links. The sentence is true; keep it.

## 2. Ruling
Left out by default is right and small; words alone are not enough. Nobody chooses "show B's lines to A" on purpose, and a sentence would leave every company to find it out by accident. The cure:
- Ask `linksNaming` of the line's type, as is done for linked records. A line goes out if each of its links to the customers' kind is EMPTY or names this customer. Empty must not exclude it: the record already says whose it is.
- If no list can say whom such a link names, show no lines of that view. Put the lists' rights into `asks` and the links into the signed digest.
- Do not leave it out in silence. Where customers and suppliers are one kind, a line that names its supplier would vanish and an order would look whole. So say it in the terms, in the form when a line's kind has such a link, and in the staff's preview.
- To the customer: no number and no reason. I advise the sentence already used for too many lines, that there are more and to ask. It says only that their own record has a further line, not whose. "Counted nowhere" would show a total that does not add up.
- No switch now. A company that wants such lines shown gets a signed choice of its own later.
- Proof: one test (line of A, of B, with no name, link taken to B while A looks), one control on the condition.

## 3. The check at commit
Good enough today, since there are no accesses. From the code: two look-ups by index per change that touches no access, so about a second or less for 10,000. Two things to cure before slice 7 lets anybody in:
- The outer question joins accesses by `access_id IN (...)`, and no index begins with it: a general plan may walk all live accesses of the tenant for each row. Ask the two look-ups first and return if both are empty.
- For each access that IS touched, the whole storage document is parsed again. Thousands of customers with access in one bulk change could hold the commit for minutes. Work out the customers' place once per transaction.
- Measure then: one transaction of 10,000 change documents; 20,000 contact accounts, 5,000 live accesses, a design of real size. Once touching no access, once 5,000 customers with access; each with and without the trigger; and the inner plan, which must show no walk through a whole table.

## 4. customer_session_start
A passkey's ID is no secret. Opened as it is, whoever may call it could sign in as any customer. Slice 7 must first:
- check the signature over a one-time challenge of this installation (origin, relying party, person verified, counter, restore number), and write that proof down;
- let the function itself demand and spend that proof in the same transaction, as 0116 does with `contact_ceremonies`, and no longer take a bare ID;
- give it to the sign-in's own login only, never to `north_star_customer`.
Today this stands in the SQL comment and the record. A grant does turn the closed-list test red, but that test does not say why, and its line can simply be deleted. Please add with the cure a small test of its own, named for the reason: "nobody may run customer_session_start while it takes only a passkey's ID: it proves nothing". Not a must.

## 5. The role that ends sessions
INHERIT is needed: ending another login's connection asks for that login's privileges, and without INHERIT the role has none. The other ways are worse: `pg_signal_backend` reaches far wider, and a function owned by the customers' login gives the internet's login more. The role cannot sign in, nobody is its member, SET is off, and only `outside_sessions_end` runs as it. `customer_record(s)` give it nothing without a session's key. Keep it.

## 6. Grants, functions, sessions
- PUBLIC is revoked from all fifteen functions; the login has exactly two; search_path is fixed in each; the reader is owned by the role that cannot sign in; the list is compared whole by a test. The login has no password, reads only, and has limits.
- The key is made by the server (so none can be planted), 244 random bits, kept only as a digest. Time is the server's, in absolute time. A session ends with the access, the passkey's generation, the restore number, or 30 days without a visit; ended never comes back.
- For slice 7: a longest age (a stolen key now lives as long as it is used), a limit of sessions per person, "sign out everywhere", clearing old rows, and which login may write a visit.

## 7. Rule zero
Holds. No page, record type or field is named; links come from the design, the tests use made-up kinds.

## For the join
0398 and the pictures' migration both restate `outside_reads` and `outside_window`: the later one must hold both (`ofLink`, audience, session, `whose`, and `asks`). A customer's picture must ask the same customer condition. Points A to E of the lines' review stay.
