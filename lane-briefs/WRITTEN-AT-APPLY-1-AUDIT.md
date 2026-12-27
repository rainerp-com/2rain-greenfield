# WRITTEN-AT-APPLY-1: is a company locked out when we reword what a change writes?

Read: origin/packet/BATCH-281 at 9ea1169a72. By reading only; nothing was run.
Short names: SVC = packages/postgres-provider/src/customization-service.ts, C = packages/customization/src, A = C/apply.

**Answer: real. Nothing on this branch makes it harmless.** About 40 files write roughly 180 to 200 words, layouts or limits of today (text search, not counted by hand). One cure in one place: prove a change once, when it is approved, and from then on build on the stored release instead of making all old changes again.

## 1. How it works today

- A draft first makes ALL recorded changes again (SVC 3695, `#reproduce` 7127). So do the staff worker's check (5251), publishing (5998, 6007) and the platform upgrade (1822).
- Each step's release root is compared with the stored one (7222-7224, `assertReproducedRoot` 8195-8204). One different letter gives another root, because the root covers the digest of the whole design (packages/postgres-provider/src/release-repository.ts:2187).
- There is one set of apply functions: today's (`applyOne`, C/apply.ts:557). No change carries a version of the code that applied it (columns: db/migrations/0029_customization_patch_lineage.sql:12-31).
- **An upgrade is no way out.** It first makes the OLD chain again with today's code and compares (SVC 1822). Only then does it apply the changes to the new base, whose new root is compared with nothing. A company that differs never gets that far. After an upgrade, every later draft still makes the chain from BEFORE the upgrade again (7151-7192).
- A company behind on the base cannot draft either (7904-7917), so "upgrade refused" also means "no more changes".

## 2. What protects already, and why it is not enough

| Protection | Covers | Does not cover |
|---|---|---|
| Compiler profile stored per release (ADR-0047; SVC 7445; C/sandbox-chain.ts:55) | what the COMPILER makes of a design | what the APPLY functions write into it |
| `recorded` flag (C/apply.ts:211-218) | new refusals at the end of the chain | words, layouts, refusals inside an apply function |
| Row "Recorded changes always compile again" (docs/architecture/posting-kernel-guarantees.md:71) | says a compile check may not get stricter; written after READ-RIGHT-1 locked a company out | says nothing about words |
| IDs, shape and flags stored in the change (C/patch.ts:1519; `legacy`, SVC 8060) | IDs of five kinds, some shapes | labels |
| company-rule-pins.json (test/unit/company-rule.test.ts:114) | a few kinds | is taken again whenever the shipped app moves, so a moved root is normal there |
| test/fixtures/stored-reads (test/unit/stored-release-reads.test.ts:108-118) | two sets of designs | roots are compared only while the shipped app is the same |
| Two frozen booking chains (test/unit/booking-slot-ui.test.ts:355-382, 384) | `declareBookingSlot`, two old shapes; a true pin | every other kind |
| Step store (C/sandbox-step-cache.ts) | speed, in memory | gone after a restart, so gone with each new version |

ADR-0045 (old entries need only be reproducible) is about our own shipped release, not a company's chain. ADR-0013 asks for exactly this comparison, "byte for byte".

**It has already happened on main.** "Generate charges" said "onto a new Invoice" from PR 200 (2026-12-06) and "onto a draft Invoice" from PR 350 (4eb1f3d3f6, 2026-12-22), for the same stored change. By this code, a company with that button from before PR 350 can no longer change anything (read from the two versions, not tried). No test stopped it.

**What the company sees.** The app keeps running. In Customize every save fails with "re-applying the recorded patch ... did not reproduce release ..." (SVC 8202). A review ends as NOT_REPRODUCIBLE (1514). The upgrade says "The recorded source lineage cannot be reproduced" (C/upgrade-diagnostics.ts:93). They cannot repair it: the repair would be a change too.

## 3. The places

