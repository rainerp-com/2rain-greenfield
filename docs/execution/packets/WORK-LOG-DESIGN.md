# WORK-LOG-DESIGN — a work log on any record (who wrote it, and when), designed as one Customize block

Status: AMENDED

- Design: [`docs/design-notes/WORK-LOG.md`](../../design-notes/WORK-LOG.md). No product code, no migrations. Base `origin/main` `79fdcdac3`; branch `packet/WORK-LOG-DESIGN` tip `a2ca8b835` plus this amend. Cloud lane.
- Review answered: [`reviews/WORK-LOG-design-read.md`](../reviews/WORK-LOG-design-read.md), BUILD WITH AMENDMENTS (1-19, control fixes 20-26, doors in C). Sibling designs: TIME-CLOCK (confirm read `c780ce4c3`), BOOKING-SLOT-UI-1 (built, under review; `0128`, rungs 89, 90), FILES-STAGING.
- **Existing facility, decided from the code (item 9):** the staff discussion (`0063`, `0066`, ADR-0088) **cannot carry the log**. Its message store is not on `main` (`0066:43, 69, 129` guard on a function a later migration installs), its messages are edited and tombstoned by design (`discussion-inbox.ts:16, 28`), and it has no category, photo citation, frozen author or correction rule. The log is a separate block that reuses its record anchor, permission shape and "notices carry locators, not text"; mentions from a log are Q12. Design §2.1.1.
- Orchestrator rulings (owner accepts recommendations) are marked as such in the design; doors a-h are listed in design §10 with plain-words recommendations.

## Each review item, answered (design section in brackets)

| # | Answer |
| --- | --- |
| 1 | `corrections` is nullable until the owner answers (slice 2); later pieces come as a superseding revision of the same `blockId`, IDs derived then; test W18 [§5.1, 5.2] |
| 2 | Name and time beside a text are those of its version; mark says "Corrects Ana Ruiz's entry of 09:14"; "own" defined for a chain; W16 asserts name and time, W19 [§4.2, 6.3] |
| 3 | SQL policy-epoch and permission steps added; correct op's gateway permission is `write`, `correct` checked in SQL; company read from the record row; W20, W21 [§5.1, 8] |
| 4 | Work-log query not offerable as template, report, workflow or assistant source; outbox and change document carry IDs and a digest, not the text; W10 rewritten [§5.1, 7.5, 8] |
| 5 | FILES-STAGING named; cited photo pinned against Remove, uncited removable (W23); upload on Save; slice 3 waits for FILES-STAGING and FILES-LOG-CAP [§4.3, 13] |
| 6 | `category_label` snapshotted on the entry; "Did (now: To do)"; W22 [§4.1, 5.2] |
| 7 | Operations never `reversible`; actor kind and risk class pinned first; `channel` stored, "via assistant"; W24 [§7.10, 4.1] |
| 8 | No calendar, no work log (compile and writer refuse); zone stored per entry; W25 [§7.13, 4.1] |
| 9 | Row added to the §2.1 table; separate block, reuse and page sentence stated; door h [§2.1.1] |
| 10 | L3 dropped; the category choice reuses text-input `presentation: {kind:'choice'}` [§6.2] |
| 11 | L1 is an optional `timeline` key on the existing `presentation`, combined with `selection`; paging, chain read, fold, thumbnails named [§6.2, 6.3] |
| 12 | Request-key lock first, receipt after, replay returns first entry; replay-before-checks intended; double-tap W28 [§8, 7.6] |
| 13 | Rules ride on the operation binding; no new payload family; `readBack`, executor, `prepareAuthorization`, read-model executor named [§5.1] |
| 14 | One shape: generic `{source:'viewer', field:'displayName'}`; TIME-CLOCK `myName` becomes an alias; first lane to land builds it [§6.1] |
| 15 | BOOKING-SLOT-UI-1 (`0128`, rungs 89, 90) named; `returnsToEntry` table made generic; other design branches named; 12-list refusal; slice 1 preview says mistakes can't be fixed yet; slice 3 gated [§6.2, 9, 13] |
| 16 | Company-owned fence argued, door a and Q13; Q10 names the excluded `notes` types; "deliveries" kept as an example only [§5, 10, 11] |
| 17 | Raw server instant, no floor; order by `entry_no`; door 1 and f [§4.4] |
| 18 | CRLF normalised, tab allowed, bidi refused (W29); images-only re-checked every release; photo upload time shown; retired type, deactivated author, "no new grant" stated [§4.3, 4.4, 7] |
| 19 | "signed" removed everywhere; "records who wrote it and when" [title, §5.1] |
| 20-21 | W17 asserts `workLog.humanOnly`; W10 second half replaced (item 4) [§12] |
| 22 | W12 asserts the replay returns the first entry and ID; W28 two-connection double tap [§12] |
| 23 | W15 uses a release written past the compiler; W8 asserts `worker.notLinked` [§12] |
| 24 | Every control states its layer (gateway or SQL); W6 and W5 actors pass the gateway [§12] |
| 25 | W3, W4, W9a say each single drop stays green; W9a three cases; W4 two records [§12] |
| 26 | Missing controls added: W18-W26, W28, W29 [§12] |
| Packet | Lines 10-12 now name the staff discussion; claim 6 no longer says a choice input is new; claim 1 no longer says "a copy of" `booking_apply` |

## Claims (design, as amended)

1. One platform capability `worklog.entry/v1`: immutable entries, a per-record lock row assigning `entry_no`, receipts comparing actor, operation, input and release. Written only by `worklog_apply`, which follows `booking_apply` and adds its permission, company and key-lock steps; HUMAN actors only; closed input keys, so no client sends an author or a time; raw server time, no floor.
2. Corrections and withdrawals are new entries pointing at the old one; each entry is corrected at most once; a card shows each version's own name and time; a withdrawn line is final.
3. Two Customize members: `addWorkLog` (per company-owned, Customize-built type, rules always explicit, `corrections` empty until chosen) and `setWorkLogRules` (also gains later pieces).
4. Photos: images-only record files field, cited by exactly one entry, uploaded by its author, not removable once cited; slice 3 waits for FILES-STAGING and FILES-LOG-CAP.
5. Customers never see the log: no new grant, the query is refused as a template, report or workflow source, trust rows and outbox carry no text; sharing is an X14 update a person writes.
6. Record page: Add log entry, Correct, Withdraw Tasks with no record `expectedRevision`; "Adding as {name}" from the server; timeline key L1 and files input L2; the assistant asks before writing and entries it writes say "via assistant".

## Decisions

- Option C (platform capability) over a line table, the trust audit, extending `time.entry/v1`, and the staff discussion (design §3 option E).
- Rung: slice 1 raises provisional rung 99 (86-98 reserved); migrations `0141`-`0143` provisional; the orchestrator assigns both.

## Gates

- Prettier clean on both docs (run). `scripts/check-records.sh` could not run here (`node_modules/tsx` absent in this lane); docs-only, no executable or Critical path, so CI re-runs it. No tests run.
- Over the 80-line record limit by order: the per-item table was required.

## Not verified

Design §14: minted `custom_` grants and a step without `expectedRevision`; whether templates, reports or workflows can bind a read-model query; the assistant's risk class and actor kind; record discussions on Customize-built types; which other designs raise the composition floor; no screen walkthrough.
