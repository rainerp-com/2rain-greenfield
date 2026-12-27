# WRITTEN-AT-APPLY-1: a company is never locked out of Customize because we reworded something

Binding, read first: RULE-ZERO.md, OWNER-RULES-1225.md and WRITTEN-AT-APPLY-1-AUDIT.md in this folder; AGENTS.md; docs/architecture/posting-kernel-guarantees.md row 71; ADR-0013, ADR-0047, ADR-0066 (pre-tenant).

Branch `packet/WRITTEN-AT-APPLY-1` from `origin/packet/BATCH-281`. Critical (it changes how a stored design is proven). Migration number provisional, taken again at the join. It must land before the first customer.

## The fault
Every draft, check, publish and upgrade makes ALL recorded changes of a company again with TODAY'S code and compares the release root with the stored one. About 40 apply files write words, starting layouts and limits from today's code. Reword one ("onto a new Invoice" became "onto a draft Invoice" between PR 200 and PR 350) and every company with such a change gets CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE on everything it tries, the upgrade included, and cannot repair it.

## The cure, one place
A change is proven ONCE, when it is reviewed and published: made in the isolated worker and compared, as today. From then on the stored, live release is the starting point: it is loaded, its digest is checked against what was approved, and only the new change is applied to it. An upgrade still replays the changes onto the new base (there a person reads the result and approves it), but it no longer has to remake the OLD chain first.

## Slice 0, the design, pushed first with "DESIGN READY WRITTEN-AT-APPLY-1"; wait for no answer on the parts it does not touch
1. **What the repeated making protected**, each with what protects it from now on: a stored release or change altered in the database (who may write those rows, which digests cover them, checked when and by whom); a compiler that changed; a worker that lies; a step that was approved but differs; the shapes a stricter parser refuses. Nothing may be protected less: show a planted, altered row for each and what refuses it.
2. What is compared at review and at publish, and against what, when two people publish at once.
3. Upgrades: which root is compared, what the person is shown, how a chain from before an upgrade is used afterwards.
4. Taking a change back, a set of changes (publish set), a reloaded draft's preview, the staff worker's check, the assistant's drafts, company rules and programs: every caller of `#reproduce` in a table with what it does now.
5. What stays: point 8 of the audit (words that also make an ID, stored changes a stricter parser refuses, later changes that must equal what we wrote). Give each its own small answer: an ID never comes from a word of today's code again; existing IDs stay as they are.
6. Speed: time for one change before and after, on the largest design of the tests; no figure may get worse.

## Slices
1. Test (c) of the audit at once: IDs made by apply functions pinned. 2. The cure. 3. Test (a): for every change kind, alter our words in the stored release, then save, publish and upgrade; it finds new kinds by itself from the list of kinds, without a list of its own. 4. Test (b): a start from the stored release and a start from the replayed chain give the same root on every chain the tests hold; run before switching. 5. ADR-0013 amended, row 71 rewritten in plain words, with the rule for writers: what a change writes is stored when drafted (ruling 32 stays).

## Not in this lane
No page, no new block, no role, no permission. The files of the 283 lanes (BUTTON-ACTS-1, SMART-LIST-1, TICK-ACT-1, BOOKS-REPORT-1, IMPORT-BOOKS-1, RECORD-PARTS-1) also touch customization-service.ts: keep your edits in `#reproduce`, its callers and one new file, and name the meeting points in your record.

## Controls (this is one of the five areas: a design is what permissions, money and signing stand on)
At least: an altered stored release is refused; an altered stored change is refused; a publish whose result differs from what was reviewed is refused; another company's release is never a starting point.

## Ending
"DESIGN READY", later "CODE FINAL", then "BUILT", each in the commit's first line, pushed. Record docs/execution/packets/WRITTEN-AT-APPLY-1.md, at most 80 lines, with "Blocks that exist near this one" and "Test it yourself". No PR, never main, never force. Never end your turn while something still runs.
