You are a BUILD lane for the 2rain greenfield ERP (repo rainerp-com/2rain-greenfield). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; CONTINUE the existing branch packet/BILLING-MANY-1 (git switch packet/BILLING-MANY-1; tip 016ef8f5b), and first merge origin/main into it (batch 249 is in main now). Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: on 2026-12-21 the program moved back to https://github.com/rainerp-com/2rain-greenfield (arpabove/arp was flagged by GitHub). Push only there. Dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: BILLING-MANY-1, fix round 1. Money: Critical. The review below (REVISE) is binding and written for you. The original brief is lane-briefs/BILLING-MANY-1.md on this branch. Do:
1. D1 exactly as "Fix expected" says: one shared check in apply and in the AI drafter; time beside time refused in words; test, preview sentence, control.
2. D2 by the PREFERRED fix: one "Generate charges" per record type that drafts every binding of the record in one transaction, plan ID ascending, all or nothing, onto one invoice. Single-binding releases keep their exact bytes. A named binding no longer gets its own Generate button or grant. If a binding cannot draft, nothing is drafted and the message names that binding and why. If this proves impossible without a new or wider grant, or a second posting path, STOP and say why; do not fall back silently to the smaller fix.
3. D3: lock all the record's plans in one fixed order before any read; the two-press concurrency case and its control. A deadlock (40P01) in any run is a STOP.
4. L1, L2, L3, L4, L6, L9: fix. L7 and L8 should disappear with item 2; say so with evidence. L10 (words on each drafted line: charge name, period, quantity, rate): do it here if it is one additive change in the draft writer, else list it.
5. L5 is RULED: keep the engine's rule. An agreement with an agreed start and no end bills each finished period; with no agreed start it bills nothing and says so. State that in the record, and test a ten-day-old start and a missing start for both a time and a fee binding.
6. Controls: re-describe the three the review calls not genuine, and add the missing ones for D1, D2 and D3. Add the plain tests it lists (customer changed after both drafted; shared invoice voided, then generated again).
NOT here: the signed-in Builder form, price form and owner journey (the next packet). Do not retire G10. No migration unless unavoidable; next free provisional number is 0230.
Update the record with a "Fix round 1" section and keep it within 80 lines.

===== REVIEW BILLING-MANY-1 =====
VERDICT: REVISE 016ef8f5bd45092eda96426c0aacf5b44eed45c8

BILLING-MANY-1, Critical review (independent; I did not write it). Read-only: git show / diff / grep in `/home/rvham/2rain-fix242`. No test, container or pnpm was run: every scenario below is traced in code, not observed.
Diff read: `8a690eff1..016ef8f5b` (18 files), the brief, the record, and the callers: Generate, quote, terms, the document core's supply and issue code, migrations 0082 / 0102 / 0159, the billing domain, the compiler check, preview, drafter, screen.

Two medium silent defects (D1, D2). D3 is lower but belongs in the same fix. The arithmetic, the account each line posts to and the customer / company / currency of the shared invoice are sound (see "Checked and sound").

## D1 (medium, silent) The same time can be billed twice: two bindings may both rate the same days

