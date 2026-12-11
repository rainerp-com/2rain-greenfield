# SERVICE-DIST-GAPS · Handyman, distribution and logistics built entirely in Customize

Status: AMENDED (design read applied)

Design note and slice plan only; no product code. Cloud lane, 2026-12-10; amended 2026-12-11 from the design read
`docs/execution/reviews/SERVICE-DIST-GAPS-DESIGN-design-read.md` (A1-A21 and the orchestrator ruling; table in §7).
Base `origin/main` `aae9fe1a` (migration top `0137`). Packet record: `docs/execution/packets/SERVICE-DIST-GAPS-DESIGN.md`.
Sources, each on its branch: `docs/execution/audits/HANDYMAN-CUSTOMIZE-GAPS.md` + `test/unit/handyman-discovery.test.ts`
(`packet/HANDYMAN-AUDIT-1`, steps H..), `DIST-CUSTOMIZE-GAPS.md` + `dist-discovery.test.ts` (`packet/DIST-AUDIT-1`, steps
M/C/S/P/I/K/N..), `LOGISTICS-CUSTOMIZE-GAPS.md` + `logistics-discovery.test.ts` (`packet/LOGISTICS-AUDIT-1`, steps L..),
and `FAB-PROJECT-GAPS.md` (`packet/FAB-GAPS-2`). Owner rule: reuse a Customize block, else add **one generic block** with
a screen form and a drafter entry; no one-off screens; hand-typed JSON does not count as closed. The design read did not
open the audit docs or discovery tests; every "Flips" line below is the note author's reading of those tests.

## 0. In plain words (for the owner)

A handyman, a distributor and a trucking company can each already set up their records, their people and trucks, a
dispatch board, a map, a clock, photos, estimates the customer approves, an invoice that posts and cash. What they
cannot do is the part that runs the day. This note lists 19 rows, but **about 15 are new building blocks**: card payment
(S15) is X15's own slice 3, customer messages (S18) are X16, units (S7) are X39, and S19 is a defect fix. In the order
you would hit them:

- **Who does what:** "My jobs" / "My stops" for the person signed in (S3); the right technician or truck by skill
  **and** area **and** size (S2); a place's opening hours as a time of day (S4); the day's stops put in a sensible order
  with arrival windows, load and travel time (S5).
- **Getting the work in:** a public "Request a visit / Request a pickup" form on your website (S1). This reopens
  PORTAL-KIOSK's door D3 ("no anonymous intake"), which only you can do.
- **Money:** a price looked up from a table (S6); a rule that stops work for a customer on credit hold or over a limit,
  or a release past what a contract has left (S10); card payment (X15 slice 3); a counter receipt (S14); "under
  warranty" and "callback within 30 days" as a yes/no value a billing rule can read (S16).
- **Stock:** parts from the van on a job that also has a staff approval (S12a: **stays refused** until a safety
  interlock is designed, A1); a transfer that also puts stock in at the other warehouse (S12b); boxes on the receiving,
  shipping, counting and payment records, and links from your orders to your own records (S8a-d); units (X39); lot
  and serial numbers (S9, its own design note); a back-order list (S11).
- **One thing makes the next:** a job raises its return visit (S13c, first), a job raises a purchase order (S13a), a
  return raises a credit (S13b); a plan raises the next visit by itself (S17); customer messages (X16).

**Already designed or being built elsewhere, so not redesigned here:** totals beside a time clock, actual hours, parts
with cost, time-and-materials billing, totals of only some stages (FAB-GAPS-3); totals of totals (ROLLUPS-S1); a
Gantt timeline (TIMELINE-VIEW-S1); a move that waits for a linked record (CROSS-RECORD-RULES-S1); shifts and days off
(SHIFTS-S1); lines onto an invoice (X5-DOCGEN-2); no-charge and percent-off rules, including "warranty by a record
condition" and "callback within 30 days" (BILLING-RULES-S1, `BILLING-RULES.md:12, :69, :135, :361-371`); a linked
record moving with it (LINKED-STEP-MOVE-S1); list search (LIST-SEARCH-1); customer approve/upload/sign links (X14);
card collection in Customize (X15 slice 3); customer messages (X16 M1-M6); units (X39 slices 1-3); a lane rate and
agreement prices as rows (G15-PRICE-SELECTION); route optimisation (packet/ROUTES-1, reconciled under S5).

**Two things only you can decide (§5):** the distributor freeze (R2, `current-plan.md:6`); and a public form on the
internet (S1). S19 is a defect fix and does **not** wait for R2.

## 1. Corrections found while grounding in code

