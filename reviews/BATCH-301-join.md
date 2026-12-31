Verdict: ACCEPT
86b755dc3245da071d79231ed0d4b76bcf892c79

Read with git only: each of the four merges against what git alone would have made of it, the later commits, both pictures of the database side by side by script (base 53d3851dea), every changed function line by line, and trial merges with 296, 298, 299 and 302. Nothing was run. I found no way in which a key is opened by a login of another kind, money is booked without a yes, twice or at a rate nobody read, or something reaches outside.

## Musts
None.

## Shoulds
1. **Paying online in another currency is tested for one payment and a part that goes back before the payout.** `test/postgres/online-payment-abroad.test.ts` has three cases. Without a test: (a) all of it goes back; (b) several payments in one press (`bookPayments`); (c) money goes back after the payout was brought to the bank; (d) the kept fee matched on a line in the other currency. By reading, all four book right. But in (a) the page says only "made void today": `online-payment-book.ts` looks for the worth only where something stays (`if (rest > 0n)`), so the person is not told that a gain or loss booked with the payment is turned back. Cure before paying online is opened: cases for (a) to (d), and that sentence in (a).
2. **The owner's table says a little less than the mail worker may do.** `docs/execution/packets/BATCH-301.md`, the row of `north_star_mail_worker`: "opens the keys of such mailboxes alone". It also writes a renewed key (`connection_secret_put`) and finishes a sign-in at Microsoft, which makes the connection and keeps its key (`mail_sign_in_done`). Cure: "opens and renews the keys of such mailboxes alone, and finishes a sign-in at Microsoft that an owner began". The words are below, so the owner can be told now.
3. **The map of the kernel still promises what is gone.** `docs/architecture/posting-kernel-guarantees.md:86` describes `platform.card_prepare` and `platform.card_recover`; 0452 drops both. Writers and reviewers rely on that map. Cure: take the row out, or write the one for asking for a payment online.

## Answers

**1. Keys: sound.** One list, one guard, one reader.
- Mailboxes that send belong to the mail worker, mailboxes that are read to the mail reader, services of 0433 to the rows worker, everything else to the connector worker. `connection_secret_read` (0452) asks that the kind of the connection belongs to the login that asks. `connection_secret_put` meets the same guard on the table.
- The signing key of a payment service is left out by the reader for every login. Only `pay_listen_key` gives it, only to the listener. Writing it needs the right to manage connections.
- A revoked connection and a retired key are not opened. All 82 new functions with the owner's rights have a fixed search_path. None of the 174 new functions is open to PUBLIC.
- The passkey: a connection of the bank is signed by who filled it in, a mailbox by who connected or took it over.

**2. Money: nothing booked without a yes, twice, or at an unread rate.**
- `ledger_entry_planned` is the text of CURRENCY-1 and one line for what stayed of a payment. `bank_receipt_void_guard` keeps its line for the exchange; the exception holds only for a void where the service gave back more than was taken back so far.
- Booking and taking back a part: the look is a rehearsal that is undone. The press works the words out again behind the locks and compares; if they differ, nothing is booked. The payout does the same with its own amount.
- `bookPaperPayments` has every step of the old text of the bank match in the same order; the locks are taken before the first entry.
- A part back: the old payment comes off at its old worth, what stays is booked at the rate of its day, and the rest at home on an account with 0.00 of the other money is cleared by the month's end. The sides are right.
- The database refuses a robot on booking and on taking back.

**3. "Go on": both pieces hold.** The six reasons of 0418 stand, and `no-reader-of-papers` is new; a day without a calendar goes on by its own rule, as WAIT-DAY-1 has it. The table of words says the same. An email that is gone, a file that is gone and a mailbox that ended do not go on. Nothing can be sent or paid twice by it: asking for a payment, booking, taking back and bringing a payout are no steps of a workflow, and an email whose end is unknown never gets a second attempt.

**4. Everything is closed in the real sign-in. I found nothing open from the first day.**
- New buttons are of the kind `engineAction`, new lists and record parts stand on `sourceId` and `arrangeParts`: all three are closed parts in `staff_member_closed_part` and in STAFF_PARTS_CLOSED. Workflows (`saveWorkflow`, so also starts by email or file and reading a paper) are among the kinds that are never opened. No new kind, so no new row was needed.
- No page that nobody arranged shows a new list. Reading a paper into a form with lines, and files of emails, are given only in the local demo. A connection can be signed only in a demo store.
- Not started: mail worker, mail reader, payment listener, payment door. The list of payment services is empty. No deployment names an app at Microsoft or a reader of papers. The step that hands emails over still uses the stand-in that sends nothing.
- The program of workflows, which runs already, now also looks for starts by file or email and takes old words of papers away. It finds nothing.

