# SMALL-GAPS-271 — Five small gaps of general blocks

Status: IN PROGRESS (design; built part by part)
CI tier: pending full
Branch `packet/SMALL-GAPS-271` from `origin/packet/BATCH-270` b07ff7aaa. PROOF-2 list: REPAIR S20, S3, S33 and MAKE 22, 41, 12.

## Design
### 1. A list cut by a linked record (REPAIR S20)
- **Exists:** a saved view keeps rows by a choice or stage of its OWN record or by "mine" (`customization/src/apply/list-view.ts` `resolveViewFilters`); the page, the tab counts, the CSV and a card on Today all read the view (`apps/web/src/list-declaration.ts` `declaredListArguments`, `apply/metric-card.ts`).
- **Smallest:** a view may hold `linked`: a link shown as a column of the list, a choice or the stage of the record it names, one or more values, and "only" or "leave out". It is one more condition of the one statement (`module-runtime-interpreter.ts` `listSharedRecords`), so list, count, card and CSV cannot differ. A row whose link is empty is kept by "leave out" and dropped by "only".
- **Who:** the link's own read decides, as for its name in the column, and the field must be one the linked list shows this person. Who may not read it gets the refusal of the view, never the uncut list. Calendar, Map and Board refuse such a view by name.
- **Amounts:** 3 open tasks, one of a Draft job: view and count 2; the job is opened: 3; back to Draft: 2.
### 2. "At least one of these" (REPAIR S3)
- **Exists:** `compiler/src/formula-validation-examples.ts` multiplies every value of every field and cuts at 512 rows, so with four texts the first field is never empty and no refused example is found. Two and three optional texts pass today. With the record's name (always required) in the rule, no record can ever break it.
- **Smallest:** when the first rows prove nothing, a second set is tried: all empty, all filled, then one and two fields changed from those. Designs that compile today keep their bytes. A rule that names a field which is always filled is refused in words that name the field.
### 3. Clocked hours say what still runs (MAKE 22)
- **Exists:** `platform.time_seconds_for_records` (0285) adds ended entries; the page says "Open clocks are not counted."
- **Smallest:** one read function beside it (migration 0304), same arguments and same right, gives the running clocks and their seconds. The total stays 2.25 for sums and formulas; page and list read "2.25 · 0.50 running". Withheld with the total, whole.
- **Amounts:** 1.50 + 0.75 = 2.25, 0.50 running; clocked out: 2.75 and nothing running.
### 4. Work ordered outside counts from the order on (REPAIR S33)
- **Exists:** the record's margin counts what is posted (`ledger_record_pl`); a bill line can name the record as its cost and the order line it is for (`ordered-for-cost.ts`).
- **Smallest:** one declaration an owner adds, "Ordered cost": which order line, its link to the record (or to a line of it), its amount, and the order's stages that count. The page then shows, under the posted cost and never added to it without a name, "Ordered, not billed: 120.00" with each order. An issued bill line that names the order line and the record replaces it; a void brings it back. Nothing is posted.
- **Who:** the reader's own reads of orders, bills and their lines; one that is missing: "not shown to you", no figure.
- **Amounts:** cost 0.00, ordered 120.00, together 120.00; billed 135.00: 135.00, 0.00, 135.00; void: 0.00, 120.00, 120.00.
- **Out:** goods kept in stock (they cost the record when taken); the difference of 18.00 or 12.00 as a line to bill.
### 5. MAKE 41 and 12
Read first; what is small is built, the rest is written here.

No new right, role, account or tax rule. Undo of 1, 2 and 4: take the view, rule or declaration off; nothing stored depends on it. A company that adds none of them sees nothing new, but for the words of 3.
