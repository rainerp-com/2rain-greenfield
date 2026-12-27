# READ-LINK-90-1 — a customer's link stays readable for 1 to 90 days

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/READ-LINK-90-1` from `packet/BATCH-277` `774fe8f18`. Critical by content: access from outside. Design accepted at `169f1957d` with eight rulings (`claude/review-READ-LINK-90-1`), all built; code accepted at `67d4a2943` (same branch). After it only two test files moved: the pin of the assistant's words and a reviewed decision for the new value. No question is open; no right, role or sign-in part is added.

## For the owner
- On the Customize form of a customer link: "Keep it readable for days (1 to 90)", empty until the company fills it in. For a link only to look, and for one that asks to approve or decline. The time to answer stays 14 days at most.
- A quote sent on 1 June with 14 and 90: until 15 June the customer accepts or declines. On 20 June the same link shows the quote as it was sent and "You could answer until ... Ask for a new one.", with nothing to press. After 30 August it is like an address that never existed.
- **A change you publish in Customize ends reading too, before the 90 days are over.** "Links to send again" on the list of those records names them, one press each; nothing is sent by itself. The form says so. Letting them live on would be a piece of its own (ruling R8).
- **An earlier paper stays readable when you send a corrected one.** The sender reads that before sending, with its last day, and can withdraw it.
- A typed name with the passkey is enough as a signature: that was already so, and a test now says it. The passkey stays.

## How it works (migration 0353, page reader 261; both are given at the join)
1. **Two ends.** `expires_at` is the end of reading; `readable_days`, `answers_until` and `overtaken_at` are written by the database from the released design, whatever the caller says. `answers_until` counts back from `expires_at`, so the days the sender reviewed hold. A link without the new value is as before: the columns are empty.
2. **The answer** is refused where its proof is stored and where it is used up, under the locks of `contact_decide`, whose text is unchanged. A page opened before the end cannot answer after it.
3. **The frozen paper.** Rows of the record's own lines are no longer looked up for a link that is already sent, so a removed line does not close it. Design, record, every field and its right to be shown are still asked at each opening. Sending, signing and answering still ask for every line.
4. **What the page says,** the first that fits: your answer and its day; already answered (by somebody else, never who or what); a newer one was sent; the time to answer is over; only then "changed" or today's passkey. For the first four the record of today is not looked at. Buttons only when the record waits for this answer and both proofs were stored.
5. **A newer paper** by the same action ends only the answer of the earlier one. The same paper sent again ends the earlier link, as before.
6. **"Links to send again":** the list asks only for a count that judges no record and takes no lock; the rows have their own page, fifty at a time. A row whose time to answer was over says that sending it again opens the answer again, and until when.
7. **The approver reads** what the company risks, what ends a link for good, what only stops it, and that whoever holds the passkey of that contact reads to the last day, also after leaving the customer.
8. **Closed in the real sign-in,** in SQL (`staff_part_waits`) and in the worker (`onNoForm`), also with 8 hours to answer.

## Doors and functions that change
- From 0295: `contact_grant_of_days`, `contact_grant_days`, `contact_ceremony_of_days`, `contact_session_of_days`, `contact_challenge_of_days`, `contact_task`, `open_customer_link_count`, `contact_links_ended` (one parameter more). From 0127 `contact_decision_open` (true only when both proofs are stored); 0128 `contact_outstanding_grants` (one column more); 0130 `contact_staff_terms`; 0349 `contact_version_allowed`; 0352 `staff_part_waits`. New read for the same service login: `contact_links_ended_count`.
- For links without the new value: the page after reading offers no answer that would be refused (a record the office already moved on); "Links to send again" shows the newest first, in pages.

## Where it meets others
- **LINK-SET-LATER-S3 (278):** it holds 0353 to 0355 and reader 261, so this one moves behind it. `contact_version_allowed` must hold three things: 0349's `linkedNames`, 278's `NOT contact_paper_ended(v)`, and `contact_frozen_source` here. The approver's words already say that another customer on the record ends the link for good; that is true once 278 is joined.
- `staff_part_waits` is stated by several pieces: one last text with all rows.

## Controls
`test/evidence/READ-LINK-90-1.expected-red.json`, 8, each run red as declared and restored here: `read-link-answer-after-its-time`, `-overtaken-answer`, `-line-gone-not-sent-anew`, `-field-still-asks-its-right`, `-count-asks-the-right`, `-closed-in-sql`, `-closed-in-worker`, `-not-for-signing`.
- Older ones follow their functions to 0353. Run red and restored here: 13 of LINK-DAYS-1 (`-elapsed-hours`, `-other-links-24h`, `-overtaken`, `-dead-like-never`, `-closed-in-sql`, `-closed-in-worker`, `-builder`, `-compiler`, `-answered-kept`, `-session-one-day`, `-one-page`, `-passkey-of-the-day`, `-list-asks-the-right`), `x14-field-disclosure`, `x14-active-predecessor`, `x14-task-address`, `x14-restored-credential`, `paper-names-undisclosed`, `papers-linked-figure-undisclosed`.
- How: four worktrees side by side, one mutated run for each control, with every test it turned red compared with what it declares. The green runs are those under Gates, not one more for each control. The repository's own runner did both for the four that need no database and for `read-link-line-gone-not-sent-anew`; its first runs found three undeclared tests, declared now.
- **Not run again:** ten entries of `staff_part_waits`, text unchanged, that only name 0353 now: `aba-closed-database`, `batch-268-price-kind-open-in-sql`, `b272-income-months-open-in-sql`, `clock-fix-credit-waits-in-sql`, `kc1-open-in-sign-in`, `prepaid-open-in-sql`, `rc-closed-in-sql`, `role-choices-wait-in-sql`, `su-closed-in-sql`, `sg275-ready-list-open-in-sql`. The validator finds every text (8083 entries).

## Gates (cloud sandbox, Node 22.22.2, PostgreSQL 16, the machine's Chromium)
- New: `read-link` 11 cases and `read-link-clicks` 3 (the company fills in the form, the approver's words, a customer's phone page with a passkey on 1, 3 and 20 June, the published change), 0 failed.
- The files that touch these links, all green, 0 skipped: `customer-link-days`, `-browser`, `-decisions`, `-uploads`, `-views`, `contract-signatures`, `contract-sign-browser` (with the typed name), `linked-paper-signed`, `hold-edit-customer-decide`, `booking-edges-customer`, `signature-slot-consent-floor`, `signed-move`, `signed-move-approval`, `invoice-words-link`, `paper-names-issued`, `link-set-open-links`, `batch-273-signed`, `merge-records`.
- Unit 7425 passed and three red, all green when run again: the pin of the assistant's words (of 95 kinds only `declareCustomerLink` differs; customer B's release, choices, prompt and approver's text are the same bytes), the reviewed decision for `readableDays`, and one that refuses an uncommitted tree. The other test files of `test/unit`, `test/compiler`, `apps` and `packages` 194/0. Integration 483/0. Compiler 246, and its two time budgets green when run alone.
- Types, eslint and prettier on the changed files, `regen-shared --check`, the schema snapshot, expected-red validation: clean.
- Architecture 451 passed, 6 red that need a real Docker or a user who is not root: "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "... does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition", "matrix lock and legacy-process waits fail busy at their bounded deadline", "the matrix refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease".
- **Not run:** full CI; the language coverage report (it needs a whole run); the page of "Links to send again" with more than fifty links; the sender's review page in a browser with an earlier paper (its terms are tested, its sentence is not clicked); a link written before the migration and opened after it.

## Test it yourself (about five minutes)
1. In Customize, "Documents and reports", find the form of a document with an Approve and a Decline action. Choose both, type 14 for the days to answer and 90 for the days to read, press Review customer link, and read what the approver reads. With 5 days to read it is refused in words.
2. Send a quote, change its price, print and send it again: the review names the first one and its last day. The first link shows the old amount, says that a newer one was sent, and has no buttons.
3. Publish any other change: the list of these records shows "Links to send again".

## Filed
- A prompt still starts for a link that is dead by another reason (new passkey, another contact, archived); it is refused afterwards. "Like an invented address" holds for withdrawn, past its days, and of an older release.
- One signing key for all invitations: replacing it, or a restore, ends every link at once, and no list shows them.
- "N open links to customers end" counts links only to read as well; how many still wait for an answer is not said apart.
- Two customers cannot be merged while such a link is open, now for up to 90 days; each is withdrawn first.
- `contact_open_link_count` (0140) also counts links past their answer: too many, never too few.
- An existing link cannot be given the days; a new one with a new name is needed.
- A link that only stopped because its record is archived cannot be withdrawn until the record is back.
- The count beside "Links to send again" may be higher than the rows: a record settled since is only seen on the page.
- A row that cannot be sent because the sender may not show a field reads "It has changed since".
- From the code review: an answered link that a publication ended is on no list; `contact_decisions` has no index on the link, asked for each ended link when a list opens; after a new passkey the sender's review may name an earlier paper as readable that is already dead; a paper whose newer one was withdrawn still says it can no longer be answered; rows printed from linked records are still asked, so one removed there closes the link; the sender's review shows days in UTC.
