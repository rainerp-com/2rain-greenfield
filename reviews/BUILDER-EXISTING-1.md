Verdict: ACCEPT
db621f80174b9b85e22e8639c0d42994677cb54b

Read: the packet's own commits against 59b663994 (27 files), the merge 3a062c4db, the engine code the members reach, the text an approver is
bound to (`render.ts`), and merges made with `git merge-tree` into 160379982 and into packet/BATCH-252 322a6f4b9. By reading only; nothing was run.

## Blocking defects
None. No silent defect of medium or higher severity found.

## The questions asked
- **Records that exist already: nothing is lost, hidden or read differently.** The change adds new tables and one empty link column on journal
  lines. It alters no field, link, state or lifecycle of the existing type (unit test compares them; the journey compares every stored value of two
  jobs and their lines, plus stock and ledger). A slip confirmed before keeps its posting, and so does its put back: `stock_books_write` (0202)
  reads the release the slip was reviewed under, and a put back mirrors the original entry. Lines already there become billable at full amount;
  the author is told, on preview, save and send.
- **The thing that keeps its ID but changes meaning is named to the approver.** The take keeps its operation ID and gains the cost link.
  `lineStockSentences` compares it with the old release: "From now on, when stock accounting is on, each confirmed ... slip records its cost of
  sales on its Jobs ... Slips confirmed before this change keep the posting they had". The shared manual journal also keeps its ID and is named
  ("Attribute ... expenses and income to Jobs, selected on each line"). Clock in/out, time rules, the billing button, the new types and the
  posting roles each have a sentence. This text comes from the compiled difference, not from the packet's own words. See N1 for what it leaves out.
- **No approval, posting or billing rule can be removed.** The repeated `declareLineStock` goes to `addCostObjectLink`, which writes one key
  (`costObjectLink`). A member asking for a take step, a hold, an approval exception or a return panel is refused, not ignored. The take's
  steps, "before the approval" and hold stay as stored. All other members only add. A box that is there already is not drafted.
- **The reviewer's rebuild is whole.** `savedRecordAdditions` reads the boxes, drafts them again on the parent release and compares every
  member, posting pins included, with the stored bytes. It returns nothing for a new record with lines, a supplier settlement or a refund, so the
  older replays decide those as before. A changed base is refused as STALE before it. Save and send tokens bind the drafted change, the base, the
  release and the policy epoch; the assistant's proposal also needs the byte-for-byte confirmation.
- **Generic; same path for the assistant; no migration, grant, limit or older control changed.** New permissions reach only roles that hold all; said.
- **No owner ruling taken.** "Clocked time alone" is correctly left as a decision: `withoutStorage` still admits a role only.

## Non-blocking (most important first)
- **N1. The warning about older records reaches the author only.** `recordAdditionTerms` says "The system does not know what you billed another way
  before". The approver's text says "A line is billed once; to bill it again, void the invoice". With a second person approving, they never read
  that a job billed on paper last month (CAD 500) can now be billed again. Two human confirmations still stand between that and a posting.
  Fix: in `documentGenerationSentence`, when the source type exists in the release before, add that its existing lines can be billed too.
- **N2. The approval warning was lost.** The new-record form says "The approval does not hold back billing: lines can be billed before the
  record is Open" (`component-registry.ts:2807`, OWNER-REPAIR-1 N6). An existing type with that approval gets the same ungated Bill lines from
  "Add to Jobs", and nothing says so: a Draft job nobody approved can be billed and its invoice issued. Fix: say it when the type has an
  approval. Test: offers for a type made with `openApproval`, then the invoice preview.
- **N3. The go-live stops work on a type in use, and the form does not say it** (record gap 2 admits it). Stock account routes belong to one
  release (`stock_document_routes`, 0169), so costed takes, put backs and receipts are refused until the owner confirms the accounts again. It
  is loud (`stockAccounting.valuedRefused`), never an unposted take. One sentence on the form is enough; this matters more here than for a new type.
- **N4. "Billed already" sees billing buttons only.** `billed()` looks at `bill` and `collect` buttons that name the type or its lines. A posting
  rule that credits revenue, a rate plan that drafts invoices, or a Raise button whose new record is billed is not seen: the invoice is offered.
  Example: Orders raised into Deliveries, CAD 120 billed there; Bill lines on the order drafts another CAD 120. I found no signed-in form that
  builds such a type with lines (booked records have no lines), so it needs the full Customize screen. The claim of `additions-billing-once`
  ("never given a second button that bills them again") is too wide. Fix: say what else bills or posts on the type, or narrow the claim.