1. **Credit hold on the built-in sale order already works** (dist S05 is the wrong probe). First-party Confirm refuses a
   customer on hold or over the limit: `packages/postgres-provider/src/receivables-capability-executor.ts:103-112`
   (`customerOnHold`, `creditLimitExceeded`; codes at `:68-69`), reading `party_credit_limit` / `party_credit_hold` at
   `:121-122` (`:118-123` names the fields). The real gap is a credit rule on a record type the owner built: S10.
2. **"One match rule per booking" is the schema, not a drafter limit:** a hold binding has one `resourceEligibility`
   (`packages/canonical-model/src/booking-binding-schema.ts:18-31`, `:52`; read singular at `booking.ts:430`); a second
   declare is refused because `t.current` is set (`packages/customization/src/booking-rules.ts:521-522`). Numbers are
   refused because the candidate field must be text or choice (`booking.ts:317-322`). Eligibility is also evaluated
   **in SQL** on one condition (`db/migrations/0091_booking_resource_eligibility.sql:36-57, :124-148, :161+, :339-394`):
   S2 needs a migration (A8).
3. **"Mine" needs the link shown as a column**, and the list shows 16 columns (`apply/shared.ts:71`; check at
   `apply/list-view.ts:453-459`, and a second guard that refuses removing that column, `:213-228`, whose comment says why:
   "the reader floor is judged from it"). "Mine" must be a to-one link whose target is a worker account (`:447-452`).
4. The workflow runner is **off** for real companies (`docs/design-notes/X42-RUNNER-ON.md:23`; that note still says X4 is
   "not on main", which is stale: X4 is on main). Every block that acts on a date or by itself (S17) waits for X42 S3-S5
   merged (S4 is not). Date and condition triggers exist on main (`schemas.ts:3622` `scheduledOnField`, `:3705`
   `conditionOnRecord`, migrations 0097/0098).
5. PORTAL-KIOSK's create form (`addCustomerPortalForm`, PR #238 §3.2) is for **enrolled, named contacts only**
   ("no anonymous intake", its door D3, `PORTAL-KIOSK.md:904-906` on `packet/PORTAL-KIOSK-DESIGN`).
6. **Line stock beside an approval is a gate, not a drafter limit** (design read W4): the refusal at
   `apply/line-stock.ts:262-264` (sentence `:82-83`) is PARTS-FROM-STOCK rule L11 / amendment A4 with its must-stay-red
   control C16 (`PARTS-FROM-STOCK.md:390, :417, :605, :632`), backed by compiler guardability
   (`packages/compiler/src/workflows.ts:204-234`).
7. **Move-bound rules exist** (design read W3): `formula-validation-bindings.ts:733-746` already binds transition guards
   to moves (X3-GUARDED-MOVES). What S10 lacks is a guard that reads a linked or party total under a lock.
8. **S4 needs no allow-list edit:** the canonical `timeFieldType` exists and maps to `time(0) without time zone`
   (`packages/compiler/src/storage.ts:127-134`), which `module-storage-materializer.ts:69-81` already allows.

## 2. Rules for every slice

- **Shared files (A17).** Every slice adds to `packages/customization/src/patch.ts`, `ai-draft-kinds.ts` and
  `packages/canonical-model/src/reader-rungs.ts`. All three are add-only; rungs are renumbered at merge
  (`scripts/renumber-rungs.mjs`). Slices that share a rung family: S2 and S3b both take a query rung; S6a, S13 and S16
  an operation rung. Two slices that both add a rung are serial at integration, not at build.
- **Dependencies (A18)** read "merged on main" with the state on 2026-12-11. Merged: X15-CARD-PAYMENTS-S1, X5-DOCGEN-1,
  G16 (slice 1, one consumer), X31, PARTS-FROM-STOCK-1, X39-UNITS-S1, X42-S0, X42-S2, G15-PRICE-SELECTION (design),
  LIST-SEARCH-1. Not merged: FAB-GAPS-3, ROLLUPS-S1, BILLING-RULES-S1, CROSS-RECORD-RULES-S1, X5-DOCGEN-2 (holds
  migration 0138), CUSTOMIZE-FORMS-1/2, PORTAL-KIOSK, X16, X42-S3..S5, SHIFTS-S1, TIMELINE-VIEW-S1,
  LINKED-STEP-MOVE-S1, G4-S1/S2.
- **One migration per slice at most (A19)**, stated in each block's **Mig.** line and in §6's column; numbered after
  main's last, renumbered at merge (`scripts/renumber-migrations.mjs`).