**5. Functions stated again: no line lost.** 43 functions are gone: the 42 of the card connection, and `document_email_hand_over` in its old form, which stands again with other arguments. Every other changed function has the base's lines and the piece's. No new function stands in neither piece.

**6. The table of rights: complete; the counts are exact.** Mail worker 7, mail reader 6, payment listener 3, pages 40 (18, 4, 18), reading lists 10, workflows 7, connections 2. 18 new tables, all held to company and tenant, none open to a login. One column. One new right, held by nobody. Words: should 2.

**7. Tests and controls: not weakened.**
- All 9,351 controls quote text that stands exactly once, and every test file they name is there. The five of the join name the right test and the right reason, by reading.
- Gone with the card connection: its test file, its browser test, its controls, three unit tests of its amounts and one case of `currency-settle`. `online-*` takes their place. No other test case is gone; two have a new name, because they ask something wider.
- Limits: none raised. `general-blocks.baseline.json` lost two entries and one count; the one new line in it is a reason for `/steps/back`, from MAIL-1.
- Nothing in the program uses the dropped tables or functions. Left are old migrations, lists over them in tests, and one test that makes the old table to prove that the upgrade stops.

## For the next merge
- **302, the most important one: a file that a button takes along would start a workflow.** Its 0448 (`carry_record_files`) writes a new row in `document_versions` in the name of the person who pressed. `file_by_person` (0451) takes that for a file handed in, so the same paper starts a second run and may make a second draft. Whoever lands second adds `AND v.carried_from IS NULL` to `file_by_person`, with a test and a control. Git shows no conflict.
- **298, the passkey of an app.** Its 0441 renames `connection_staff_terms` to `..._any` and puts its own over it. 0446 and 0448 here write `connection_staff_terms` whole and call `..._general`. If 301 stands after 298, the owner signs an app without being shown what it may read, and the yes then fails with `connection.changed`. Then 0446 and 0448 have to state `connection_staff_terms_any`. If 298 stands after 301, it is right as it is. `connection_consume` is right either way, both rename it.
- **298, tables.** `program_guard_tables()` puts its guard on the tables that are there. If 301 stands after it, call it once more at the end of 0452, for the 18 new tables.
- **298, keys for programs.** `connection_kind_of_another_login` asks only the list of logins. A connection that takes payments is in no list, so an owner could make a program key for it. Add `takes_payments_in IS NULL` to what is asked.
- **298, one way to send.** `SEND_WAYS` has only messages in the program. Email becomes a way of that list with `leaves: true`, and its half calls `document_email_apply`, which asks for the mailbox, the day's limit and the yes. No second path. 298 still passes `sender: NO_MAIL_SERVICE` in both composition roots, `serving-gateways.ts` and `send-paper.ts`; here it is `senderOf` for each company, and that one stays. The new acts of mail and payments carry no `byAssistant`: leave it so until each has its own review.
- **299's later commits (715c279753, with CURRENCY-1 cured):** 0438 and 0442 change under the same number, and nothing here states those functions again. By trial four files conflict; the only one of the program is `match-steps.ts`: keep the sentences on the payout and write their amounts with `coded(...)`. `currency_worth_read` then asks the right of the deposit itself; run `online-payment-abroad` again, best also with a person who may bring payouts and not post journals.
- **296 and 302 use 0438 to 0448, 298 uses 0438 to 0444:** numbers, controls and the picture anew. 296 changes `bank_match_parts` in place and stops if the text is another one; 301 does not touch it.
- **A service of 0433 must never have the name of a mailbox kind or of a payment service.** Nothing refuses it today; only a migration writes that table. The same name twice in the list makes every reading of such a key fail.

## For the owner
**New rights.** Three new logins, each for one program that is not started:
- One hands over the emails somebody said yes to, to the company's own mail server. It opens and renews the keys of those mailboxes, and finishes a sign-in at Microsoft that an owner began.
- One fetches mail from mailboxes a company connected for reading, and opens the keys of those alone.
- One hears the messages of a payment service and opens the key that proves they are real.

None can open a table. The two logins of the old card connection are gone. The pages get 40 new functions for mail, papers and paying online. One new right, "ask for payment online", which nobody has.

**Open from the first day in the real sign-in: nothing.** So this batch may go in as a closed one.

**Before paying online is opened:** the words for a payment that was made before the account was connected here (named in the record), and should 1.

## What I could not check
No test was run: green runs and red controls are the lane's word, and part of the lane's runs were before the end of 295 came in, as its record says. The whole suites are the full run's to answer. I found no review of WAIT-DAY-1 on this machine, so I took its acceptance from the orders. The trial merges show conflicts of text, not whether the joined program works.
