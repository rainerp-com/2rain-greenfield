# READ-LINK-90-1 — a customer's link stays readable for 1 to 90 days

Status: BUILDING
CI tier: pending full
Branch `packet/READ-LINK-90-1` from `packet/BATCH-277` `774fe8f18`. Critical by content: access from outside. No question is open; no right, role or sign-in part is added.

## What exists and is reused
LINK-DAYS-1 (0295): `expires_at` as the one end of a link, the passkey for each opening, pages of 24 hours, the triggers at the link, the prompt, the session and the answer's proof, the count for the approver, "Links to send again". `contact_live_grant`, `contact_redeem`, `contact_read` and `contact_decide` keep their text: what they ask today is asked on every one of the 90 days.

## What is new
1. **One optional value in the design, `readableDays` (1 to 90),** for the purposes `view` and `decide` only, empty until the company fills it in. Counted from the sending, in elapsed hours. For `view` it is the life of the link; for `decide` it may not be shorter than the time to answer, which stays 14 days at most. Without it a design keeps its bytes. Page reader 261.
2. **Two ends.** `expires_at` becomes the end of reading. New on the link, written by the database from the released design and never by the caller: `readable_days`, `answers_until`, `overtaken_at`. An answer is refused where its proof is written and where it is used up (`contact_challenge_of_days`, under the locks of `contact_decide`): after `answers_until`, or once overtaken.
3. **The frozen paper.** The bytes were frozen already. But today a line removed from the record closes the paper; for a readable link its own lines are no longer asked for (the customer, the sender's rights, the disclosed fields and the record itself still are). An answer still asks for every line and amount.
4. **A newer one.** The same version sent again ends the earlier link, as today (a lost message). Another version sent by the same action to the same person ends only the ANSWER of the earlier one; that stays readable and says a newer one was sent.
5. **Answered:** opens again until its days are over and shows the answer and its day.
6. **The page says** until when it can be read and answered, "You could answer until ... Ask for a new one.", the day it was sent. After the last day: byte for byte an invented address, no passkey prompt.
7. **Typed name:** a test only. Name and passkey, no drawing, complete a signature; without the passkey nothing is signed.

## D3: does a published change still end a link that only reads? KEPT
For ending it: the design that is live decides which fields a customer may see, and whether the link exists at all; one rule ("every publication ends every open link") is what the approver reads, what the withdraw list, the merge of two customers and the change of a customer (LINK-SET-LATER) count by. Against: the paper is frozen, so a new design cannot change what it shows, and a company that publishes weekly will rarely reach day 90. Letting it live on is possible only when link and paper are the same in the new design, and then five other places must find links of older releases too; one missed is a link nobody can withdraw. In doubt, so kept. In its place "Links to send again" lists the reading links of up to 90 days as well, one press each. **The owner should know: a change published in Customize ends reading too, until the link is sent again.** The design read may rule otherwise.

## Doors and functions that change (migration 0353)
- Stated again from 0295: `contact_grant_of_days`, `contact_grant_days`, `contact_ceremony_of_days`, `contact_session_of_days`, `contact_challenge_of_days`, `contact_task`, `open_customer_link_count`, `contact_links_ended`; from 0130 `contact_staff_terms` (how long; until when to answer); from 0349 `contact_version_allowed`; from 0352 `staff_member_closed_part` (one row; the worker's twin too).
- Builder, form, assistant, apply, compiler, approver's text; the customer's page; the sender's review.

## Where it meets others
LINK-SET-LATER-S3 (278) states `contact_version_allowed` again (its 0353): keep both clauses. A changed customer ends reading as well.