- **AI (A20).** Every block has two lines: **Drafter** (the AI proposes the block from the owner's words; a person
  approves the diff before it applies) and **Assistant** (what the in-app assistant may do with the block at run time
  by default, which owner settings restrict it, and the Recommended preset). Text typed by a customer or the public is
  untrusted data to the assistant, never instructions.
- **Critical slices (A21)** name the silent harm and one discriminating red (`AGENTS.md` §5). A design read is owed
  before every Critical slice is built, except the five the orchestrator ruled buildable in wave 1 (§6).
- Never weaken a gate: a block that would lift a refusal that is a control (L11/C16; D3) keeps the refusal until its
  replacement and its red exist.

## 3. The blocks

Format per block: serves (H handyman, D distribution, L logistics; R rental, F fabrication also use it) · patch kind ·
compiler / runtime / SQL · Critical · migration · size · depends on (merged on main) · form + drafter + assistant ·
discovery steps it flips. "Rung" = a new reader rung (an older runtime refuses the release by name).

### S3a · "Mine" without a column — H L (R F) · wave 1
- **Kind:** `saveListView` filter `{ field, viewer: 'currentUser' }` (unchanged shape) no longer needs the link shown.
- **Replace the column rule, do not drop it (A5).** Today the link's column sets the list's reader floor
  (`list-view.ts:213-214`). After S3a, the floor is judged from the view's **filter** links as well as its columns: the
  compiled list carries the filter's relation in its read set, so a reader that cannot evaluate the link refuses the
  release exactly as it would for the column. The remove-column guard (`:213-228`) becomes a remove-**link** guard: a
  view's mine link may leave the columns; removing or archiving the link itself while a view filters on it is refused.
  The worker-link rule (`:447-452`) is unchanged.
- **Runtime/SQL:** none (the filter already compiles to a relation predicate on the current account). **Critical:** yes
  (a list read; company isolation): silent harm = a row of another person or company shown under "mine"; red = with
  the column hidden, a technician's "My jobs" lists only rows whose Technician link is that technician (another
  technician's job and another company's job absent). **Mig.** none. **Size S.** **Depends:** none.
- **Form:** "Show only mine" lists worker links whether or not they are columns. **Drafter:** same catalog; a person
  approves the diff. **Assistant:** may read the view as the signed-in person; no setting needed (read only).
- **Flips:** H15 (`CUSTOMIZE_LIST_VIEW_INVALID … column first` → accepted, compiles), L34 (same); H15b re-pointed to
  assert the 16-column list still filters.

### S3b · "Mine" through one link — H L (R F) · wave 1, after S3a
- **Kind:** `mine: { relationId, through: relationId }`: `through` = one to-one link on the listed type whose target has
  the worker link (Stop → Trip → Driver). A **new G16 consumer** (G16 slice 1 has one consumer, validation rules): the
  list query gains one join in the reader's company. **Reds (A5):** hop target not readable by the viewer ⇒ the view is
  empty (never a wider read); another company's Trip ⇒ empty. **Critical:** yes (linked read). **Mig.** none. Query
  rung (shares the family with S2). **Size M.** **Depends:** S3a. **Form/Drafter/Assistant:** as S3a, picker adds
  "worker of the linked {Trip}". **Flips:** L34b (`Only a link to your workers…` → accepted, compiles).

### S4 · Time-of-day field type — L H D (R) · wave 1
- **Kind:** `addField` `type: 'timeOfDay'` (a wall-clock time at the place, no date, no zone; minute precision).
- **Grounding (A6):** maps to the existing canonical `timeFieldType` (seconds), stored as `time(0) without time zone`,
  which the materializer already allows (§1.8): **no allow-list edit, no Critical file**. It sits beside
  `addDateTimeField` (`patch.ts:460`) without overlap: dateTime is an instant with a zone source; timeOfDay has neither
  date nor zone and is never converted. A time of day is entered and shown as HH:MM. It sorts in lists; arithmetic on
  it (`time − time`) is not in S4 (S16/derived values later).
- **Critical:** no (no money, bookings, permissions, signing or stock; no Critical path). **Mig.** none (release
  storage). Field reader rung if the reader floor needs one. **Size S.** **Depends:** none.
- **Form:** one more type in *Add a field* ("Time of day"). **Drafter:** "time of day" in the field-type catalog; a
  person approves the diff. **Assistant:** may fill the field like any other field under the record's own permission.
- **Flips:** L04 (`field.type: Invalid option…` → accepted, compiles); used later by S1 and S5.

### S13c · Raise a record of the same type (return visit) — H L D (R F) · wave 1
- **Kind:** `declareDocumentGeneration` `create` with source = target (a Job raises its return-visit Job) and a back
  link from the raised record to its source. Today refused at `document-generation.ts:338-339` ("cannot raise itself").
