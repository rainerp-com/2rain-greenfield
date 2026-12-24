# LINK-DAYS-1 — a link that asks for a yes or no may stay open up to 14 days

Status: BUILDING (design, ready to read)
CI tier: pending full
Branch `packet/LINK-DAYS-1` from `origin/main` `28e63b0b0`. Critical by content: access from outside.

## What stands today (read, X14 and PORTAL-S1)
- One table check, `contact_grants` (0116): a link ends at most 24 hours after it was sent. The design (`maximumLifetimeHours`, 1 to 24), the two Customize forms and the assistant say the same.
- A link opens once. Its session in the database lives as long as the link; the cookie in the browser always lives 24 hours. **With only a longer link, a customer who opens it on day 1 would be locked out on day 2.**
- An answer is taken only when the record still has the revisions the PDF was made from (`contact_decide`). A changed estimate already cannot be approved; the customer reads only "unavailable".
- Sending a second link leaves the first one open. A withdrawn or used link still shows the passkey prompt and refuses after it.
- Nobody else builds this: no unmerged branch changes the link's life.

## The choice
- `maximumLifetimeHours` may be more than 24 (whole days, at most 336) **only when the link's purpose is `decide`**: the customer looks, then approves or declines. Links to read only, to send files and to sign keep 24 hours. No new field, right or grant. A stored design keeps its bytes.
- "Estimate" is not a word in the code: it is any record whose customer can approve or decline it.
- Customize, on the form that has the two moves: "Keep it open for days instead", empty until the company fills it in, 1 to 14. The approver reads the days, what ends the link early, and that it stays open on the person's device.
- A reader number of its own (219, provisional), so an older reader refuses such a release by name.
- Closed in the real sign-in: a set that holds a link over 24 hours waits, in the worker and in SQL, and no name opens it.

## The database (0294 on this branch, 0307 at the join)
1. The check becomes 336 **hours**, not "14 days": a calendar day is 23 or 25 hours when clocks change. A signature link keeps 24 hours in the check itself.
2. A trigger on a new link refuses more than 24 hours unless the released design is a decide link.
3. **Overtaken:** when a link over 24 hours is sent, earlier open links of the same company, design, record and person are withdrawn in the same transaction, with the usual event. One that was already answered keeps its receipt.
4. **Like an address that never existed:** for a link over 24 hours, a passkey prompt starts only while the link is open, unused and of the live release. Otherwise the answer is the one an invented link gets. Links of up to 24 hours behave as before.
5. **Changed:** the reader of the stored answer also says "changed", only to the signed-in person of that link, only while the record still waits for the answer. The page then says that this version can no longer be approved or declined and that a new link follows.

## The browser
The cookie of a link over 24 hours lives until the link ends. Pressing the invitation again on the same device returns to the open page.

## What ends a link early, unchanged
Withdrawal, a new link, the sender losing the right or the account, another recipient, a restored backup, and **every change published in Customize** (a link belongs to one release). Over 14 days that last one will happen more often. It is said on the form and to the approver; changing it is the owner's decision.

## Proof
Days 13, 14 and 15 with a moved clock, also over the clock change of spring 2027 with the database in that time zone; the changed estimate; withdrawn, used and overtaken compared byte for byte with an invented address; one clicked journey from the form to the answer. A control for each.

## Questions
1. For the reader: "look at" is read as part of approve or decline. A link only to read an estimate keeps 24 hours.
2. Clean-up of expired links follows, as the brief says; nothing is deleted here.
