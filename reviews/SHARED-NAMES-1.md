Verdict: ACCEPT
9dcd3c3119c09bc1bb5ba4987ace5ec73ae98a47

Round 2. Round 1 reviewed ff66a5127 (REVISE, one blocking defect). Read here: the four commits after it. There are no merges among them, and no migration or grant changed.

## Blocking defects: none

**B1 (titles of record types the owner built leaked through the box): closed at the cause.**
- What a name is now comes from one closed list of six built-in types and their fields (`packages/canonical-model/src/shared-names.ts:41-49`). The step that took a type's own declared title (`declaredTitle` in the query gateway) is deleted, not patched.
- Both places that decide read that list: the policy (`current-policy.ts`, `hasSharedName`) and the gateway (`sharedNamesOf`). An owner-built type or any line table gets a plain refusal from both, so no path can bring it back by asking differently.
- The words use the same list. I ran Job site and People: nothing opens, and the text names both as staying hidden.
- This is point (1) of the ruling. A box per type (points 2 and 3) is not built; the form says so and the record lists it, as point (4) allows.

## The paths that print a label (by reading, unless said)

- Every caller that can take a names-only answer (7 places: names page, link cells, two pickers, a relation's choices, task context, review labels) either shows only the name fields or checks that its label field is one of them. If not, it prints "not shown to you" or offers no choice.
- List columns, sorting and searching by a linked name: the label field itself must be on the list, otherwise the gateway refuses the join. Linked-record filters, counts, sums and figures still need the whole read.
- Files, history, timelines, exports of the type itself, generated documents, reports and the assistant's record reads do not pass the flag and are refused as before.
- A built-in type the owner changed: Customize has no change that re-points a built-in type's title or its match keys. The owner can change the words above a field on a page, not which field it is. If a re-pointing change is added later, a label pointed at cost, price, phone or a note fails closed, because that field is not on the list. A field the owner adds to an item or contact is never opened. An owner-built type labelled "Item" does not get the built-in's fields (run).
- Guessing: search, sort and filter run on a definition holding only the names. A refusal does not say what the hidden field holds.
- Other company, revoked role, box taken off while a page is open: this code did not change since round 1. It is decided on each request, so the next click is refused.
- Still off by default, still an ordinary role change with its approval. The unticked role is still stored without the mark.

## Words
- The preview, the change a reviewer reads and Decisions share one sentence. It now names the exceptions: a role that may read items opens "Buying worklist" and "Stock by item" of its company whole, cost included, with the box or without it. I ran it on the released app: those are the only two such pages, and also the only two in BATCH-255.
- The names page says when it stops: true at page 20 with more than 1,000 records, silent otherwise. The total is a real count.

## Tests and controls
- New unit file run here, 7 of 7 green. The three new controls and one of my own (the stop note removed) each went red in the test they name, then green again.
- `shared-names-no-owner-built-type` is genuine: it puts the address and the phone back by hand, and the PostgreSQL test asks for them by list, record, search, resolve, page and link.
- Re-pointed control `shared-names-hidden-field-searched`: the same mutation, only the dropped argument differs.
- All 106 controls in the repository that touch a file changed in this round find their text exactly once.
- No test, control or limit weakened.

## For the owner (not caused by this packet)
- Record finding F2: a technician role that may read items can already see standard cost on "Stock by item" and "Buying worklist". The box does not open it and the form says so, but the owner said standard cost should stay hidden from technicians. Closing it narrows existing roles, so it needs his answer.

## Non-blocking notes
1. Beside the box: "Record types you built stay hidden". A type the owner built that belongs to ONE company (a Visit) is shown whole to a role that may read it. "This box does not open record types you built" would be exact. The sentence for a chosen role names only the shared ones and is right.
2. If an owner-built shared type has the same label as a built-in one, the sentence says "Item" is both shown and hidden. Rare.
3. A code or number the staff typed as a phone number is shown: it is the code. The words say "code or number".
4. `recordLabel` would say "a record with no title" for a names-only record whose title is not on the list. Not reachable today.
5. The stop note is tested on the page's renderer only, not with 1,001 stored records.
6. Still open from round 1, listed in the record: the author rule in the draft step has no control of its own; the assignment terms show the box by its ID; F1 (a company key nobody declared) must be closed before a query API is opened.

## Join notes
- **Numbers.** BATCH-254 27350d567 ends at migration 0236 and reader 146. BATCH-255 (ebda71724 when read; it is moving) ends at 0239 and reader 150. So this packet becomes migration 0240 and reader 151, or later. It must run after 0235.
- This branch's 0231 and 0232 are byte-identical to 254's 0235 and 0236: drop them. None of 0231 to 0239 in 255 restates another of the four functions 0240 restates.
- GREEN-TAG-1 and MERGE-RECORDS-1 each also carry a 0237 and a 0238; whoever joins later moves again.
- Reader 144 is already `RUNNING_CHARGE_SURFACE_READER` there: change the constant, not only the list.
- **Text conflicts with 254 (15):** `ci.yml`, `package.json`, `run-matrix.sh`, `document-posting-engines.ts`, `expected-red-live-target`, `reachability-producers`, `record-invoiced.test`, `learn-tour.test`, and the controls of APPROVAL-FORM-2, BUILDER-REVIEW-1, LABOUR-COST-1, OWNER-SEAT-2, ROLE-PUBLISH-SIGNED-1, STAFF-APPROVAL-MERGE-1, STAFF-DRAFTS-1. **With 255: the same and `render.ts`** (two import lines, keep both).
- Re-point every control that names `0233_shared_names.sql` and regenerate the schema snapshot. Shards 206 and 207 are taken there, and 154 is filled differently: take new numbers after 242. `learn-tour` went from 29 to 30 buttons on BOTH sides, each for its own button: count again after the join, do not keep 30 unread.
- **Newer pieces that print a label.** None passes the flag, so each refuses or withholds as before; none leaks.
  - Supplier returns: names an item only to a person who may read stock values; otherwise says it cannot tell.
  - Bank deposits: prints numbers, dates and amounts, no customer name.
  - Billed lines and "already invoiced": ask for the whole read of the document; those types are company-owned and never on the list.
  - Hours: names people from its own database read, to the person who presses, by its own comment; it does not ask the box.
  - Contracts and fill from file: no record name is read through the flag.
  - Their pages with an ordinary customer or item column will show the names to a holder. That is what was agreed.
- **MERGE-RECORDS-1** adds a document number to labels. With the closed list a names-only holder does not get it unless somebody adds it to the list: do not.
- After the join run again: `shared-names`, `shared-names-owner-built`, `shared-names-role`, `owner-clicks-shared-names`, and the 18 re-pointed older controls this lane did not run again.

## Not verified
PostgreSQL tests, the clicked journey, the production build, typecheck and CI were not run by me; the record's counts are its own. The drafter was not tried with a model. Phone width not looked at.