- Where: `packages/customization/src/apply/billing-binding.ts:244-286`. The old rule R3 refused any second binding on a record type. The new loop refuses only the same plan, the same name, another customer or another invoice type. `billing-binding-draft.ts:306-328` has the same hole. Nothing looks at WHAT the other binding bills.
- Nothing later catches it. Coverage is kept per plan, and the "never twice" key contains the plan ID (`billing-generate.ts:751-758`), so two plans never collide. The preview (`packages/customization/src/render.ts:2317-2467`) does not say the type is billed already. `billing.coverageUnknown` does not fire, because both plans are declared.
- It breaks a written rule. ADR-0083, "Which service is billable": "Two bindings to the same service and charge component cannot create two billing entitlements." `canonical-model/src/document-generation.ts` (collect) refuses the same mix because "their supply keys differ, so consume-once cannot see it".
- Scenario: agreements bill under `agreement-weekly`; a seven-day agreement is issued at 210.00. The owner wants new terms, adds plan `agreement-weekly-2` with a `time` component and binds it. The refusal tells him: `Name this binding, such as "fees", to bill it a second way.` He names it `new`. Staff press "Generate new charges" on the old agreement: the whole seven days are drafted again. On an agreement not issued yet, both time lines land on one invoice, and the lines carry an amount and a role but no text saying they are the same days.
- Fix expected:
  1. In apply AND in `draftRatePlanBinding` (one shared function), refuse a new binding when it and another binding on the same record type both have a `time` component, or both have a `meter` on the same stream. The one safe exception is possession of two DIFFERENT slots. Sentence such as: `Agreement's time is already billed by rate plan agreement-weekly; a second time charge would bill the same days twice. Put both rates in one plan.` One plan already takes up to 32 components, each with its own posting role; the schema refuses only duplicate component IDs and `quote.ts:604` rates every `time` component, so two time rates fit in one plan. Prove that with one unit case before the sentence promises it.
  2. Give the "Name this binding" advice only when that check passes.
  3. Say it in the preview: the type is also billed by plan X, and both draft onto the same invoice.
  4. Unit cases: time beside time refused (apply and drafter), time beside a one-off fee accepted, possession of two different slots accepted. One expected-red control that removes the check and is killed by the unit case.
  5. Do not put it only in the compiler without looking first: `test/postgres/billing-terms-compiler.test.ts` compiles two bound plans.

## D2 (medium, silent) A charge is missed: the first button still says it drafts "this record's charges" but now drafts only one binding

- Where: `packages/customization/src/apply/billing-binding.ts:629-633`. The unnamed binding keeps the label "Generate charges" and the text "Draft this Agreement's charges onto a new Invoice." after a second binding exists. Generate succeeds without a word about the other binding. The issue path (`open-item-capability-executor.ts`, `#suppliedFence` and the issue review) looks only at lines already on the invoice.
- Before this packet one binding was all the charges, so that text was true. This diff makes it false.
- Scenario: "fees" is added. Staff keep pressing "Generate charges" and issue 210.00. The 25.00 is due, undrafted, and no screen, result or invoice says so. The same after a void: void releases BOTH bindings' lines (`open_item_mark_supplied`), and one button re-drafts only its own.
- The record files "one Generate button" as a follow-up. I do not accept that as harmless: it is the missed-charge path of this packet.
- Fix expected, preferred: one Generate per record type that drafts every binding of the record in one transaction, in plan-ID order, all or nothing. This also closes D3.
- Smallest acceptable fix if that is too large here: (a) when a second binding is applied, the first action's label and description name only its own plan, and the preview says so; (b) Generate's result and the billed record's page name any other binding of the same record that has a charge due and not drafted. Keep billing knowledge out of the issue review: the document core's supply API is engine-neutral. PostgreSQL case: generate time only, the result names the undrafted fee; the same after a void. One control that removes the notice.

## D3 (low to medium; fix together with D2) Two people pressing the two buttons at once make two invoices, for good

- Where: `packages/postgres-provider/src/billing-generate.ts:369-374` locks only this plan's coverage row; `:581-613` reads the sibling's coverage without a lock, at READ COMMITTED.
- Scenario: A presses "Generate charges", B presses "Generate fees charges", no draft exists yet. Each sees no draft and creates its own invoice. Each charge is billed once and correctly, but on two invoices, and later runs never merge them because a plan's own draft is offered first. The record's "'one invoice' is guaranteed by declaration" is false.
- Fix expected: before any read, call `billing_coverage_lock` for this plan and all its siblings in one fixed order (plan ID ascending). Two presses then queue and the second finds the first's draft. Correct the comments that say the sibling is never locked. PostgreSQL case with two concurrent presses, and one control that locks only the own row.

## Low issues (one line each)

