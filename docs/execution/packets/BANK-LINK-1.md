# BANK-LINK-1: rows that come by themselves from an outside service

Status: BUILDING slice 1 (design read at 5803ddd0a6: REVISE, eight musts, all in this text as M1 to M8)
CI tier: pull request
Branch `packet/BANK-LINK-1` from packet/BANK-MATCH-1 at 1f70cd21c3 (holds BANK-LINES-1). Critical: keys, lines from outside, money read. One migration, 0414 here (0441 was named; the stream refuses a gap).

**A company adds this by** making a connection of the kind "brings lines" for one of its accounts, **sees then** the new lines in the same list as those from a file, with the day of the last good fetch, **and without it** lines come by file only and nothing speaks of a connection.
**RULE ZERO.** Which blocks make this, and can a company build the same without us? Lists over a source, the button block, saved designs: yes. No page. The general half ("a connection brings rows for a source") knows no bank; the bank registers as one taker of rows. No service, bank or country has a name in program or page.

## For the owner: each line needs your yes. Nothing is open
**One new login:** `north_star_rows_worker`, no table right, no right of a person. *It opens the keys of connections that bring rows, asks for new rows and hands them in. Nothing else.*

| New function | Login | Does | Asks inside; in plain words |
|---|---|---|---|
| `outside_due` | rows worker | reads | Across all customers, IDs only: which connections are to be asked now, at most 20. |
| `outside_begin` | rows worker | writes | Connection live, its person still holds the owner's seat and the right the taker names, the account still takes lines, nobody else asking. Gives one ticket for one page. |
| `outside_answer` | rows worker | writes | That ticket, used once. Keeps what came, or why nothing came. **It is the first way bank lines come in without a person's press.** It writes no entry, match or payment. |
| `connection_secret_read` (0150, narrower) | connector worker, **new:** rows worker | reads | The kind of connection belongs to this login. The rows process can open the sealed keys of every customer's connections of this kind, and no other key. **It may write none.** |
| `outside_put`, `outside_key`, `outside_end`, `outside_key_gone`, `outside_ask_now`, `outside_review` | runtime | writes; the last reads | The owner's seat. Fill in a connection, give a new key, end it, say that the key is taken away there, ask now; the page before the yes. |
| `outside_source_feeds`, `outside_source_rows` | module runtime | reads | Who may match the lines of that account; for a source without a taker of its own, the owner's seat alone. |

**Said anew, same callers:** `bank_apply_statement` (one act more, `answerRows`: right `bank_reconcile`, a single-use yes), `bank_lines_plan` (from 0413; one word), `bank_take_back`, `bank_lines_review`, `bank_source_lines`, `bank_source_statements`, `bank_import_name`, the ways a coming-in may have; `connection_staff_authority`, `connection_staff_terms`, `connection_consume`. **New walls:** the guard on connections and keys, and the trigger of M1 on `bank_lines`. **Same shape as MAIL-1, from its text:** `connection_key_logins()`, that guard, the answer `secret`, a key file of its own (`NORTH_STAR_ROWS_KEK_FILE`), which the serving process reads only to seal. Whoever joins the two puts the lists together and keeps one guard.

## 1. What is stored
| Table | Holds |
|---|---|
| `connections` (0150) | one; **each service has a connector ID of its own (M3)**, so the transport refuses the key of one for another. Switched on only by the owner's passkey |
| `outside_feeds` | beside it: the service, the source it fills, the account and currency here, from which day, who made it, the bookmark, the last good fetch, since when and why it is broken. One live feed for an account and currency; the account there once inside one customer (M8; `account_ref` stays empty) |
| `outside_fetches` | one asking and its pages: ticket, when, the days shown whole, the balance said, how many came, what became of it. No payload, no key |
| `outside_rows` | one row of the service, by (feed, its number): day, words, amount or quantity with its unit, `pending` or `settled`, what became of it, and the line it stands on |
| `outside_row_versions` | every form the row had; append only |

