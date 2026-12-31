Verdict: ACCEPT
bdef2f2612702d2042a99efbd2e04fd83e6937d7
**For the owner.**
- I tried to use one yes twice, as somebody else, for another company, after a day, as a robot, an app and the assistant. Every try was refused, and nothing was half in the books.
- I pressed it while somebody paid, issued, closed the month, moved the first day or made two customers one. Papers and account agreed every time, and nobody waited for ever.
- Nobody can reach any of this yet: no page, button or assistant leads to it.
- Before the button comes, it must also ask whether a person may see each paper on the list, where a role sees only its own records.

RAN = PostgreSQL 16 in the sandbox, Node 22.22.2, at this commit, also with throw-away tests of my own that are not kept. READ = in the code. RULE ZERO: no type or trade is named; kinds come from their issue; tests use made-up types; `general-blocks` green. **No must.**

## 1. The yes
- RAN, refused: a robot, an app, a person who became a robot after the yes (`notAPerson`); the assistant alone (`ledger.unavailable`) and with a person's word (`needsAPerson`); another tenant, environment, channel or act (`yesUnavailable`). The slice's own `adopt-yes` (7 cases, green) has another person, a day later, a right gone, half the rights, no confirmation, no receipt.
- RAN: after a right is taken the press is refused, but **given back within the day, the old yes works again**. Should 1.
- "No right is new": true. READ: the right to set up the books and to issue each kind is asked at the yes and at every press, behind the lock on the rights.
- The login by itself: RAN, it cannot make a yes, reach the five tables (one try at each), or call the inner check. READ: for a day it can press the groups still out of a yes that a person gave, for that exact list and nothing more. That is the design.
## 2. Functions with the rights of their owner
- RAN on the catalogue: 12 new functions (the ten and two checks at commit). Four run as the owner: the two for the login, and both checks. All have the fixed search path. Only `north_star_runtime` may execute the two; no login the other ten; nothing for PUBLIC. The table is granted to nobody and has the guard against apps. `application-grants` 4, `program-door` 28, green. `permission-checks` is only a word in older records here: there was no such list to compare with.
## 3. Companies apart
- RAN: a paper of another company refused; two companies with one shared customer at once, each its own books; a role in one company alone opens no other; another tenant sees no yes. READ: an account of another company in the list is of no use, because the accounts are worked out from the company of the yes and must be among those read.
## 4. The same moment
- RAN, four delays, both orders, no deadlock, nothing half: month closed; first day moved; new invoice; new money; right taken; two customers made one (a group paid in full). One yes pressed twice at once: in once. The same press sent again after its commit answers the same and books nothing. Six groups of two customers at once: all in. Another design: seen once each way (refused, or in before it), by a changed live pointer and not by a real release. `adopt-at-once` (a use on, a use off, a void, a cut) 6, green.
- READ: the order of locks is that of a use and a void (rights, customer, papers by ID, books), and each wait inside a group ends after 4 seconds.
## 5. The migration
- RAN: from empty, 498 applied; again, 0 applied; on top of 0497, the same. The schema picture is equal to a fresh one. `migrations` 10, `erasing-columns` 1, green. Backup of a filled database brought back: same rows, rights and checks; the next group enters there and a second time is refused.
- RAN: the bodies before and after 0498, compared for all 3,031 older functions. Exactly four differ, each made from the text that stands, only at the named place: `ledger_entry_planned` (+2 lines, first branch); `open_item_verify_post` (one more capability); `open_item_grant_receipt` (+3 lines, company of the yes); `open_item_carry_in` (`adopt` out, five places). `packet/BATCH-304` at 4a0e65aea5 has changed no migration since the base.
- NOT CHECKED: 0498 on a database that already holds papers (it changes no row, and adds one column with a fixed default); a real erasing of a customer (READ: the new table holds IDs and amounts, no name).
## 6. Controls
- RUN, seven, each red for its reason and green again: `adopt-one-kind-not-allowed`, `adopt-yes-of-another`, `adopt-yes-that-ended`, `adopt-other-company`, `adopt-commit-check-not-asked`, `adopt-twice`, `oo-1-amount-confirmed`. The last still guards what is left of its claim: bills of another program enter with the confirmed amount. Its old half, older papers, is now "the paper changed since the yes": tested, but without a control. Should 2.
## 7. Is it closed?
- Yes. READ: nothing in `apps` or `packages` names the two functions or the capability `ledger_older_papers`; without its confirmation `open_item_adopt_agree` stops at `ledger_consume_grant`, and without a yes `open_item_adopt_group` stops at its first question. Live from the landing on: old bills by list pass the new check at commit (RAN: 7 ms a bill; `opening-bills` 22, green).

## Shoulds
1. (1) A yes sleeps, it does not end, when a right is taken and given back (RAN); by the code the same holds for a first day, an account or a design that is changed back (READ). The terms are then those that were read, so no harm. Say so in the record and in 0498, which say "at once".
2. (1) Controls for `paperChanged` and `needsAPerson`: I switched each off and the tests went red. With `entryMissing`, `accountDiffers` or the paper named in the plan switched off, the tests I ran stayed green: a test for each, or one line that they are a second lock.
3. (2, before the button) The kernel asks the kind, not the record, as for every issue. The act must ask for each paper whether it is one this person may see (`isOwnRecord`), at the list and at the press, with a test of a role that sees only its own.
4. (2) The record's 42 s for a group of 250 holds up everybody who books in that company: smaller groups. I did not measure it again.
NOT CHECKED: gateway and browser; an older use taken off after its customer was merged away.
