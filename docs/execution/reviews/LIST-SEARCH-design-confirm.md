VERDICT: BUILD WITH AMENDMENTS. Slice 0 (measurement) may be built now, with N2/N5/N6/N8/N9 folded into its plan. Slice 1 may start only after N1-N4, N13 and N14 are written into the note and slice 0 has reported M1/M2/M5. Slices 2-4 stay gated as the note already says (2 on M4 with N9, 3 on door D8 with N10, 4 with N11). Fifteen amendments, N1-N15; the ones that would cause silent harm if built as written are N1, N3, N4, N11 and N13.

Confirming read of origin/packet/LIST-SEARCH-DESIGN faf19ee28, docs/design-notes/LIST-SEARCH.md, against the first read (R1, A1-A14) and the binding verdict. Code read from a git archive of origin/main 79fdcdac3. Nothing was run (no Postgres, no pnpm). "Confirmed" = I read the cited lines. "Inferred" = follows from confirmed facts, not executed. Paths: MSM = packages/postgres-provider/src/module-storage-materializer.ts, MRI = packages/postgres-provider/src/module-runtime-interpreter.ts, GW = packages/runtime/src/semantic-query-gateway.ts, NOTE = docs/design-notes/LIST-SEARCH.md.

====================================================================
1. Is R1 truly answered?  YES
====================================================================
- NOTE :17-27 cites the verdict and claims no index anywhere. Section 3.1-3.3 reads one stored C-collated column with a plain LIKE filter; the row side has no function call (the verdict's R1/R4 shape, verdict :35-40, :57-61). The gate is "no row-side function call plus budget", never "index used" (NOTE :356-360, :535-538). Door D1 is re-argued as "fuzzy function only, decided by measurement" (NOTE :269-273, :561).
- The 38 ms figure (NOTE :165-166) is a straight scaling of the verdict's 188 ms / 500k for ONE name-length column. The note says so and makes slice 0 measure the real key. Acceptable as a hypothesis, not a result.
- The write path has no missing writer: the key is GENERATED ALWAYS ... STORED, so imports, Customize-added fields, the agent and every other insert/update compute it in Postgres. There is no backfill job to forget. Enum labels and linked names are deliberately not denormalised into the key (NOTE :87-89), so a renamed option or renamed customer cannot leave a stale key. This is the strongest part of the redesign. The staleness risks that remain are about the LAYOUT, not the values: N1-N4.

====================================================================
2. A-items: answered in the body, not only in a table
====================================================================
Answered in the design text itself (I checked the section, not the status line):
A1 (NOTE :119-125, C7), A2 (:424-430, :485-492, C8), A3 (:126-129, C1 as a unit fixture), A4 (:130-138, C4), A5 (:443-462), A5b (:467-471), A5c (:424-427), A6 (:407-410, C11), A7a-j (E-table corrections, :283-292, :368-375, :416-423), A8a-g (:102-110, :184-187, :197-199, :94-97, :329-338), A9 (:269-273), A10 (:542-555), A11 D7-D10 (:559-570), A12 D1/D2/D4/D5 (:230-250, :463-466), A13 (:508-520, :385), A14 (:99-100, :393-399).
Answered with a residual defect (numbered below): A1 party-facing rule (N7) and linked names (N13), A2 picker control (N15), A7j/A8g pending state (N3), A8c live-set union (N1), A10 C10, C7 and two missing controls (N12, N15), A13 resolve rule (N11).

====================================================================
3. New claims checked against main
====================================================================
Confirmed:
- E24: DATE_TIME_WINDOW_ROW_CEILING = 10_000 (MSM:249); probeDateTimeWindowCeiling takes LOCK ... IN SHARE MODE then module_table_exceeds (MSM:3006-3035); report index ceiling 10,000 "counts once across all tenants" (report-index-build.ts:7-36).
- E25: 1,317.647 ms at 10,000 rows and 3,502.750 ms at 25,000; 2,000 ms trigger (docs/operations/runtime-slos.md:202-214).
- E8: the folded addColumn is ALTER TABLE ... ADD COLUMN ... GENERATED ... STORED run in the approved attempt (MSM:1376-1384, :6470-6475).
- Tables are pooled: the physical table name is a hash of the entity id only (packages/compiler/src/storage.ts:766, :3161-3178), and the expected catalog is merged across every tenant's live roots (MSM:5472-5514, :5516-5530).
- E15: a denied relation label or search child throws (GW:2373-2376, :2546-2549); a searched child must be unscoped with no read model (GW:2514-2523).
- Address parts are columns of the same row (MRI:10451-10464), so an address segment in a generated key is possible.
Wrong or overstated (wording unless marked):
- NOTE :309-311 "guarded by the existing module_table_exceeds probe ... exactly as probeDateTimeWindowCeiling": today the folded addColumn has NO ceiling guard (MSM:1376-1384), and the two existing guards REFUSE the attempt above the ceiling (MSM:3029-3034 throws DATE_TIME_WINDOW_CEILING_EXCEEDED; :1436-1441 throws REPORT_INDEX_UNAVAILABLE). "Activation succeeds and the element stays pending" has no precedent. See N3.
- NOTE :123-124 cites GW:886-910 as the party-facing discriminator. Those lines are inside authorizeOpenItemDetail (GW:864-897), a local flag on one report binding. See N7.
- NOTE :288-289 "every tenant's writes to that type stop": ACCESS EXCLUSIVE stops reads too, so every list and search on that type stops for all tenants. And runtime-slos.md:222-237: for the whole rewrite, every other tenant's prepare / executeApprovedAttempt fails MIGRATION_LOCK_TIMEOUT platform-wide. The note cites :207-213 but not this. Production effect: the outage is wider than the note prices.
- NOTE :239-243: a regex pattern cannot contain U+0000; the first range must start at U+0001.
Not verified: custody trigger lines (MSM:1587, :2681-2682, :3726), 0061:8, composition-root lines, that "DROP COLUMN x, ADD COLUMN x" in one ALTER TABLE is accepted (builder check in M5). Also open: list queries can carry a read model (GW:906, :2520; MRI:1193, :1294). The note never says where the key lives, or what search does, for a list served from a read model. I did not trace it; the note should state it.

====================================================================
4. AMENDMENTS
====================================================================

--- The stored key on a table shared by all tenants ---

N1 [production, confirmed premise / inferred consequence]. Slot numbers collide across tenants.
- NOTE :179-181: "Each profile field gets a slot number the first time it enters the layout ... recorded in the storage target in lineage order." A storage target belongs to one release of one tenant. The table is shared (storage.ts:766) and the expected shape is the merge of every tenant's live roots (MSM:5472-5514).
- Scenario: tenant A adds custom field "Gate code" to Customers; tenant B adds "Loyalty tier". Each lineage hands out the next free number, so both claim slot 13 for different columns. mergeCompatibleEntity refuses any named element that differs between roots (MSM:5568-5584, LIVE_SET_SHAPE_CONFLICT), so B's activation is refused because of A's customization. If a merge rule is added instead, one generated expression has two fields under one marker, and a query allowed to read slot 13 reads both.
- Also breaks NOTE :332-334: a fresh-tenant replay cannot reach "the same layout" when the layout depends on the order in which OTHER tenants activated.
- Change: do not number slots. Derive the segment tag from the field's physical column name (already a tenant-independent hash, storage.ts:3161-3178), encoded in private-use code points so no query token can match it. The table layout is then a plain set union ordered by physical name, like mergeColumns (MSM:5621-5700), and needs a stated merge rule there. Control: two tenants each add a different field to the same type, both activate, each finds only its own.

N2 [production, inferred]. Every tenant's rows carry every other tenant's empty segments, forever.
- NOTE :173-175 emits marker + coalesce(value, '') for every slot, and slots are never removed (:180). An empty segment is about 5 bytes (U+001E, a 3-byte private-use char, U+001F).
- Scenario: 200 tenants each add 4 custom text fields to Customers: 800 foreign slots = about 4 kB of markers on every customer row of every tenant. That is past the 2 kB line where keys are TOASTed (NOTE :195-196 says that is the slow case), so M1's 150 ms is at risk for tenants who customized nothing, and the generated expression has 800 terms. (PostgreSQL's 1,600-column cap bounds this, but only at a size that is already too big.) Slice 0 would not see it: its fixture has no foreign slots (NOTE :342-346).
- Change: emit a segment only when the value is not null/empty (CASE WHEN ... THEN marker || value ELSE '' END). Add an M1/M2 variant with 200 foreign slots so the claim is measured.

