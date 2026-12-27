Verdict: ACCEPT
d44ad9326d83bd3f1d9278b8b51a8d723a727a4c

Second read: only the difference 9b41f2d9f..d44ad9326. Read only; nothing was run. The blocking point is closed: nothing goes out by the tick that does not open for the person who sends it. One small cure is owed before BUILT (below); it refuses too much and leaks nothing.

## How it is closed
The document gateway asks `mayOpen` and notes in `platform.paper_openings` that this version opened for this person, under this release and this state of everybody's rights. The database sends nothing by the tick without a note that stands. The state of the rights is read BEFORE the question, so a right taken away in between leaves a note that is already void. Every change of a role, a grant or a membership moves that number (the triggers of 0025 and 0033).

| Door | Answer |
|---|---|
| Email, reminder | Closed at the yes, in `document_email_apply`. |
| Link to read | Not offered; refused at the review and at the confirmation (`contact_staff_terms`). |
| Request to sign | The same (`signature_staff_terms`). |
| Link to approve or decline | Not by the tick at all; it needs all the older rights, `customer_disclose` for each field included. |
| Sent again (`reissue`) | Asks as a new link does. |
| An older version | The note is for one version; it counts for no other. |
| Another company | The note is written only where the version, the record and the tick are of that company, and each send asks the company again. |
| Somebody else's record | `record_kept_from_roles` is asked live in the same transaction, and a note is written only after the record was read under the person's own rights. |

**Inside the transaction:** yes. The confirmation of a link or a signature request asks the terms again, with the release and the rights locked until it commits. The email asks in the transaction that spends the yes.

**Tests:** 85.00 x 3 = 255.00 and 20.00 + 60 % (64.00 for two), each by link and by request to sign: not offered, refused past the page, no grant row; sent once the person may read the source. The right taken away between review and confirmation: refused. A total of a role-hidden field: such a design cannot be drafted, in either order, so my owed test is answered. **Controls:** three new ones (link, signature, email), each aimed at the line that asks for the note. They are written, not yet reported as run: the acceptance counts on all 19 going red and restored.

## Owed before BUILT (not a leak; no new read needed if done as written)
**An email by the tick is always refused for a person who also opens the paper without it.** Scene: Rosa holds a role for every company. It reads invoices and companies, and has the ticks open files, make papers and send papers, but not the right to issue. The invoice opens for her. "Send by email" chooses the action of the tick, because she may not issue. `read` writes the note only when the paper opens by the tick ALONE (`document_paper_only`, 0353), so none is written, and her yes ends in "Rights or the app changed after you read this paper", each time.
Cure, in `read` of `document-attachments.ts`: where she holds the tick for papers and `by_tick` is false, ask `maySee` for the paper's `shown` as `contactAccess` does, and note it if yes. Opening itself stays as it is. One test: that role, one invoice, sent once; and with a withheld price on the paper: opens as before, is not sent.

## Rule Zero
It draws no page, panel or list of its own. It adds lines and one hidden field to the hand-made email page and panel of SEND-MAIL-1 and to the buttons for customer links: those are DEBT TO REPLACE and should be named so in the record.

## Join, beside the notes below
278 and READ-LINK-90-1 restate `contact_version_allowed` and `contact_staff_terms`: the last text keeps `contact_sent_as_before` and the line with `paper_opening_stands` in both terms functions, or the hole opens again without a conflict.

## Filed
- A right to price lists or costs taken away after the yes does not stop an email that waits, nor a link that is open. The record says so.
- Any change of rights in the company voids every note, so an open confirmation page may ask to start again.
- A record page with links asks and notes up to 20 papers a link each time it is opened by a holder of the tick.
- Controls and gates still read RUNNING.

---
# The first read, at 9b41f2d9fb2158a03e016b85e1f9a9d4707b36f4 (REVISE), kept for the join notes

The full code review. Base 4e4942a3c. Read only: the migration, every restated function against its last text on the base, the changed code and the packet's tests. Nothing was run. One blocking point; the rest holds.

## Blocking
**1. By a customer LINK a role can send a paper that it cannot open itself, when a price on it is withheld as an agreed price or as telling an item's cost.**