### 3a. Words and layouts that make no ID (likely to change; the company is locked out)

| Where | What is written |
|---|---|
| A/list-view.ts:273, 370, 397, 477 | `saveListView`: starting columns, view "All", page of 25, "Charge so far (before tax)" |
| A/editor.ts:244-305, also called from A/field.ts:382, A/place-field.ts:196, A/list-view.ts:125 | the starting list: first 16 columns, "Status", page of 50 |
| A/record-type.ts:91, 168; packages/canonical-model/src/record-expansion.ts:117-138, 218 | menu group "Custom", page parts, "X detail", "X form", "X create" and so on. **Every company has this one** |
| A/shared.ts:122-127, A/place-field.ts:83 | limits 16, 48, 24, 4, 12, 8: which values and buttons get a place. Raising one moves old designs |
| A/line-table.ts:250; A/link.ts:299-300 | "X list"; "Open X" |
| A/lifecycle.ts:580, 604, 934, 983; A/lifecycle-receive.ts:297; A/approval.ts:368 | "Status", "X status", "Receive stock", "Approve changes" |
| A/billing-binding.ts:849, 895; A/document-generation.ts:124, 541-560, 568 | "Generate charges", and a sentence under each button |
| A/line-stock.ts:1568-1585, 1623, 1654, 1850-1900, 1928 | names of rights, buttons, panels and columns of slips and returns |
| A/item-flow.ts:539-575 | "Purchase orders", "Sales orders", "On order", "Committed" |
| A/declare-labour-cost.ts:219-288, A/declare-time-corrections.ts:209-264, A/declare-stock-costs.ts:57-78, A/declare-link-later.ts:271 | buttons, questions, names of rights |
| A/open-item-posting.ts:168-180, 438; A/declare-starting-value.ts:258 | the monthly run's words, role names, "Set amount" |
| C/booking-slot.ts:100, 846, 1080, 1181, 1211, 1382-1491; C/booking-slot-kind.ts:666-976; C/booking-slot-stock.ts:371-691; C/booking-slot-corrections.ts:294-403; C/booking-slot-exchange.ts:538-611; C/booking-slot-stop.ts:240-292; C/booking-slot-pause.ts:394-450; C/booking-set.ts:573, 615; C/booking-rules.ts:1231-1235 | all buttons, questions and rights of booking (about 65 strings) |
| C/time-clock.ts:326, 441-543; C/work-log.ts:409-509 | clock and log buttons |

Two helpers run after EVERY change of every company (`settleKindRules`, `keepByNameFamilies`, C/apply.ts:331, 334). A change in either moves old chains of companies that use those parts.

### 3b. Words that also make an ID (less likely to change, worse if they do)

The field's ID, and so its column, comes from the word. Rewording locks the company out as above. After the cure of part 4 an UPGRADE would still make a new field and miss the old one.
A/document-tax.ts:153-181, 296 ("Tax", "Tax code"); A/entered-units.ts:85-110; A/priced-record.ts:260-292; A/line-stock.ts:861-1057, 1142-1185, 1431-1506; C/price-list-source.ts:38, 153 ("X exact", "Supplier prices"); A/declare-numbering.ts:154 ("Number"); A/opening-bills.ts:187 and C/due-terms-offers.ts:34-36 ("Due date", "Days to pay"); A/open-item-posting.ts:194, 410, 455-464; A/declare-journal-tax.ts:86-94; A/ledger-cost-object.ts:126; A/line-table.ts:155 ("Line number"); stage names in A/lifecycle-receive.ts:61 and A/lifecycle-send-back.ts:32-39. A/billing-binding.ts:660 is the sharpest: rewording "Billing proposal" makes the recorded change itself refuse (669).

### 3c. Shape that is versioned (fine as long as the rule is kept)