- L1 `packages/customization/src/authoring-rules.ts:112` still tells the AI drafter "once per record type and once per plan", in the standing prompt and in the repair message after a refusal; it contradicts the new guidance in `ai-draft-kinds.ts:303`. Fix the sentence.
- L2 `packages/customization/src/render.ts:2380-2382` hard-codes "Generate charges", so for a named binding the approver reads the wrong button name. Name the binding and use the real label.
- L3 `apply/billing-binding.ts:509-513`: both bindings' price actions are called "Publish prices", "Override price", "Assign price", so the confirmation cannot tell them apart. Add the binding's words (named ones only, to keep existing bytes).
- L4 `packages/customization/src/billing-binding.ts:61`: a 24-character name can never be bound. Its proposal field label is 41 characters, `slug` cuts IDs at 40, and the owner reads "must have the ID ...". A 40-character type plus a 24-character name also passes the 64 limit of `stem` and throws. Use 23, with a test at the limit.
- L5 Claim 5 ("a period that is not yet agreed bills nothing") holds only because the fixture starts three days ago on a seven-day schedule. By `dueArrearsCycle` / `occurrences` an agreement with NO end bills every closed cycle: starting ten days ago, the first week is due (traced to "due", not to a drafted line). `readQuote` in the test also reads only the unnamed quote, so "says so" is unproven for the fees binding. That is the engine's existing rule for open-ended service, not this diff, but the brief asks for the opposite. Test a ten-day start, state the rule in the record, and ask the orchestrator for a ruling.
- L6 A shared invoice cannot post until its latest line is earned (`openItemPost.unearnedSuppliedLine`, last seen in 0102:608; I did not read later changes to that function), so a binding billed in advance holds back its sibling's charges. Loud; say it in the preview.
- L7 Any edit to the record, including typing into "Fees billing proposal", makes every drafted line stale; issue then refuses until EACH button is pressed again. Loud; D2's single Generate removes it.
- L8 Someone who holds only the fees Generate grant can now add lines to a draft another person's binding made. Same document type and company, and still confirmed by a person; state it in the record.
- L9 `docs/design-notes/BILLING-BINDINGS.md` (top bullets, 3.1 step 2, R3, 5.2, question 1) still says one binding per type.
- L10 An owner cannot tell two plans on one invoice apart: drafted lines have no description (see the click list).

## Controls

Genuine:
- `bm1-sibling-drafts-not-offered`: removes the new code, four real kills.
- `bb1a-generate-confirmation-none` (re-pointed): the same mutation as before on the shared label; it still drops the person's confirmation on Generate. Not weakened.
- `bm1-started-day-prorated`: really prorates. It certifies the existing engine, not this diff.

Not what they claim:
- `bm1-binding-name-not-in-ids` claims a silently dropped binding. The mutant is refused aloud at apply, and every kill string is that refusal. Keep it as "names give distinct IDs" and drop the "silently dropped" claim; D2's control is the real one.
- `bm1-line-role-from-other-binding` removes no protection. It writes in a new bug that reads the sibling's role. The journal assertion is good; describe the control as a test-strength mutation.
- `bm1-stale-lines-kept` changes code outside this diff, and issue would refuse the mutant aloud, because the supplied row is still released. By the record's own rule ("fails loudly, so no control") it is no silent-harm control.

Missing: the same time under two plans (D1), an undrafted sibling charge (D2), concurrent presses (D3). Also add plain tests, no control needed: customer changed after both drafted; void the shared invoice, then generate both.

I counted the anchors of every expected-red entry that points at a touched `packages/` or `apps/` file or `cover.ts`: 33, each matching exactly once.

## Checked and sound