**Two registers of ours,** `outside_services` (empty: no adapter ships) and `outside_takers`, as the staff decisions have one: source, who may read, who may connect, the function that takes. **Bank lines** are the first. **The second is no money:** the list "Rows from outside" itself (day, words, quantity, unit). The test's stand-in sends readings of a made-up meter to it. A record of the company's own can be made from such a row once BANK-RULES-1's "row makes a record" is joined; nothing is built twice here.

## 2. The written contract of an adapter (`rows-in-adapter.ts`)
Asked: the account there, the first day wanted, the bookmark (a text up to 2,000 signs, one value of one parameter; an address in an answer is never followed). It answers: **the account and the currency it is of (M4;** another than the connection's: nothing is kept, broken at once), **rows** (the service's number, which never changes; the bank's own number, apart and perhaps empty; day; amount or quantity as decimal text, plus is money in, on an account that owes a purchase is minus; words; pending or settled), **gone** (numbers taken back), **whole** (first and last day shown in full), **balance** of the settled rows at this moment, or none, the next **bookmark**, **more**. Or one of `keyRefused`, `lapsed`, `busy` (with a time), `notReached`.
**One ticket is one page (M5),** at most 500 rows, 40 pages in one go. Rows and bookmark are kept page by page; days, balance, changes, "gone" and "not shown" are worked out once, after the last page. A service whose numbers change says the old one is gone; one without lasting numbers does not fit. The adapter is our code, one file for a service; a company cannot add one.
**Closed (M6):** nothing in the rows process binds the live transport, whatever `NORTH_STAR_CONNECTOR_DEMO` says; only a test hands in the stand-in. That is a reason of its own, "The part that asks is not running", said before the yes; no connection is called broken for it.

## 3. What becomes of a row
1. **Pending** stays in `outside_rows` and in its list. It never becomes a bank line, so one that changes, or never comes, touches nothing.
2. **Settled and new:** it is compared by the finder of BANK-LINES-1 (`bank_lines_plan`) with all rows of the feed on those days. `new` comes in. `here` (same day and amount, with the same number, or no number and the same words) is tied to the line that stands: **a line that also came by file stands once.** The one word the finder learns: a row that is tied already names its line, so a second equal payment is new and not the first again.
3. **The finder cannot tell** (other words or another number): it waits, "Is this the line that is here?" One answer for the ticked rows, by a person. Until then it stands once and is counted as waiting.
4. **Changed,** and the line is free: a new line replaces it, as a file does. **Gone** (or pending again), and free: withdrawn. It comes again: it stands again, as a new line.
5. **The line is matched, on a reconciliation, or its old or new day is in a finished reconciliation or in closed books:** nothing changes. The row says what the service says now. A person undoes the match and presses "Take what the service says", or "Leave it". A person's word lasts until the service says something new of that row.
6. **Not shown on a day that is whole, and not said to be gone:** the line stays and it is said. A file's line is never changed or withdrawn by a connection. An amount of zero is a row and no line; a day more than one ahead waits.
7. **A new line of a finished month** comes in, held by none, and is said, by the rule of BANK-LINES-1. Before the chosen first day: kept, never taken.
8. **More than 20 changes and withdrawals in 24 hours,** over all fetches: the rest waits for a person.
9. **M1, held by one trigger on `bank_lines`:** every settled row from the first day on stands on a live line, or waits, or was left by a person by name. When its line goes, by whatever way, the row waits in the same transaction; if another line replaces it, the row moves there.

A fetch that brings something is one row of `bank_imports` (way `connection`). **It claims days only as far as the service showed them whole (M2);** else both days are empty. Taking one back is refused while the connection lives.

## 4. Said, not guessed
- **A missing day:** a day between the first one wanted and the last good fetch that no answer showed whole. The next fetch starts at the first missing day, else ten days back. Every 6 hours; "ask now" once in 10 minutes.
- **The balance:** balance minus all settled rows the service ever sent must stay the same figure from fetch to fetch, whatever day a row bears. If not: "3.00 is missing between what the service sent and the balance it says, since 7 May." Beside it stands how many rows wait or differ. No line is made for it. The next fetch then asks once from the first day on. The first has nothing to compare, and says that.
- **Broken:** key refused or lapsed: at once, and it is not asked again until a new key. Not reached or busy: tried after 1, 5 and 30 minutes, then every 2 hours, and called broken after 24 hours. An answer against the contract keeps nothing of that page and is broken too.
- **Told once, to who made it:** the list "What you are told" learns that an engine can tell too (today only views of records). One break is one row there from its first day until it works again, never one for each try. It says that a statement can be brought in by file meanwhile; that way asks nothing of the connection. If that person has left, it pauses, and the owner sees it in the list.

## 5. Once only, and two at once
`outside_begin` locks the connection and gives the only ticket; a second server gets nothing. The call to the service holds no transaction. `outside_answer` keeps rows, versions, lines, fetch and bookmark in one transaction, or none. A ticket that ran out, or was followed by another, is refused. Beside it stands the wall: (feed, number) is unique. **Locks:** company, account, the connection's row, reconciliation; then ticket and state are asked again. Customer, company and person come from the stored row, never from the worker. **End:** revokes the connection and retires the key in one transaction that takes the same row. An answer on its way is then refused. Lines and rows stay; waiting ones can still be answered. **M7:** it says that the key still works at the service, and the list keeps "key not yet taken away there" until a person says it is done.

## 6. What a person reads and presses
| In the catalogue | What it shows or does |
|---|---|
| list "Connections that bring rows" | service, for which account, last good fetch, how it stands and why, missing days, what the balance lacks, how many wait |
| list "Rows from outside" | row, pending or settled, what became of it, what the service says now |
| "Lines of accounts with statements" | one column more: the day of the last good fetch, empty for a file |
| acts | connect; new key; ask now; end · same line or another; take what the service says; leave it |

Off by default; each is placed and taken off in Customize. Part taken off: lists and buttons go, the connection goes on until it is ended, and the review says so. The key is typed once, sealed for this connection when it arrives, and never drawn again. The assistant cannot draft or press an act that asks for a key, and no list or review holds one.

## 7. What a taken-over server or service could do
**The service, or somebody in its place:** send invented lines, change or take back up to 20 free lines a day that it brought itself, and lie about balances so that they agree. It cannot touch a line from a file, one that is matched, on a reconciliation or in a closed month, another account or company, or post and pay. **Left over:** an invented line can look real, and a rule of the company that books by itself could book it. So a line says that it came by a connection, and booking by itself leaves such lines out until the company ticks them in; BANK-RULES-1 and BANK-MATCH-1 have to ask that column when they open. Words from outside are text, never an instruction or a link.
**The rows process:** while it runs, open every key of this kind and read those accounts at the services, and answer falsely for any feed that is due, within the same walls. It has no person's right, no mail or other key, and no table. So a key must be one that can only read: the contract asks it, and the adapter's review checks it.
**The serving process:** see a key while it is typed, and seal one. No function gives a sealed one back. It cannot switch a connection on without the owner's passkey. **The database alone, stolen:** lines and words, and sealed keys without the key file.

## 8. Tests, slices, left out
**Done when,** against a stand-in inside the tests: 300 lines, two changed, one that goes, the service away for a day; after it the source is right to the cent, with no day missing. Two servers at once: each line once. Ended in the middle of a fetch: nothing more comes, lines stay. A file before and after the connection: once. The same on the made-up meter. A second company sees and gets nothing. **Controls:** ticket used twice; a matched line changed; a closed month changed; a file's line withdrawn; kept after the end; a key read by the other login; connected without the owner's seat; a row of another company; a key in a log, error or page; more than 20 changes done.
**Slices:** (1) store, worker's functions, both takers, contract, stand-in, "done when"; (2) acts, lists, key, passkey, telling. No service on the host starts the process, and the lists say so. **Left out:** a real adapter, sign-in at the service's own page, services that call us, a second currency in one feed, balances as entries.
**The four choices were ruled as built here;** the 20 count over 24 hours.
