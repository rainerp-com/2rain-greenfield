Verdict: REVISE
ff66a5127390a95a176ac748060fa687ce953c90

## Blocking defects (one)

**B1. For a record type the owner built, the tick can open an address, a phone or an email, while the form and the reviewer are told in words that those stay hidden.**
Where: `packages/canonical-model/src/shared-names.ts` (`hasSharedName`, `sharedNameFieldIds`: any `custom_*` type opens its title field); `packages/runtime/src/semantic-query-gateway.ts:2443` (`declaredTitle` = the advisory resolve key); `packages/customization/src/shared-name-words.ts:11` and `:38` (the sentence); `packages/customization/src/apply/line-table.ts` (`nameIndex` = the first text field of a line table).

I ran the packet's own functions on the released app (no database):
1. Owner adds "Job site", shared across companies (the form's default), fields Address and Access code, then the line table "People" with fields Order (number) and Phone (text).
2. What the tick opens: Job site -> `custom_job_site_address`; People -> `custom_job_site_lines_phone`. A type "Mailing contact" whose first field is Email -> `custom_mailing_contact_email`.
3. The sentence shown for that role: 'Sees the name and the code or number of every record of these types, the same in every company: "Job site" and "People". Every other field stays hidden: credit limits and holds, costs, prices, addresses, phone numbers and notes.'

So every address, and every phone in the line table, is readable by a holder in any company, and the preview, the review and the Decisions page (one shared wording) say the opposite. For a record type the form does say "The first field names each record". For a line table I found no such words: the code takes the first text field by itself. The line table has its own active list page (`surface.custom_job_site_lines_list`), whose query names no company and needs no parent, so by reading the names page lists all of them. It is silent: nothing warns the author or the approver. The owner's agreement excludes addresses, phones and emails.

Fix expected (small):
- A line table opens nothing under the tick (a line is not a shared record with a name). Apply it in the gateway and in `sharedNameTypes`, so the words and the reads agree.
- For each owner-built type the sentence names the field that is shown, for example '"Job site" (shows its "Address")', and the "stays hidden" half must not deny it.
Tests that would catch it: unit, the case above (People opens nothing; the Job site sentence contains "Address"); PostgreSQL, a holder asking for the line list, get, search and resolve is refused; one control that removes the line-table rule. Today no PostgreSQL test covers an owner-built type at all; the only proof is `test/unit/shared-names.test.ts:71-75`.

## Checked, no defect found (by reading unless said)

- Built-in types: item (SKU, name, unit), contact (number, name), location, tax code and price list (code, name), item alias (the alias). Each is only a name. No address, contact role, company, price or price list assignment is listed.
- The policy still answers DENY. The extra flag needs the read and the tick from one live role; older readers look only at the decision and refuse. Workflows strip the flag; AI employees never get it.
- "Can show a name alone" is set only by fixed values in server code. No page address, form or assistant input can set it.
- Hidden values cannot be guessed: search, sort, filter and sum run on the cut-down definition; linked-record filters, figures, counts, parent and viewer filters are refused; the answer is rebuilt from the name fields.
- Link columns and pickers show a label only if that field is part of the name. Print and CSV fall to the ordinary page, which refuses. Files and history ask their own permission and are refused.
- Company-owned types always name a company, so the tick does not reach them.
- Revoked, ended, narrowed or replaced role: decided on each request, so it stops at the next click. I saw no cache of pages or answers shared between people.
- Giving it: the author must hold the reads and the tick; assigning needs the same (owner exempt, as before). Self-approval is unchanged. Writes stay refused.
- Migration 0233: I compared the four restated functions with their latest bodies (0192, 0207, 0223, 0231). Only the new lines are added; no clause is lost.
- F1 (undeclared company key): I found no page or assistant path that can send one on a shared read. The packet does not make it easier. It must be closed before any query API is opened.
- Tests: the 14 controls each remove the protection they name. Re-pointed older controls keep their mutation. `learn-tour` 29 to 30 is the new Search button. None weakened.
- Journey: 451 s alone in shard 206; at twice as slow 902 s, under 1,100 s.

## Non-blocking notes

1. The box says "items, contacts and locations", but tax codes, price lists, item aliases and owner-built types open too when their read is ticked. The preview lists them before saving; the box should say "and other shared records".
2. The preview calls contacts "Party", the box calls them "contacts".
3. The names list stops at page 20 (1,000 rows); search is the way on, and the page does not say so.
4. The assistant's lists of company records now show linked names to a holder. No more than the person may see, but the packet record says its reads "refuse as before".
5. The new author rule (`undelegablePermission`) has no control of its own.
6. The assignment terms on Decisions show the tick by its ID.

## Join notes

- **BATCH-254 (edb78fc6e):** it already holds 0231 to 0236. Its 0235 and 0236 are byte-identical to this branch's 0231 and 0232: drop this branch's copies. This branch's `0233_shared_names.sql` clashes with `0233_owner_document_grants.sql`; take the next free number, and it must run after 0235 because it restates `staff_release_terms`. Nothing in 254 restates another of the four functions. Text conflicts in 15 files, among them seven older control files, `document-posting-engines.ts`, `ci.yml`, `run-matrix.sh`, `reachability-producers.ts` and `learn-tour`. After renumbering, re-point every control that names 0233 and regenerate the schema snapshot.
- **GREEN-TAG-1:** adds 0237 and 0238, so this file becomes 0239 or later. Conflicts as above plus `render.ts`. Both change `staff-role-selection.ts` (it rewords the permission boxes) and `owner-clicks-designs.ts`; both merge by themselves, so re-run this packet's role test and journey.
- **HOURS-TO-BILL-1:** no migration clash. Five list files conflict (`ci.yml`, `package.json`, `run-matrix.sh`, `expected-red-live-target`, `reachability-producers`).
- **MERGE-RECORDS-1:** its 0231 and 0232 also need new numbers. Same five conflicts. It changes `record-labels.ts` (adds a document number to the label) beside this packet's flag there: check that the number is refused, not shown, for a names-only holder. Its merge reads must not pass the flag.
- **FILL-FROM-FILE-2:** conflicts in `app-server.ts`, `package.json`, `reachability-producers.ts`. Its record and picker reads must not pass the flag unless only the label is shown.
- Reader rung 144 and shards 154, 206, 207 are provisional; renumber at the join.

## Not verified

No database, browser, control or CI was run. B1's fields and sentence come from running the packet's functions; that the page lists the rows is by reading. The AI drafter's behaviour and phone width were not looked at.