Binding versions written as fixed text (A/line-stock.ts:1218, 1628, 1706) or as a constant with its version in the value (packages/canonical-model/src/time-clock.ts:31, stock-cost.ts:12, structure.ts:16, document-posting-schema.ts:10-13), and `COMPANY_ACCESS_INDEX` (constants.ts:239). Rule: add a new constant, never raise the old one.

### 3d. Copy only what the change says, or a fact of the design (no fault found)

For example meter readings, monthly books, prepared bills, buying orders, budgets, rate plans, posting rules. I read these for words, not line by line for every default.

## 4. The cure: start from the stored release

**Rule: a change is proved once, when it is approved, by the code that made it. After that the stored release is the truth and is never made again.**

1. `#reproduce` stops replaying what is live. It loads the live release from the store (`#loadRelease`, SVC 7286, does this for bases) and applies only the NEW change to it, with the earlier changes handed over as history. The apply loop can already go on from a finished design plus its history (`resumeFrom`, C/apply.ts:805-818, 855-878), and a stored design is already turned back into its authored form for older bases (SVC 7719-7727).
2. The comparison stays where a person decides: a pending draft is still made again and compared at review and publish. If our code changed meanwhile, only that draft is refused: "draft it again".
3. On loading, check that the stored design matches its digest in the manifest. `#loadRelease` checks only the manifest today (7351-7358). This replaces what the replay proved about tampering.
4. An upgrade keeps replaying the changes on the new base with today's code. Its result is a new release that a person reads, so better words arrive there, visibly. The comparison before it (1822) becomes a load, and each change's stored parent is used for finding conflicts (`#origins` 7636 reads one already, at some steps).
5. Two dead ends to close: a pending draft or upgrade from an older version is found again and handed back (SVC 4024-4043; 1875-1903), so "draft it again" would return the stale one. The draft's unique key (0029:34-35) must include the resulting release.

**Why not the others.** Storing the words in each change: about 40 files, the 64 KiB limit per change, and the next writer forgets it. Freezing the appliers by version: every old wording stays in the code for ever. Rewriting the stored root on a difference: needs a machine to judge "means the same", and rewrites approved history.

**Size.** One Critical lane: SVC, C/apply.ts, C/candidate.ts, C/sandbox.ts and C/sandbox-chain.ts, one small migration, an amendment of ADR-0013 and of guarantees row 71. My estimate is 300 to 500 lines plus tests. Gain beside it: a save compiles one step, not the whole chain.

**Risk for existing chains.** None is rewritten; chains that are stuck today become usable again. The real risk is that applying to a stored design gives something else than applying to a replayed one (order of lists, defaults left out). Test 2 below measures it before anything is switched. Until the first customer ADR-0066 also allows a reset, so this must land before that, not today.

**What it does not cure.** (a) 3b at an upgrade; test 3 guards it. (b) A stored change that today's PARSER refuses (SVC 8054) and a compile check that got stricter: row 71 stays. (c) A later change that must equal what we wrote, such as retiring a button: ruling 32 of BATCH-283 (store it when drafted) stays for new lanes.

## 5. Tests that catch the next one

The raw material exists: `cases` in test/unit/customization-upgrade.test.ts holds a case for every kind, and 2694-2708 fails when a kind has none.

1. **"An older version wrote this."** For each kind: compile the case, then change every word and starting layout in the STORED release that is not in the change's own bytes, and bind it again. Then save a next change, review, publish and upgrade. All must work, and the difference shown for the next change names only that change. It needs no list of places, so a new writer is covered by itself. Today it would fail for nearly every kind that writes words.
2. **Same result both ways.** For each kind and the two large fixtures (stored-reads, compile-perf): applying to the stored design gives the same root as applying to the replayed one.
3. **IDs are frozen, words are free.** For each kind, on a small frozen base, pin the IDs, field types and binding versions it writes, not the words. A moved ID is red and needs a ruling.

**Until the cure lands:** treat 3a and 3b as frozen on main, and keep ruling 32 for the lanes of batch 283. Test 3 can go in at once, by itself.
