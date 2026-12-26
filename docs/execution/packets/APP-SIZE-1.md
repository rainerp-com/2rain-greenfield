# APP-SIZE-1 — one company with everything: about 150 record types of its own in one application

Status: BUILDING
CI tier: pending full
Branch `packet/APP-SIZE-1` from 610cd3762 (packet/BATCH-274). **Design only, no product change yet: it waits for the orchestrator's note.** One question, at the end.

**In short:** the two limits are not what hurts. Compiling 150 types takes 0.7 s (1.7 s cold). What grows is work done again on the whole design: opening Customize takes 22 s for PROOF-3's company today and 61 s at 150 types, and it holds up everybody on that server. So the limits go up last.

**Measured** (4 cores, PostgreSQL 16, Node 22.22.2; a copy with its limits lifted; one company grown by script: seven fields, a link, stages, every third type with lines; one run each, two runs side by side, so ±20 %):
| Own types | 0 | 20 | 55 | 100 | 150 |
|---|---|---|---|---|---|
| Design, MB (compiled, MB; its cap is 16.8) | 1.86 (3.5) | 2.59 (4.9) | 3.87 (7.3) | 5.52 (10.4) | 7.34 (13.9) |
| Compile, warm ms (cold) | 200 (710) | 230 (850) | 330 (1,030) | 520 (1,340) | 690 (1,710) |
| Save one more type, nothing to replay, s | 5.5 | 5.8 | 7.7 | 9.8 | 12.1 |
| “Send for review”: the worker prepares and checks, s | 46 | 58 | 103 | 134 | 197 |
| Go live, s | 1.1 | 2.2 | 3.4 | 7.2 | 19.6 |
| Home / a list, warm ms | 200 / - | 240 / 113 | 335 / - | 425 / 218 | 520 / 295 |
| Customize, what it can offer, every opening, s | 0.7 | 2.2 | 7.8 | - | 61 |
| PostgreSQL reads the design / biggest part once, ms | - | 24 / 34 | - | 60 / 82 | 67 / 104 |

**The 4 MiB (4.19 MB).** PROOF-3's company: 3.82 MB = 1.86 shipped (1.80 of it word for word) + 1.96 for 51 own types, 38 KB each; at 150: 7.63 MB. Biggest ten, shipped + own KB: screens 676 + 598, queries 611 + 496, operations 185 + 314, fields 184 + 144, permissions 66 + 113, stages 9 + 78, links 23 + 42, record types 18 + 32, assertions 19 + 23, storage 11 + 14.
**Said twice:** 35 % of the text is a part that already stands elsewhere in it (field references 262 KB, the same screen content 159 KB, at 55 types); version marks 13 %; what is derived only 5 %. Stored it hardly counts: packed 14 times smaller, 0.2 to 0.4 MB for each saved design (0 to 55 types), where the check of one go-live leaves 33 to 63 MB of audit rows. In memory it counts: every request copies the whole release (160 ms of the 520), and the 32 kept compile steps are 476 MB at 55 types and 905 MB at 150.

**Limits, and what stands behind each** (`constants.ts` unless named; need = 150 types in PROOF-3's mix):
- Reached: modules 64 (need 100, or 159 without line tables; 55 = 64 less 8 shipped and the menu group; a table of lines takes none); bytes 4,194,304 twice (7.63 MB); operations 1,024 (1,157); surfaces 512 (576). Behind the counts: nothing but compile time, set in July without a measurement. Behind the bytes: the 5 s compile budget and the 16 MiB cap on compiled output, which is in every release's digest and stays.
- Next, not reached: queries 1,024 (819); entities 256 (190), stateMachines 256 (74), storageMappings 256 (190); permissions 2,048 (1,337); relations 2,048 (290); fields 4,096 (1,058); assertions 4,096 (192); collection 4,096. In `schemas.ts`: logicalFields 512 (256), staffRoles 32, open items, buttons that make documents and taxes 64 each (18, 18, 3).
- Elsewhere: a change 100 members / 64 KiB; the isolated compile 90 s and 1 GB; 32 kept steps; a review claim 5 minutes, a request 15 minutes.
- **The hidden one: the number of saved changes.** After a restart, and always above 32 changes, a Save compiles every earlier change again: 21 changes at 55 types 24 s, 14 at 150 types 27 s. Reckoned from that, not run: at about 50 to 90 changes it passes the 90 s, and nothing can be saved any more.

**Order of cures** (each its own push and read; none needs a role, permission, account or tax rule):
1. **Work on the whole design once per release (first; no migration, limit or language change).** `customizationTargets` (`targets.ts`; doors `CustomizationService.targets`, `staff-customize.ts`) is kept with the parsed release by the block that exists, `oncePerRelease`; who asks and what they may do stays outside it. The first opening: `buildGeneration` stops copying the whole design for each pair it tries, `linksOf` asks the cheap questions first. Tried in the copy: 24.0 to 8.0 s for PROOF-3's company, the same offers to the byte; the scans of boards and reports are next. `constructRequestRuntimeView` copies and freezes a release once, not at each request. Controls: a go-live, a rollback and company B are seen at once; no request can change what the next one reads.
2. **Kept compile steps packed** (905 to between 60 and 115 MB) and as many as the design has changes, bounded by bytes; a long replay goes to the isolated compile in parts, each within its 90 s. Every step is still proved against its recorded release.
3. **“Send for review” and go live.** The worker renews its claim while it works (one migration), because 197 s here is more than 5 minutes on a machine half as fast. Then find why going live jumps to 19.6 s. The check itself costs about 1 s for each type; it is not cut here.
4. **Then the limits, together:** modules 192, surfaces 768, operations 1,536, both byte limits 8,388,608. Output at 7.63 MB is 14.5 MB of 16.8. The compile budget is run again at the new size, ADR-0070 and T10 say it. A red test first: 150 types in PROOF-3's mix.
- **Not proposed:** shipped parts stored once and referred to. It saves less than 0.4 MB for each design and no time, since every reader needs the whole; it changes the canonical language, a one-way door (AGENTS.md §5). It is the next step if a company needs more than 8 MiB.

**Question (does not hold cures 1 to 3):** the byte limits were the owner's ruling (ADR-0070), and a design above 4 MiB once live cannot go back under it. May cure 4 raise them, and may “Send for review” take about 200 s at 150 types, or is a faster check wanted first?