- **Scene.** A repair shop keeps an hourly price of 85.00 on its customer. A job copies it: 3 hours, 255.00. "Desk" reads jobs and has the ticks customers, make papers and send papers. It does not read the price lists, so on the job it reads "not shown to you" where 85.00 and 255.00 stand. No role has a hidden field set in Customize. The manager makes the work sheet, which prints both amounts, and the company has a link to read it.
- **What happens.** Desk presses the paper under Files: "This paper shows something you may not see". The email refuses too, because its page reads the file first. But the same job page offers Desk the link with this paper. Desk confirms with the passkey, and the customer opens 85.00 and 255.00. The same goes for a request to sign, and for a selling price that starts from an item's cost (cost 20.00, sold at 32.00).
- **Why.** Two guards decide what a person sees. `roleReads` is one; the other withholds agreed prices and costs by the person's own rights (`fieldsWithheldFrom`, `packages/runtime/src/agreed-prices.ts:430`). Opening by the tick asks both (`document-attachments.ts:843`, `mayOpen` with `previewWithheldFields`, 1500). The link asks the database only, and `paper_kept_from_roles` (0354) knows `roleReads` alone: with no such entry it answers "nothing hidden" at once. `document_paper_by_tick` does not ask it either. So `contact_publications`, `contact_staff_terms`, `signature_staff_terms` and `contact_version_allowed` all let it pass. `contactAccess` (`document-attachments.ts:242`) lists what the database gives, and `/contact-review` (`apps/api/src/staff-identity-http.ts:642`) goes straight to the database.
- **Why it is this packet's.** Until now a sender needed `customer_disclose_<field>` for each printed field, given by name. The tick replaces that right, and nothing took its place for these fields.
- **What is right.** The owner's yes is for papers the role can already open. Such a paper is not offered, and is refused at the review and at the confirmation. Desk learns no amount from the refusal.
- **Wider than the line under "Filed".** The record files only a rule that was taken off. The scene above is a live design.
- **Smallest cure.** For whoever sends by the tick, ask the question that opening asks (`mayOpen`, by the tick) for that version: in `contactAccess`, so it is not offered, and on the server before the terms are given, at the review AND at the confirmation, for `issue`, `reissue` and `request-signature`. I did not check whether the identity service can reach the document gateway. If it cannot: let the compiled release carry the list of these fields where a role has `sendPapers`, and let `contact_version_allowed` and `contact_publications` refuse, by the tick, a paper that prints one, unless the company shows that price to the role. Refusing too much is acceptable there; the other senders keep what they have.
- **Test and control (permissions).** The scene above by a link to read and by a request to sign: not offered, refused when the version is posted by hand, no grant row. With the price lists readable: sent.

## Owed with the cure (same area, the code is there)
- A total made of a field hidden by `roleReads`, sent by LINK: refused. The design read asked for "by email and by link"; only the email has a test and a control (`role-sends-hidden-by-email`). The links file hides no field at all.

## The eight questions
1. **Leaves the company.** Email: closed on the page, at the yes and at the hand-over. Links: point 1. Refusals, history, passkey words and digest tell no hidden value or address.
2. **Another address.** No. A typed address is refused in the database. A changed address, record or paper, a tick or role taken off: each stops the press or the hand-over. Who may not see the address is held to the customer's record as it stood.
3. **The right asked.** `document_send_<type>`, by the stored operation, in the document's own company, at yes, passkey and hand-over. The four older rights are replaced only for links to read and to sign, and only on this type; replacing `customer_disclose` is where point 1 comes from.
4. **`contact_sign` and `signature_parties`.** The old condition stands first and unchanged, so links made before still sign. They stop only where the sender's own roles hide something printed, which claim 4 says. Nobody new signs or reads a receipt.
5. **Limit.** A lock on the person, then the count; two presses at once cannot make a sixth. The sixth is tested.
6. **SQL.** Every restated function compared with its last text: only the intended lines differ; `search_path` and grants are kept, also on `contact_record_activity`, which was dropped and made again. The new lock on the person comes before the document's row; I found no reversed order.
7. **Real sign-in.** Closed under `roleSends` in SQL, in the worker and on the form, also where `rolePapers` is open. Without the tick, sending goes the old way, but claim 4 now asks of every sender.
8. **Company B.** Only the assistant's words and schema moved.

**My points of the design read** are all in the code and tested, but for the hidden total by link (above) and point 9, which waits for the join with ROLE-SHARED-1.

## Join notes
- **277:** the common base; migration 0354 and reader 262 get their numbers at the join.
- **278** (`0353_link_rests`): states `contact_version_allowed` and `contact_publications` again. One last text with its `contact_paper_ended`, this packet's `paper_kept_from_roles`, the tick's branch and the cure of point 1.
- **READ-LINK-90-1:** states `contact_version_allowed`, `contact_staff_terms`, `contact_outstanding_grants` and `staff_part_waits` again; the same rule. A link of 90 days must ask point 1 as well.
- **ROLE-SHARED-1:** `staff_choice_grants` and `staff_part_waits` with every row. A role with both ticks must not correct the field the email goes to; the test belongs there.
- **ONE-SHOP-ROLE-1:** the same two functions (`ownResult`); it also carries `0353_link_rests`.
- **SOLE-GIVER-1:** no shared function. One line in its test: a role with "Correct job time" and this tick stays refused for oneself.
- `contact_record_activity` returns one column more: whoever calls it or states it again takes the new form.

## Filed
- Controls and gates still read RUNNING in the record; fill them in before BUILT.
- The email's page asks about agreed prices and costs, the hand-over does not: a right to them taken away between the yes and the hand-over does not stop that email.
- "Only somebody who may issue this document can send it" does not name the tick.