N3 [production, confirmed]. Above 10,000 pooled rows a new field is "pending", but nothing in any slice ever applies it.
- The ceiling counts all tenants (report-index-build.ts:9). 100 tenants with 100 customers each is already over. In a real fleet almost every Customize field add lands above the ceiling.
- NOTE :312-319 says the rebuild then waits for an operator maintenance window. Slice 1 lists "the ceiling and the pending state" (NOTE :517) and the online family is "filed, not built" (:320). No slice builds the thing that runs the pending rebuild in a window, the receipt it writes, or the operator command. Today's code only refuses (section 3 above).
- Scenario: a business adds "Serial number", sees "Search by Serial number starts after the next maintenance window" (NOTE :150-151), and it never starts. Before this design that field was searchable at once when the list shows it, because today's list search folds any selected column without a stored fold per row (MRI:10466-10474, confirmed). So this is a regression for the exact case the owner asked for ("works in customized modules").
- Also: with a pending element, the catalog check "pins the exact expression" (NOTE :336) against a table that deliberately does not match the tenant's target. The note must say what verifyCatalogOnClient expects (MSM:413-434; the existing allowed-missing set is only for objects that do not exist yet, MSM:6477-6510, not for a column that exists with an older expression).
- Change: (a) put the window executor in slice 1 or say plainly that slice 1 is pre-tenant only; (b) state the catalog rule for a pending rebuild; (c) owner option for door D9: while a field is pending, either it is not searched (the note's choice), or it is searched with today's per-row predicate on that one column. The second keeps today's behaviour but is the shape the verdict measured at 1,005 ms per 500k rows for one column (verdict :122), about 200 ms at 100k, and it needs an exception to the note's own "no row-side function call" guard (NOTE :358-359). The owner should choose knowing both prices.

N4 [production, inferred]. The fast shape K can be chosen from stale knowledge and then matches a hidden or excluded field.
- NOTE :206 uses K "when R equals the stored layout", and :210-211 correctly lists "another tenant's custom slots" as a reason to use S. The intent is right; the source of truth contradicts it. NOTE :317-319 says the runtime learns the built layout from the tenant's own active release plus that element's receipt. Another tenant's activation changes the physical layout without touching this tenant's release.
- Scenario: Customers has a first-party "Internal remarks" field that tenant A leaves out (authored exclude, or cut by the 12-field cap). Tenant B switches it on; the shared key is rebuilt with that segment for every row, including A's. A's runtime still believes layout = A's profile, picks K, and A's clerk now matches on Internal remarks, a field no A list shows. That is the A1 oracle again, opened by another tenant's click.
- C6/C7 (NOTE :549-550) revert S to K inside one tenant; they do not model the layout growing underneath.
- Change: decide K vs S from a table-level record of the physical layout, written in the same transaction as the rebuild and read per request (or always use S and let M2 be the budget). Control: tenant B grows the layout after tenant A's release is active; A's search for a value that exists only in the new segment of an A row returns nothing.

N5 [production, confirmed]. The 10,000-row ceiling is borrowed from a cheaper statement.
- The 1.3 s at 10,000 rows was measured for one fold of one column (runtime-slos.md:195-205). The key is up to 12 fields, each through fold + translate + regexp_replace in a non-inlined function (NOTE :232-246; the verdict notes such functions are never inlined, verdict :173-176). runtime-slos.md:212-214 says row count is not the criterion.
- NOTE :354 records M5 "against the 2,000 ms trigger" but does not say what happens if it misses.
- Change: the rebuildSearchKey ceiling is set by M5 (the largest row count measured under 2,000 ms with a 12-field key), may only be lower than 10,000, and M5 must also record reader blocking and the platform-wide materializer lock (runtime-slos.md:222-237).

N6 [production, inferred, builder check]. Each rebuild burns a column number; the table eventually refuses.
- NOTE :287 rebuilds with DROP COLUMN + ADD COLUMN. PostgreSQL never reuses a dropped column's number and caps a table at 1,600 including dropped ones. The pinned image is 16.14 (verdict :111), which has no ALTER COLUMN ... SET EXPRESSION (that arrived in 17).
- Scenario: a shared Customers table rebuilt once per tenant customization. After roughly 1,500 rebuilds, the next ALTER fails with "tables can have at most 1600 columns" for every tenant, and only a full table recreate fixes it.
- Change: say so, batch pending rebuilds (the note already batches per window, :315), add a counter and an alarm, and file the move to SET EXPRESSION with the next major upgrade. Slice 0 M5 should confirm the single-statement DROP+ADD is accepted and count attnum.

--- Hidden-field oracle ---

N7 [wording with production effect, confirmed]. "Party-facing query" is not shown to exist as a property of a list query.
- NOTE :123-124 and door D7 (:567) rest on telling party-facing lists from staff lists. The cited lines do not supply that: GW:886-897 is a local flag in one open-item report path, and the only party-related key I found in packages/canonical-model/src/schemas.ts is that report's partyQueryId (:2500-2502). I did not search every package. If D7 is ruled yes with no real discriminator, the builder has nothing to branch on, and the safe default (selected only) is lost for whatever party list exists later.
- Change: name the compiled attribute that marks a query as party-facing (or add one), and default to "selected fields only" when it is absent.

N8 [production, low, inferred]. S leaks a count through timing.
- NOTE :212-215: the regex runs only on rows whose key contains the token anywhere, including unreadable segments. Time therefore grows with the number of rows whose HIDDEN field contains the text. One row is not measurable; ten thousand are.
- Change: accept and state it, or measure M2 with the regex alone. Not a blocker.

N13 [production, confirmed from the note's text]. Linked names can search every field of the linked record.
- NOTE :88-89 says a relation is searched by the target's display field, and a child by its display and identifier fields. NOTE :224 writes the subquery as "K or S over target.nsm_search_key". K is the whole key.
- Today the label must be one selected field of the target's list query (GW:2343-2350).
- Scenario: an Orders list shows the customer's name. If the subquery uses K, a clerk types into the Orders search and orders appear when the text is in the customer's notes, phone or tax number: fields that neither the Orders list nor (possibly) the customer list shows. Same character-by-character read as A1, through the link.
- Change: the subquery is always S, with the target's readable set = the fields in :88-89 that the target query selects. Add a C7-style control: a value present only in another field of the target matches no source row.

N14 [production]. The readable set is defined only for key slots.
- R (NOTE :203-204) is a set of slots. Not stated: rank 0/1 (:371) and the 1-2 character prefix tier (:222-223) use readable slots only; enum-label matches, which are not in the key (:87), obey the same set. Scenario: an unselected Status enum; typing "over" makes overdue rows appear on a list that does not show Status.
- Change: say R governs every tier and the enum match. C7's revert "widen R" touches only slots, so add one revert for an unselected enum.

Checked and found sound: a match cannot span segments (NOTE :182-183); tokens carry no LIKE or regex metacharacters after normalisation (:239-243); counts come from the same filtered scan (:226-228); fuzzy confirms on readable segments (:256-261); the model's cited field indices are limited to shown columns (:427-430).

--- Cross-company ---

Sound as designed: company scope and the target query's own filter inside every subquery (NOTE :134-138, :224-225), company-scoped children never derived, C2 with one revert per site. No new cross-company path found in the key itself (one row's key holds only that row's values).

--- Fuzzy measurement plan ---

N9 [production, inferred, builder check in slice 0]. Two holes in M4.
- pg_trgm decides what is a "word character" from the DATABASE locale, not from the column's COLLATE "C". Under a C-ctype database every non-ASCII letter is a separator, so Greek, Cyrillic and accented names get no typo tolerance; under libc/ICU it can change with an OS upgrade. That is the same hazard A12 made the note pin for the exact tier. M4 must record datctype and include non-Latin typos in the recall set.
- NOTE :262-264 claims the prefilter leaves recall unchanged. The prefilter's trigram set (interior 3-grams plus one start 2-gram) is not pg_trgm's set (which pads word starts and ends), so the claim is unproven for 3-4 character tokens. M4 must assert that prefilter-on and prefilter-off return the same rows on the recall set, not only time them.
- NOTE :276-278 (statement_timeout 150 ms, show "Ask AI" on expiry) means the same search sometimes shows close matches and sometimes does not, and pushes people to the paid path under load. Keep it only as a logged fallback, and count expiries in the usage record.
Otherwise the plan is sound: runtime role, forced RLS, nonzero visible rows, recorded reds, no index asserted, and a stated "does not ship" outcome.

--- AI pacing and cache ---

N10 [production, confirmed from the note's own numbers].
a. A reservation with no settle path is lost. NOTE :455-459 reserves USD 0.05 and settles "after the calls". Pickers cancel a find whenever the text changes (:402-403); a crash or timeout also never settles. The daily automatic allowance at the default is about USD 0.17 (:451-452), so three abandoned reservations end automatic AI for the day. Change: settle in a finally path (abort after the request was sent settles the capped maximum, abort before settles zero) and expire unsettled reservations after the 10 s timeout. Control: three cancelled finds, the fourth still runs.
b. At the default the owner's "runs on its own" means about 8 automatic finds per company per day (0.17 / 0.02). Door D6 (:566) should say that number in plain words.
c. With a small budget the daily share can be below one reservation (budget USD 2: 1.00 / 30 = 0.033 < 0.05), so automatic finds never run until late in the month. State a floor of one reservation per day while money remains.
d. Say that the reserve row is keyed by tenant, environment and company (the usage row is, :463).
Cache scoping (:467-471) is sound: tenant, environment, proven company, person, grant digest, list-request digest, text, release, and every cached id re-read. State that the re-read uses the same list request (filters and parent scope), not only the same query.

--- Resolve fallback ---

N11 [production, confirmed]. One caller already auto-labels a single widened hit as exact.
- packages/operations-agent/src/session.ts:1098-1108: when resolve finds nothing, the agent runs the list with search = text and reports outcome 'exact' when exactly one row comes back.
- Today that list search is a substring over shown columns. After slice 1 it also matches tokens spread over different fields, linked names and child lines (and unshown fields if D7 is yes). Scenario: the agent is told "bill Acme"; no customer is called Acme, but one customer's note says "referred by Acme". One hit, outcome 'exact', and the agent binds the invoice to the wrong customer. This is not the new candidates field, so C12 (NOTE :555) does not cover it.
- Change: after slice 1 that fallback reports 'exact' only for rank 0 on an identifier or display segment, otherwise 'ambiguous'. Add it to C12.
- Confirmed safe: the shell scan opens only on outcome 'exact' with one record (apps/web/src/surface-launcher.ts:395), and resolve already returns 'ambiguous' with records today (MRI:6580-6586), so a separate candidates field leaves those callers unchanged. Imports were not traced to a resolve call.
- Also state: candidates obey the resolve query's own readable set and are never returned on a party-facing query (otherwise "prove you know the number" becomes "browse by typing").

--- Controls that would not turn red ---

N12 [production].
- C10 (NOTE :553): the cache has two defences, the key and the re-read of every id. Dropping company from the key alone stays green because the re-read removes company A rows. Revert each with the other disabled.
- C7 needs the extra reverts in N13 and N14.
- C6/C7 do not cover N4 (layout grows under an active release).

N15 [production]. Two controls the first read asked for (A10, A2) are still missing from the table at NOTE :542-555.
- "Matched in" names only a field the row shows (rule at NOTE :139, no control).
- A picker suggestion is never preselected and always carries "Check" (rule at NOTE :491-492; only a web test at :529, no revert-then-red).

====================================================================
5. Slices
====================================================================
- Slice 0: build now. Add to its plan: foreign-slot variant (N2), 12-field rebuild with reader blocking and attnum (N5, N6), datctype and prefilter equality (N9), regex-only S timing (N8).
- Slice 1: not yet. Needs N1 (segment identity), N2 (empty segments), N3 (who applies a pending rebuild, and what a pending field does meanwhile), N4 (K decided from table-level truth), N13 (linked names always S) and N14 (R governs every tier) written into sections 2-3, plus slice 0's M1/M2/M5. N7, N12 and N15 are wording and control fixes that can land with it. The profile derivation, the search key on fieldDefinition and the normalising function (sections 2.1, 2.2, 3.4) are sound and are not what is blocked.
- Slice 2: only after M4 passes with N9.
- Slice 3: after doors D8 and D5/D6, with N10.
- Slice 4: with N11.

====================================================================
6. Kept
====================================================================
One stored key filtered without an index; generated column as the only writer; selected-fields-only until D7; no model-written text on screen; shortlist numbers; reserve-then-settle; cache key plus re-read; "never auto-accepted" as a stated rule; measurement before promises.
