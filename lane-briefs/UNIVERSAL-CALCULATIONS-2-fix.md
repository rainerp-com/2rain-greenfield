FIX LANE UNIVERSAL-CALCULATIONS-2. Continue branch packet/UNIVERSAL-CALCULATIONS-2 from its current tip (git fetch origin; git switch packet/UNIVERSAL-CALCULATIONS-2; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/UNIVERSAL-CALCULATIONS-1-fix.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
This fix is for branch packet/UNIVERSAL-CALCULATIONS-2 ONLY (packet 1 is accepted at ce22694b7 and being merged: do not change packet/UNIVERSAL-CALCULATIONS-1). ORCHESTRATOR RULINGS (owner delegated; record as taken): (1) slice (c) is NOT optional: build expressions as default values, as conditions (visibility, required, move guard) and as price/billing inputs; (2) linked reads within one save are ONE consistent snapshot: every formula on the draft sees the same value of the same linked field, and the snapshot is stored with the document at posting; (3) a formula containing a total CAN be a stored field: recomputed at save while the document is a draft, frozen at post/issue. Linked reads must be keyed by the LINK (the field that points), not by the linked field id alone: two links to one record type (bill-to and ship-to), a link to the header's own type and a self-link must each read their own record, with a test for each and a control. The posted-amounts rule must read the binding shape the compiler really emits (nested under item), be wired on the ordinary write path and every other write site, take the document lock when reading state, count every posted/issued state, and be proven by a PostgreSQL test that sees MODULE_POSTED_AMOUNT_FROZEN; replace the control that is not genuine.

===== REVIEW =====
VERDICT: REVISE 056e326366415158381307e230eface277eb85d4

Reviewed: origin/packet/UNIVERSAL-CALCULATIONS-2 at 056e326366415158381307e230eface277eb85d4, ONLY its diff beyond packet 1's tip (ce22694b79abd5abf10eac624a874cf478b5e1e6..056e32636). Merge-base with origin/main, origin/claude/batch-240 and origin/claude/batch-241 is 3071170a5acda7a1bd0b53bcec4081c6be1a32cc. The branch moved while I was reading (4cdf10887 -> 056e32636: two commits, controls re-pointed and the record); I re-read at the new tip. Read-only, nothing executed. No migration, no GRANT/REVOKE/SECURITY DEFINER line.

You are the fix lane. You have not seen this review. Fix S1-S4 on the same branch, each with a test and an expected-red control. Do not weaken any existing test, control or limit.

## Silent defects (fix these)

### S1 (HIGH, wrong stored amount) - a linked read is keyed by the linked FIELD id only, so two links to the same record type (or a link to the record's own type, or to its header's type) read the same value
Files: `packages/postgres-provider/src/module-runtime-interpreter.ts` `readHeaderOperands` (`out[fieldId] = record.values[fieldId]`, one flat object for every relation) and `deriveStoredDecimals` (`Object.assign(values, await readHeaderOperands(...))`); `packages/canonical-model/src/line-totals.ts` `evaluateDerivedField` `case 'path': read(term.fieldId)`; binder `linkReadRefusal` (~2546) has no refusal for it; `termFields` / `derivedOperandsChanged` also name a path by field id alone.

Why. Before this packet a `path` could only go through the one parent link, and the header path refuses `relation.targetEntity.targetId === lineEntityId`, so "no line field shares a header field id" held. A reference link has neither guarantee.

Failing scenarios.
(1) A contract with two links to Client, "Bill to" and "Ship to". `[Bill to].[Discount percent]` and `[Ship to].[Discount percent]` are both `path` terms with the same `fieldId`; `readHeaderOperands` writes both into `out[fieldId]`, the later relation wins, and BOTH formulas (in one formula or in two different fields of the record) store the same client's discount. No refusal, and the editor's sample inputs are also keyed `sample:<fieldId>`, so the check shows one box and agrees with the wrong number.
(2) A line whose parent is an Order and which also links to another Order ("Original order"): `header[Quantity]` and `[Original order].[Quantity]` collide the same way. This is exactly the shape of the G16 fixture `withReferenceLink()` whose refusal this packet replaced with an acceptance.
(3) A record linking to its own type (Client -> Parent client): `[Parent client].[Discount percent]` overwrites the record's OWN `Discount percent` in `values`, so every formula of the record that reads `[Discount percent]` silently computes from the parent's value, and editing the record's own field marks the linked read "changed".

Fix expected: key a linked read by relation AND field everywhere (the runtime's `values`, the evaluator's `path` read, `termFields`/`derivedOperandsChanged`/`changed`, the binder's exposure map, the preview's sample ids), or refuse at bind by name any formula set that reads the same field id through two relations or through a link to the record's own type. A PostgreSQL case for (1) (two clients, two different discounts, both stored right) and a unit case for (3); one control each.

### S2 (HIGH for claim 7) - the open-item half of the "posted amounts" rule never matches a real release
File: `packages/canonical-model/src/posted-amounts.ts` `postedAmountRules` reads `op.openItem.stateFieldId`, `op.openItem.states.draft`, `op.openItem.entityId`, `op.openItem.lines` at the top of the binding.

Why. The compiled binding an operation carries is `OpenItemOperationBinding` (`packages/canonical-model/src/open-item.ts` ~354): `{ bindingVersion, item: { entityId, stateFieldId, states, lines, ... } }` for issue/void/carry-in and `{ source: {...}, target: {...} }` for apply/unapply. There is no top-level `states`, so `isRecord(item.states)` is false for every real operation and no open-item rule is ever produced. The unit test builds its catalog by hand in a shape the compiler does not emit, which is why it is green.

Failing scenario. An issued invoice (open item) with a stored formula field: nothing the platform added refuses a write that recalculates it; only the pre-existing owner/compile guards stand, i.e. exactly the state before this packet, while the record claims a platform rule.

Fix expected: read `item` (and `source`/`target`) of the real binding; build the unit test's catalog by compiling a real package (or `OpenItemOperationBinding.parse` each hand-built entry) so a shape drift reds.

### S3 (HIGH for claim 7) - the rule is not wired on the ordinary write path
File: `module-runtime-interpreter.ts` ~2246, the main create/update/transition path: `deriveStoredDecimals(client, currentStorage, currentEntity, request.definition, await resolveStoredValues(...))` passes no `postedRulesFor(...)`, and its `refuseDerivedOverflow(derived.overflow, derived.zoneMismatch)` (~2291) never sees `frozen`. The record says "wired at all five derive sites"; four are (two composite line creates, `rederiveLine`, the quantity-entries path in `prepareMutationOnClient`).

Failing scenario. A posted document type without quantity entries has an operation that passes the compile guard while posted (a transition out of the posted state that carries a patch, e.g. "Mark delivered" with a field a stored formula reads). The write goes through ~2246, `posted` is false, the stored amount is rewritten.

Fix expected: pass the rules at that site and raise `frozen` there; add a PostgreSQL case that goes through this path.

### S4 (MEDIUM) - the rule that IS wired has holes
- No lock: `documentIsPosted` reads the document row with a plain `SELECT ... LIMIT 1` (and a line's own row unlocked) before any header lock. A line write that reads "draft" while the posting transaction commits stores a recalculated line under a posted document. Read the document under the same lock the header read uses (FOR NO KEY UPDATE, existing lock order: own row, then header) or FOR SHARE.
- A document posting counts as posted only in exactly `state.to`. Any later state of the lifecycle (reversed, closed, paid, void) is "not posted" and recalculates. Treat every state other than `state.from`/the initial one as posted, as the open-item rule does, or state the list.
- Nothing proves the runtime refusal: `MODULE_POSTED_AMOUNT_FROZEN` appears in no test. Deleting `if (posted) frozen ??= field.fieldId` or any `postedRulesFor` argument reds nothing. "No fixture holds a posted document with stored formulas" is the work, not a reason: add one (document posting AND open item, header AND line, header-change re-derive of lines) and controls that remove the refusal.
- Scope note to put in the record: the rule covers stored formula fields only. Derived totals ((b), computed on read) over a posted document's lines or over records linking to it are not frozen by anything in this packet; say what protects them (the compile-forced line freeze) and what does not (totals over the records LINKING to a posted document).
- When S2 is fixed the rule becomes live for issued items: check that settlement/apply/void writes, which change core-written fields in non-draft states, do not now hit `MODULE_POSTED_AMOUNT_FROZEN` through a stored formula reading applied/balance; decide and record it.

## Low

- L1. Snapshot is per formula, not per record. A link-only formula (`[Client].[Discount percent]`) is evaluated at create and never again (`derivedOperandsChanged` never sees a linked field change), while a formula mixing an own field with a linked read re-reads the client fresh whenever that own field is edited. After the client's discount changes, one draft contract can hold 10% in its copy field and 15% inside its amount. The review sentence "(read when this record is saved)" is not what happens. Either re-read all linked reads of the record together whenever any is re-read, or word the sentence exactly.
- L2. Authority: the linked record is read with the server's access and the company predicate only; the bind-time check is role-to-field (`exposureRefusal`), not writer-to-record. G16 amendment 6 refused reference links because the linked record is "a separate record, its own grant". If any record-level read restriction exists (or arrives), a writer who can name a client id stores that client's number. Say in the record what makes this safe today.
- L3. `link-read` relies on "a link a formula reads has no set-later operation". Add a unit case for the other order: a link that ALREADY has a set-later operation, then a formula reading it is drafted; the compile must refuse or drop the operation.
- L4. `sum([Lines].[X])` places a total named "Sum of X (Lines)". A record that already has a total with that label (from an earlier formula, or an owner's filtered total given that name) either collides or is silently reused; check which, and refuse or reuse only when the definition is identical.
- L5. A total over a line value that reads a linked record (`sum` of line weights where weight = `[Item].[Weight]` x qty) is refused with "can only be shown on Item" (`headerExposed` now carries link reads). Loud, but it removes an obvious use; decide.

## Announce-themselves

- (c) (formulas as defaults, conditions, price/billing inputs) is NOT built; the record says so and asks for a charter. The packet is three of four slices.
- (d) has no PostgreSQL proof (record says so).
- Rung 128 (`LINK_READ_OPERATION_READER`): renumber at integration; 127 already collides.
- Record-claim head 2439e2730, tip 056e32636; base given as packet 1's tip.
- `test/unit/g16-linked-reads-s2.test.ts` C4 and item-1 cases were rewritten from "any reference-link read is refused" to "a field the linked record lacks is refused"; ordered by the charter, but it is a changed existing test: the orchestrator should know.
- Shared files touched again (`reader-rungs.ts`, `document-posting-engines.ts`, `render.ts`, `targets.ts`, `package.json`, `repository-hygiene.test.ts`, `reachability-producers.ts`); regen at integration. I did not see the PostgreSQL file's shard entry in this diff; confirm with `regen-shared --check`.
- Money cannot be read through a link (refused, loud): the brief's "item price from the item record" is still not possible.

## Controls

- `link-read-in-company`: genuine (removes the company predicate shared with the header read).
- `read-link-not-relinkable`: genuine but indirect: it flips the registry default for EVERY unclassified dependent; fine as a kill, see L3 for the missing order.
- `aggregate-totals-the-named-field`: genuine, editor level only (the parser's choice of field).
- `issued-document-counts-as-posted`: NOT genuine for claim 7. It mutates a pure function and kills a test whose catalog has a shape no release has (S2); the runtime refusal has no control at all (S4).
- G16 `parent-relation-only`: re-pointed to `source.entity.targetId !== linkedId` (new link branch). The old protection it named (`relation.ownership !== 'parentScopedChild'` on the header branch) now has no control; add one.
- G16 `header-read-closure`, `line-reads-header-under-lock`, `header-write-whole-or-nothing`; packet-1 `preview-reads-the-placed-declaration`, `ambiguous-field-name-refused`: re-pointed at reshaped lines, same protections (read each mutation).

## Generic?

(a) and (b): yes. Same `path` term and `addDerivedValue` member, any owner-built record, listed to the AI drafter (`linkFields`, `collections`), drafted through `service.draft`; (b) is one changeSet of existing members. (d) is a platform rule keyed on the generic document-posting/open-item bindings, which is the right place, once it works. No tenant crossing found; company predicate kept on the link read.

## Rulings the packet made for the owner

- Linked reads are snapshots with no propagation: a client's discount change never reaches existing draft contracts unless a formula operand is edited (and then only that formula, L1).
- A formula containing a total is a new read-time value, never a stored field; so a stored money field (the one a posting or an invoice total reads) cannot be a formula over line sums.
- (c) skipped as "a design decision, not a slice".
- "Posted" for a document posting = exactly the posted state; for an open item = every state but draft.

## Framing

The template's question fit this packet; it did not change what I looked for beyond making me check the posted-amount claim against real binding shapes.