- **N5. Return slips are listed.** `made` checks `slipEntityId` only, so an owner sees "Add to Jobs work lines return" with nothing possible in it.
  Claim 1 says slips are not listed; the unit test looks at the slip, not the return. Fix: also compare `returnEntityId`.
- N6. A slip confirmer who may not read the job could confirm a take before; with the cost link that take is refused
  (`ledger.costObjectUnavailable`). Loud, and right, but the form could say it.
- N7. With two line tables, one billed, the page says "already has billing of its lines" and the other table can never be billed from here.
- N8. "Customer" is any required link that is not an item or a location, so a purchase request offers "Charge · Supplier" for a customer invoice.
- N9. The invoice box is offered without asking the engine (`OFFERED`, not `judged`); two choices with the same words are offered and then refused
  with the general sentence.
- N10. "Jobs already collects costs" may name a type the author cannot open.
- N11. The change's title never names the type it adds to (gap 1): an approver's list shows "Customer bill ... and 17 more changes".

## Controls
- `additions-replay-compares-whole`, `additions-billing-once`, `additions-token-binds-choices`: genuine; each original text occurs once, and each
  mutation removes the protection it names (N4 on the claim's width). The token one removes an older protection that this packet relies on.
- `additions-existing-records-unchanged` is **not a product control**: it changes a row inside the test. It proves that the journey would notice,
  not that the product protects anything. The record says so openly. A product mutation is possible: let `addCostObjectLink` or
  `declareJournalCostObject` also change a field of the type, and kill it with the unit test "what an existing record stores is left exactly as it was".
- Not covered by any test: the approver's text for this change. No test reads it. Add one that expects the "From now on", "Attribute", clock and
  billing sentences. Also untested: a type with an approval, with two line tables, or with a slip waiting during the go-live.

## Join notes
- **OWNER-REPAIR-1: the branch already has the accepted product code.** The lane merged 59b663994. From there to 160379982 only the packet record
  and `test/postgres/owner-clicks-repair.test.ts` differ; `git diff 59b663994 160379982 -- apps packages db` is empty. So 160379982 brings no
  further `surface-runtime.ts` change; the differences there are from the older 48aeaf807, and they are in. `git merge-tree` is clean.
- **What to watch instead: BATCH-252 (322a6f4b9) still has 48aeaf807.** Merge 160379982 into the batch first, then this branch. Otherwise this
  branch carries the repair round 1 in unseen. After it, check in `surface-runtime.ts` that both survive: `taskRunsWithoutSections`
  (clock-only tasks) with the approval pages, and this packet's `isDeepStrictEqual(result.additions, additions)` check with `additionsAvailable`.
  Git merges that file without a conflict, so nobody will be asked. Run `surface-runtime-contract`, `surface-data-binding`, `owner-clicks-repair`.
- 11 files conflict with BATCH-252: `ci.yml`, `run-matrix.sh`, `package.json`, `reachability-producers.ts`, `app-server.ts`,
  `component-registry.ts`, `customization/src/index.ts`, `customization-service.ts`, `staff-field-preview.ts`, `ai-builder-parity`, `learn-tour`.
- `customization-service.ts`: keep every replay in the one `if`, all joined with `&&`: refund, additions, booked record, price rule, linked document.
  Losing one, or joining with `||`, refuses good changes.
- `component-registry.ts`: this branch moved the time and cost sentences into functions. The batch's words must win inside `timeEntryTerms`: "Time is
  not posted", not "not priced or posted", since labour rates (0220) are in the batch. The function now also prints on existing types.
- `staff-field-preview.ts` and `app-server.ts`: `booking` and `additions` must exclude each other in both files, in the control count and in the
  drafting choice. Neither branch knows the other's field.
- Shard 181 is taken in the batch (180 to 189 exist). Titles in `owner-clicks-repair.ts` ("7 more changes", "17 more changes"), the button count
  (19) and the parity modes must be counted again. APPROVAL-FORM-1 and AI-NEW-RECORD-1 edit the same places.
- After the join, open the Builder once and read the list of "Add to" sections: types the batch makes for other records may show up (as in N5).

## Not verified
Any test, control, compile or screen (reading only); the 602 MB and time figures; the form at a narrow width; the 35 ms per type with many types.