- Wrong customer, company or currency: `reusableDraft` filters the sibling's drafts, and `writeSuppliedDraft` re-reads the header FOR SHARE and refuses a changed, archived or no longer draft invoice.
- Sibling draft issued, voided or edited between read and write: refused `openItem.supplyTargetChanged`. Issue re-checks every supplied line's source revision and the reviewed line set.
- Wrong account: roles and tax codes come only from the binding's own plan. The same component ID in two plans is safe.
- One plan re-run, a changed period, a void, a one-off fee whose start moves: billed once per plan.
- Credits and refunds: only a void releases drafted lines for re-billing; a reduction after issue refuses that binding aloud (`billing.negativeDifference`), and the sibling is unaffected. I did not trace a credit note further; this diff does not change it.
- Terms and due date: Generate writes only company, customer, currency and state on the invoice, so bindings cannot disagree about terms. If a person already set a date or terms on the open draft, the sibling's lines take them.
- Rounding: exact fractions, rounded once to the cent. No float.
- Permissions: each named binding adds three dedicated permissions, held only by roles with every permission. No existing grant widens (but see L8). The record's "no grant" means no grant to a role.
- Name collisions (type `agreement` + name `fees`, and a type `agreement_fees`): refused, "already exists". An unnamed binding keeps its IDs and text.
- Sibling plan removed in a later release while its lines live: Generate refuses `billing.coverageUnknown` for EVERY binding of that record. Loud, but there is no way out by clicking.
- Generic: no industry word in runtime code. The form and the AI drafter use one schema and one draft function.

## Joining traps

- Shard 130, the unit-1 list and `ci.yml` order are provisional: re-run `node scripts/regen-shared.mjs --after-merge origin/main`.
- Unit tests pin exact refusal sentences: `billing-binding-customize` (R3), `billing-many-bindings`, `logistics-discovery` L13b / L13c. L13c binds only a one-off pickup fee, so D1's fix keeps it accepted.
- If D2 changes the first action's text, single-binding releases must keep their exact bytes.
- Do not retire G10 with this packet. Full CI has not run on this tip; the lane used Node 22.23.5, not the pinned 22.22.2.

## Did the framing steer me

Partly, and I corrected for it. The request lists "one Generate button for all bindings" among follow-ups; read as the missed-charge question it is D2. The request points at races first; the larger double-billing hole needs no race (D1).

## Before an owner can use it by clicking

What is missing today, with where I saw it:
- The rate plan binding form is on the Customize screen that only `apps/api/src/composition-root.ts:257` serves. I found nothing in the signed-in Builder that offers a rate plan or a binding.
- There is no form at all to CREATE a rate plan (`addRatePlanVersion`): only the AI drafter or JSON.
- Prices are typed as JSON, including a plan digest, into the "Billing proposal" text field, and "Publish prices" has no button on the page.
- The page button for Generate is tested for the unnamed binding only, and there the owner adds it in a separate Customize step (`test/postgres/billing-binding-button.test.ts`).
- Only roles holding every permission can use these actions.
- Parts or labour lines still cannot join: a type billed by a rate plan refuses a collect button ("bill it one way").

Smallest next slice, in order:
1. Fix D1, D2 and D3: one "Generate charges" button for the record, all bindings, one invoice.
2. Signed-in Builder: one "Bill this record" form (rate per hour, day, week or month; optional one-off fees; customer, start, end, invoice type, account per charge) that saves ONE change set with `addRatePlanVersion` and `bindRatePlan`, through the same draft functions the AI uses. The change-set kind is already reviewable; a binding adds a field, so staff storage reviews must be on.
3. A price form: amounts in boxes, digest filled by the server, a "Publish prices" button with the person's confirmation.
4. Words on each drafted invoice line: charge name, period, quantity and rate.
5. The page says "nothing is due yet, because the end is not agreed" when Generate drafts nothing. Today it reports success, and nothing I found in `apps/web/src` shows the "nothing due" status.
6. The signed-in journey in the combined rental configuration: an owner with an approver sets it up, books out and back, generates, issues and checks the journal, with no demo actor and no SQL-inserted accounts. Only then retire G10.
7. Later, its own packet: parts and labour lines on the same invoice as the time charges.