- **Bound (A4):** one raise per source record and declaration (the existing once-per-source generation key; a second
  press refuses); **no chain**: a record that was itself raised by a same-type declaration cannot raise through that
  declaration; S17 may not drive a same-type raise (S17's own design must keep this). The back link must be an optional
  reference from the type to itself. Everything else of the `create` target rules (company-owned, not a line, active)
  is unchanged.
- **Critical:** yes (records and permissions): silent harm = a raised record created without the target's create
  permission, or a chain of raises; reds = a second raise from the same source refused; a raise from a raised record
  refused; a raise by a person without the type's create permission refused. **Mig.** none. **Size S.**
  **Depends:** none (X5-DOCGEN-2 shares `document-generation.ts`: whichever merges second re-merges; no overlap in
  meaning — that is the `bill` target).
- **Form:** the existing "Raise another record" form admits the same type with its self-link. **Drafter:** the target
  catalog lists the source type when it has a self-link; a person approves the diff. **Assistant:** may raise a Draft
  by default; it never moves the raised record past its landing state. Setting: "Let the assistant raise records"
  (Recommended: on, Draft only).
- **Flips:** H29 (return visit) and L68 (return trip) → accepted, compiles.

### S13a · Raise a built-in record — H D L (R F)
- Target may be a built-in PO, SO or customer credit, created **through its own create operation** with header and
  lines mapped field to field (never a posting, an issue or a confirm: the record lands in Draft). **Critical:** money,
  permissions; red = a raised PO without the PO create permission is refused. **Mig.** none. **Size M.** **Depends:**
  X5-DOCGEN-2 merged; needs its own section rewrite before build (ruling). **Assistant:** raises a Draft only.
  **Flips:** H27, P08.

### S13b · Raise from a built-in record — D (R)
- Source may be a built-in header (SO line → PO for drop ship; return → credit). **Depends:** S8d, S13a, R2 (Q1).
  Needs its own section rewrite before build. **Flips:** S09, S10, S11.

### S14 · Receipt document kind — D H (R) · wave 1
- **Kind:** `addDocumentTemplateRevision` `documentKind: 'receipt'` (enum at `document-template-schema.ts:18-25`),
  narrow layout (till width). Printable from a record type the owner built (a counter sale, a payment-like record).
  **Printable from the built-in payment needs S8b** (payment is tier B); not in S14. **Critical:** no (a printed
  document; no posting, no signing). **Mig.** none. **Size S.** **Depends:** none. Not gated on R2: a receipt is used
  by the handyman too.
- **Form:** "Receipt" in the document-kind choice. **Drafter:** "receipt" in the kind catalog; a person approves the
  diff. **Assistant:** may print or e-mail a receipt the person could print themself.
- **Flips:** K01 (`documentKind: Invalid option…` → accepted, compiles).

### S19 · Approval on a built-in move (defect) — D (all) · wave 1
- S04 applies and then fails compile with `COMPILER_PERMISSION_EVALUATOR_UNBOUND` (`packages/compiler/src/
  conformance.ts:2163`) for `sales_order_approve_confirm_order`, while P02 on the PO compiles. Find why the SO approval
  permission gets no evaluator; fix and test both. A defect packet, not a new distributor feature: runs now (A14).
- **Critical:** yes (permissions): silent harm = an approval permission bound to the wrong evaluator (approval passes
  for a person without it); red = the SO approve permission refuses a person without it and admits one with it.
  **Mig.** none. **Size S.** **Form/Drafter:** unchanged (the approval form already offers it). **Assistant:** never
  approves (approvals are a person's). **Flips:** S04 (compile refuses → compiles).

### S16 · Condition values: a stored yes/no — H D L (R F)
- **Kind (A7):** `addDerivedValue` expression kind `condition`: a yes/no value whose `if` is the **existing**
  `ValidationPredicate` / `ConditionPredicateSchema` (`schemas.ts:3700-3703`: comparison, not/all/any, literal | field |
  path, three-valued), the grammar BILLING-RULES `when` and CROSS-RECORD-RULES `showFieldWhen` use. No new compare
  grammar. What remains after BILLING-RULES: a **stored** yes/no others can read (lists, filters, rules, S17).
- **Critical:** no by itself; **Critical (money)** in the slice in which a billing rule, guard or S17 trigger reads it,
  with one red: warranty ended the day before Opened ⇒ charged; blank warranty date ⇒ charged. **Mig.** none.
  Operation rung. **Size M.** **Depends:** none; serial before S6a (derived-value files). **Drafter:** the condition
  from the owner's words; a person approves. **Assistant:** reads it; never sets it (it is derived).
- **Flips:** H31 (`Invalid discriminator value…` → accepted, compiles); H30 closes with BILLING-RULES.

### S2 · Match rules: several, any-of, at least — H L (R F)
- **Kind:** `declareResourceEligibility` revision: `conditions` (1-4, all must hold), each with `match: 'equals' | 'anyOf'
  | 'atLeast' | 'atMost'` and `required` per condition. `anyOf` = the work's choice is one of the candidate's
  multi-select or child rows; `atLeast/atMost` compare a decimal/quantity of the same unit.
- **SQL (A8, W1):** eligibility is evaluated in SQL on one condition (§1.2). A numbered migration replaces
  `booking_eligible`, `booking_check_eligibility`, `booking_solve_eligible` and the offers read to AND the conditions.
  **Live holds:** a rule that gains a condition applies to holds confirmed after the release; existing holds are not
  re-judged (a re-check at confirm only). The one-rule-set-per-slot check (`booking.ts:450-453`) stays.
- **Critical:** bookings: silent harm = an ineligible resource booked; red = a 13-ton trip on a 10-ton truck refused by
  the commitment trigger, not only the offers read. **Mig.** 1. **Size M-L.** Query + operation rungs. **Depends:**
  none (ROLLUPS-S1 merged for a total as the compared value). Serial with other migration slices.
- **Form:** "Who can be booked" gains *Add another rule* and the match choice. **Drafter:** eligibility catalog lists
  number fields. **Assistant:** may propose a resource the rules admit; it cannot book one they refuse.
- **Flips:** H10b, L28b → accepted, compiles; new H10c.

### S12a · Line stock beside an approval — H D (R F) · REDESIGN until A1's interlock exists
- **A1:** L11 is not lifted. First design the interlock: how an approval-executed move runs the line-stock reopen guard
  and the line-edit rule (what changes in `packages/compiler/src/workflows.ts:204-234`). C16 stays for every other
  foreign mover; one more red for the approval case (approve a Reopen while a slip is Ready: refused, slip still equals
  the lines). Until then **H25 stays refused** with today's sentence.

### S12b · Put in at a second place (transfer) — D L (H R F)
- **Kind:** `declareLineStock` `putIn: { locationLinkId }`: one slip takes at From and puts in at To.
- **A2, owed before build:** cite the kernel path that posts a take and a put-in from one source in one posting
  (`PARTS-FROM-STOCK.md:80`: a source record posts once), or declare the migration; state valuation at the destination
  and what R2 (LOCATIONS-2 parked) allows. **Critical:** stock: silent harm = stock taken twice or not put in; red = To
  balance rises by exactly the From fall. **Mig.** 0 or 1, decided by A2. **Depends:** CUSTOMIZE-FORMS-1, FAB-GAPS-3 F5
  merged. **Drafter:** proposes the put-in link. **Assistant:** proposes; a person posts. **Flips:** S08, new I04b.

### S8 · Side fields and links on built-in records — D L (H R F), split (A15)
- **S8a:** PR #155 (G4-S1/S2) re-cut from main as it is. **S8b:** a side record on the document headers (goods receipt,
  shipment, stock count, payment, price list) — a one-to-one table keyed by the built-in row, written by the generic
  update only, never read by the capability (plan §10.6). **S8c:** PO/SO lines. **S8d:** links from built-ins to
  owner-built types (`apply/link.ts:53` lifted for these targets).
- Each names its edit to `test/architecture/first-party-names.baseline.json` and the materializer (both Critical
  pathspecs) and one RLS red: a side row is readable only where its parent is. **Critical:** storage; silent harm = a
  side row read across companies. **Mig.** none numbered (release storage). **Size** M each. **Depends:** S8a first.
  **Drafter:** unchanged pickers; **Assistant:** edits side fields under the parent's update permission.
- **Flips:** P06, I01, K05, M12, S02, M07-M09, L02, C05, P04, K04, L69.

### S6 · Look up a price, bill a usage, several plans — L H D (R F), split (A9)
- **Reconcile with G15-PRICE-SELECTION (A9):** S6a is **G15's selector offered on owner-built types plus band keys**
  (weight from/to, distance from/to), not a third selector: G15's ambiguity refusal (`PRICE_ROW_AMBIGUOUS`) replaces
  "highest priority wins", and G15's freeze (price + winning row + basis) is the stored copy, taken at a named move and
  never re-read. **S6b:** `bindRatePlan` `source.kind: 'usage'`. **S6c:** several plans per record type: lifting "one
  plan per record type" (`apply/billing-binding.ts:245-248`) needs a control that two plans cannot bill the same
  quantity twice (A4), with its red.
- **Critical:** money: silent harm = a price re-read after the freeze; red = the rate row changes after the move and the
  stored price does not. **Mig.** none for S6a/S6b (citation owed in S6a's section rewrite); S6c 0. **Depends:** S16,
  BILLING-RULES-S1 and X5-DOCGEN-2 merged (shared `apply/billing-binding.ts`). **Drafter:** rate-like types catalog.
  **Assistant:** reads prices; never overrides a frozen price. **Flips:** L15, L14, L13b, H28b, C11/P05.

### S10 · Limit rules: credit and "what is left" — H L D (R F)
- **Kind:** `addLimitRule`: `when` (create, or named moves), `amount`, `limit` = `{ credit: partyLinkId }` (same reads as
  first-party Confirm, §1.1) or `{ remaining: linkId, total }`. Move binding exists (§1.7); the new part is a guard that
  reads a linked or party total **under a lock** (the move locks the linked parent first).
- **Critical:** money: silent harm = two releases both pass; red = two concurrent releases past Remaining: one
  refused. **Mig.** 1 (a definer read of the party's open balance; RLS-safe). **Size M-L.** **Depends:** S8d,
  CROSS-RECORD-RULES-S1 (its linked read and lock), and **ROLLUPS-S1b** (ROLLUPS refuses a validation rule on a nested
  total until 1b, `ROLLUPS.md:109-111, :167`) merged. **Drafter:** limit catalog. **Assistant:** never overrides a
  limit. **Flips:** C10, new H47.

### S11 · Open quantity and the back-order list — D (L R)
- **A13:** `remaining` is built on X31 progress (`platform.progress_remaining`, migrations 0114/0115), not a new derived
  kind, unless the section rewrite shows what X31 lacks. **Critical:** no while nothing guards on it. **Mig.** none.
  **Depends:** S8c; R2 (Q1). **Form:** list filter "has remaining". **Drafter:** list catalog; **Assistant:** read
  only. **Flips:** S06, S03 (refusal text "Use the Back orders list; built-in stages are fixed").

### S1 · Public request form — H L D (R F) · needs owner Q2 and a section rewrite
- **A3:** no anonymous writer on `north_star_portal`. Following PORTAL-KIOSK's one role, origin and cookie per audience
  (its A1/A3), a `public` audience gets its own role and a purpose-built writer, listed in the S-C1 effective-privilege
  allowlist. P4's controls are re-keyed per form and per IP (no account): numbers owed in the rewrite (rate, daily cap,
  body size, files ≤ 4 images) with their reds. No customer is matched automatically; staff *Accept* is a person.
  **D3 is reopened by the owner only.** **Critical:** permissions: silent harm = a record past the cap; red = the
  cap+1th submission in a day refused. **Mig.** 1. **Depends:** PORTAL-KIOSK G0, P1, P2, P4 and FILES-STAGING-1
  merged. **Drafter:** choice over record types with a create and a lifecycle. **Assistant:** text typed by the public
  is untrusted data, never instructions; Accept is a person. **Flips:** H06, L18.

### S5 · The day's route — L H D (R) · needs a section rewrite
- **A10:** packet/ROUTES-1 (ADR draft 2026-11-21, owner approved the capability) designs a first-party Dispatch pack
  with road times and a solver; S5 is a generic Customize block with straight-line distance. **S5 stands** as the
  building block (the owner's Customize rule); ROUTES-1's solver may later sit behind it as a connector. ROUTES-1's
  finding carries over: route order needs **one atomic writer**; S5's *Apply* writes sequence and ETA in one
  transaction that locks the group record first, and a stale stop refuses the whole batch (the rewrite shows this).
- **Critical:** no (writes two fields under the record's update permission). **Mig.** none. **Size L.**
  **Depends:** S3a, S4 (serial after both). **Drafter:** proposes the block. **Assistant:** may *Propose order*; *Apply*
  is an owner setting (Recommended: a person applies). **Flips:** L39, H14 (no distributor step).

### S17 · Repeat and due — H D L (R F) · needs a section rewrite
- **A11:** first show why `saveWorkflow` with the existing `scheduledOnField` / `conditionOnRecord` triggers (0097/0098)
  plus an S13 raise step does not serve, and whether an existing once-only key does (0060 `generated_document_sources`
  is to be read; 0070 is per writer transaction, so it does not) before adding a member or `recurrence_occurrences`.
  Preferred: one form + drafter that writes a workflow. **Critical:** yes because a raised Job may book and a raise
  creates records: red = a double fire raises once. **Mig.** 0 or 1 by A11. **Depends:** X42 S3-S5, S13c, S16
  merged. **Assistant:** pause/resume a plan is an owner setting (Recommended: a person). Never drives a same-type
  chain (S13c). **Flips:** H42, C12, L55, I05.

### S9 · Lot and serial numbers — D (L R F) · leaves this plan
- Dimension set v2 across postings, balances, reservations, counts, receipts, shipments and line stock: **its own design
  note and read** (ruling). **Drafter/Assistant:** owed in that note. Kept here only for its flips: M11, M07-M09.

### References, not slices of this packet (A12, A14)
- **S15 → X15 slice 3** (`X15-CARD-PAYMENTS.md:17-32, :102-112`: `declareCardCollection` in Customize). 0117 pins
  `currency = 'CAD'` (`0117_hosted_card_collection.sql:56`). Flips H39, K02, L65 there.
- **S18 → X16** M1-M5 (delivery, consent, opt-out, standing approval). Quiet hours, if X16 lacks them, is an amendment
  to X16, not a block here. Flips H44, N01, L47 there.
- **S7 → X39 slices 1-3** (`X39-UNITS.md:148-160`), plus G4-S1's exact decimal (S8a). Flips M05b, M06 there.

## 4. Not designed here, and why

- **Driver and technician pay** (L51): payroll is a money and identity one-way door; its own design, after SHIFTS and
  FAB-GAPS-3 F4. **Statements** (L64, D F08): X38-STATEMENTS + REPORTS-HOME (#34). **One invoice per customer per month**
  (L63): X5 slice 3. **Signing on the driver's phone** (L44c): X14. **Photos before Finish** (H19, L45):
  CROSS-RECORD-RULES. **Hours of service** (L52): ROLLUPS date-time windows.

## 5. Owner questions (each has a recommendation)

1. **R2 freeze.** S11, S9 and S13b serve only the distributor; S12b and S13b's drop-ship/returns uses are R2's parked
   RETURNS and SPECIAL-ORDER + DROP-SHIP. *Recommend lifting R2 for these as Customize blocks* after the H and L blocks.
   S19 (a defect) and S14 (also the handyman's) do not wait.
2. **Public form (S1):** reopens D3. *Recommend* yes, with its own audience role, no automatic customer match, no diary
   shown, per-form and per-IP caps, staff Accept.
3. **Frozen price (S6a):** *recommend* G15's freeze (taken once at a named move, never re-read).
4. **Route distances (S5):** *recommend* straight line × 1.3 now; ROUTES-1's road times later as a connector.

## 6. Slice plan (A14, A16, A18, A19)

Order: first the slices that can truly start together and unblock the most target businesses; then the ones whose
sections are rewritten; then the externally gated ones. **Parallel** = its own files, no migration, no shared rung
family; **serial** = shares one of those with the slice named.

| # | Slice | Biz | Size | Critical | Mig. | Depends on (merged on main) | Runs |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | S4 time of day | L H D | S | no | 0 | — | parallel |
| 2 | S13c raise same type | H L D | S | yes (records, permissions) | 0 | — | parallel (re-merge after X5-DOCGEN-2) |
| 3 | S3a "mine" without a column | H L | S | yes (isolation) | 0 | — | parallel |
| 4 | S14 receipt kind | D H | S | no | 0 | — | parallel |
| 5 | S19 SO approval evaluator (defect) | D | S | yes (permissions) | 0 | — | parallel |
| 6 | S3b "mine" through a link | H L | M | yes (isolation) | 0 | S3a | wave 1 after S3a; query rung with S2 |
| 7 | S16 condition value | H D L | M | no (yes where read by money) | 0 | — | serial before S6a |
| 8 | S2 match rules | H L | M-L | yes (bookings) | 1 | — | serial with migration slices |
| 9 | S12b put-in transfer | D L | M | yes (stock) | 0-1 (A2) | CUSTOMIZE-FORMS-1, FAB-GAPS-3 | after A2 |
| 10 | S8a G4 re-cut | D L H | M | yes (storage) | 0 | — | serial after S4 |
| 11 | S8b / S8c / S8d | D L H | M each | yes (storage) | 0 | S8a | serial |
| 12 | S6a / S6b / S6c | L H D | M each | yes (money) | 0 | S16, BILLING-RULES-S1, X5-DOCGEN-2 | serial |
| 13 | S10 limit rules | H L D | M-L | yes (money) | 1 | S8d, CROSS-RECORD-RULES-S1, ROLLUPS-S1b | serial after S8d |
| 14 | S13a built-in targets | H D L | M | yes (money) | 0 | X5-DOCGEN-2 | after S13c |
| 15 | S11 back orders | D | M | no | 0 | S8c; Q1 | after S8c |
| 16 | S1 public request | H L D | L | yes (permissions) | 1 | PORTAL-KIOSK G0/P1/P2/P4, FILES-STAGING-1; Q2 | external |
| 17 | S5 day route | L H D | L | no | 0 | S3a, S4 | serial after S3a, S4 |
| 18 | S17 repeat and due | H D L | L | yes | 0-1 (A11) | X42 S3-S5, S13c, S16 | external |
| 19 | S13b built-in sources | D | M | yes (money) | 0 | S8d, S13a; Q1 | external |
| — | S12a | H D | — | yes (stock) | — | A1 interlock design | REDESIGN |
| — | S9 | D | — | yes (kernel) | 1 | own design note | out of plan |
| — | S15, S18, S7 | — | — | — | — | X15 s3, X16, X39 | references |

**Wave 1 (orchestrator ruling 2026-12-11):** rows 1-5 can start at once, and S3b (row 6) follows S3a as the rest of
the ruled "S3"; they share only the add-only files of §2.
Each builds as its own packet `packet/SDG-<slice>` from `origin/main`, one at a time in this order. S10 joins once its
dependencies are merged. Everything else waits for its section rewrite or its external gate.

**Test it yourself after wave 1 (under ten minutes).** Customize a Place with *Opens* (time of day; 07:00 sorts before
09:30); a Job list "My jobs" filtered on the Technician link with that column hidden shows only the signed-in
technician's jobs; a Job raises its return-visit Job once (a second press and a press on the return visit refuse); a
"Receipt" template is offered in the document kinds; the distributor's SO approval compiles.

## 7. Amendments applied

| # | What the read asked | Where applied |
| --- | --- | --- |
| A1 | S12(a): do not lift L11; design the interlock, keep C16, add a red | S12a (REDESIGN); §1.6; §0 |
| A2 | S12(b): cite the kernel path or declare the migration; valuation; split | S12b; §6 row 9 |
| A3 | S1: own `public` audience role and writer, re-keyed P4 controls, D3 reopened by owner | S1; §5 Q2 |
| A4 | S6 two plans cannot bill twice; S13c one raise per source, no chain, red | S6c; S13c |
| A5 | S3: replace the column rule (reader floor, remove guard); `through` a new G16 consumer with reds | S3a, S3b; §1.3 |
| A6 | S4: existing allowed storage, no allow-list edit; beside addDateTimeField | S4; §1.8 |
| A7 | S16: existing predicate grammar; what remains after BILLING-RULES; tier and red | S16 |
| A8 | S2: declare the migration, M-L, live holds, `required`, one rule set per slot | S2; §1.2 |
| A9 | S6a reconciled with G15; split S6a/b/c | S6 |
| A10 | S5 reconciled with ROUTES-1; one atomic writer; serial after S3/S4; flips fixed | S5 |
| A11 | S17: workflow + triggers first; once-only key; tier reason; double-fire red | S17 |
| A12 | S18: body deleted; reference X16 | References |
| A13 | S11 on X31 progress | S11 |
| A14 | S15 → X15 s3, S18 → X16, S7 → X39, S19 a defect that runs now; true count ~15 | §0; References; S19 |
| A15 | Split S8 (a-d) with baseline edit and RLS red; split S13 (c, a, b); S9 out | S8; S13a-c; S9 |
| A16 | Reorder; rewrite "can start at once" | §6 |
| A17 | Shared-file rule; rung families | §2 |
| A18 | Dependencies "merged on main" with today's state; S10 names ROLLUPS 1b; S17 waits X42 S3-S5 | §2; S10; S17 |
| A19 | One migration per slice, column in every split slice | §2; §6 Mig. |
| A20 | Drafter and Assistant lines per block, Recommended presets; S14 form + drafter added | every block |
| A21 | Silent harm and one red per Critical slice | every Critical block |
| W1-W7 | Citation corrections | §1.1-1.8; S2, S3, S10, S12, S15 |
| Ruling | First wave S3, S4, S13(c), S14, S19; S12(a) and S9 own design; S15/S18/S7 references; checks kept | §6 wave 1; S12a; S9; References |

## 8. One-way doors

S1 (an unauthenticated entry, reopening D3), S8's side-table shape, S9's dimension set v2, S10's credit read and S17's
stored member shape (if A11 keeps one) close at the first tenant (ADR-0066). None closes before it; pre-tenant, a
refused storage change is a re-baseline. Wave 1 opens no one-way door.
