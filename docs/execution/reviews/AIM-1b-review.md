VERDICT: FIX

Packet AIM-1b, head 5011d6fa6 (code at 4ea2d8cb4), base origin/packet/TRAIN-3 5ea65f0fd. Read-only review from a git archive.
Reproduced: `node --import tsx --test test/unit/import-profile.test.ts` 17/17; all 7 controls red for their declared reason (replayed by hand in the archive copy, each `original` occurs exactly once). Every example below was run against the archived code; outputs quoted are real.
Paths: P = packages/runtime/src/import-profile/profile.ts, E = .../exact-decimal.ts, T = test/unit/import-profile.test.ts.

BLOCKING (silently wrong money, or a leak)

1. P:203, P:503-513 — a total row that the label rule misses stays a data row and the money sum is doubled with no flag.
   Example a ("Totals"): [Num,Customer,Amount] / 1,C-001,10.00 / 2,C-002,20.00 / Totals,,30.00 -> dataRows [2,3,4], Amount sum 60.00, hasOwnTotalRow false, flags [].
   Example b (total row carries a currency cell): [Num,Customer,Amount,Currency] ... / Total,,30.00,CAD -> same: sum 60.00, flags []. (P:511 needs every other filled cell to be a number.)
   Example c ("Subtotal" is one word, TOTAL_LABEL needs a word break before "total"): rows 10, 20, "Subtotal 30", 5, "Sub-total 5", "Grand Total 35" -> the Subtotal row is data, sum 65.00.
   Fix: widen the label (totals, subtotal, sub total, sum) and allow non-numeric cells in a total row (ignore text cells, or only require the money columns to be numbers). Independently add an arithmetic-only suspicion: a data row whose every numeric cell equals the sum of the rows above it (or of its segment) raises a flag (`possibleTotalRow`) so a missed label is never silent. Tests + a control for each.

2. E:76-89 — any three capital letters next to a digit are taken as a currency code, so codes and quantities become money and keys are lost.
   Example a: [Invoice,Customer,Amount] / INV1001,C-001,10.00 / INV1002,... / INV1003,... -> column Invoice is type money, totals [{currency:"INV", sum:"3006"}]; it is no longer key-eligible; rowIdentity {stable:false} and flag noStableRowIdentity on a file that has a perfect key. Same for REF1001, JOB 1001, SKU123.
   Example b: [SKU,On hand] / A-1,"5 PCS" / A-2,"12 PCS" -> On hand is money in currency "PCS" (also BOX, KGS, LBS, HRS).
   Fix: accept a leading/trailing code only when it is a known ISO 4217 code (a closed list as data; CURRENCY_MINOR_UNITS_V0 alone is too short since EUR must still sum), otherwise the cell is not an amount. Test: INV1001 column is text and is the key.

3. P:715-724 — a currency column value the code cannot read falls back silently to the company currency.
   Example: [Ref,Amount,Currency] / A,10.00,US / B,20.00,"US Dollar" / C,5.00,CAD with company CAD -> totals [{currency:"CAD", sum:"35.00", minorUnits:"3500", rows:3}], no bad row, no flag. 30.00 of US money is reported as CAD. This is the "never converted" promise broken by relabeling.
   Fix: when a currency column exists and its cell is filled but is not a 3-letter code, do not default; add a bad row (new reason `currencyUnreadable`) and keep the row out of every total (or total it under currency null). Default to the company only when the cell is empty AND no currency column exists (or decide and state the empty-cell rule). Test + control.

4. P:204-206, P:757-761 — gross/open is guessed from single words; claim 3 ("never guessed") is false, and amendment 29 gates on zero wrong gross-versus-open calls.
   Example (run): headers Amount Paid, Tax Amount, Discount Amount, Total Qty -> all four role "gross" (Total Qty is also typed money and summed as CAD 7 = 700 minor units). An A/R aging table [Customer, Current, 1 - 30, 31 - 60, Total] -> "Total" is role gross although every figure in that report is still-open money. A bank-statement running "Balance" -> open, and its sum is reported as an open total.
   Fix: gross only when the name has a gross word and no qualifying word (paid, tax, discount, credit, debit, net, fee, qty, quantity, hours, rate); bare "Total"/"Amount" is gross only when the same table has a separate open column, else unknown. Quantity words beat money words for typing. Tests for each of the names above, and a control on the qualifier guard.

5. P:214-254 — the secret-name classifier is narrower than INTEGRATIONS I3 and leaks samples. I3 (INTEGRATIONS.md:224) is a substring match; the whole-token rewrite (done to spare "Business") misses plurals, joined words and all-caps.
   Example (run): [Code,Passwords] / C-1,hunter2-canary / C-2,letmein -> column {"name":"Passwords","secret":false,...,"samples":["hunter2-canary","letmein"]}. Also not secret: loginpassword, USERPASSWORD, Password2, creditcard, CARDNUMBER, accesstoken, authtoken, Tokens, Secrets, "API Keys".
   Fix: substring match for the unambiguous stems (token, secret, password, passwd, apikey/api key, authorization, signature, iban, creditcard), whole-token match only for the short ones (sin, ssn, card, pin). Test table of names (both the must-flag list and Business/Discard/Since must-not-flag) and a control.

6. P:417-432, P:469-472, P:596 — when a data row is taken as the header, cell values are published as column names, including for a column already judged secret.
   Example (run): headerless file C-001,hunter2-canary-pw,Q7rT2mX9pL4vB8nKc3Hd6Wz1 / C-002,letmein,Zz7r... -> headerRow 1; columns named "C-001", "hunter2-canary-pw", and {index:2, name:"Q7rT2mX9pL4vB8nKc3Hd6Wz1", secret:true}: the token itself is stored as the secret column's name. Row 1 is also dropped from data and no flag is raised (`noHeader` only fires on an empty table).
   Fix: (a) run isSecretShapedValue over the header cell too and replace a secret-shaped name with "Column N"; (b) when headerRow is null and the chosen header row looks like the rows below it (same per-column shapes, e.g. a key-shaped first cell), flag `headerUncertain` so the AI/person header suggestion the design describes has something to hang on.

SHOULD FIX (flagged or fail-safe, but wrong or claimed otherwise)

7. P:538-549 and record claim 2 — the claim says rows are excluded "only when a Total label AND the arithmetic agree"; the code excludes on the label alone.
   Example (run): [Item,Qty,Price] / Hinge,4,2.50 / Bracket,1,3.00 / "Total Station",2,4500.00 -> row 4 is excluded as grandTotal, hasOwnTotalRow true, flag ownTotalDisagrees, Price sum 5.50 (a real 4500.00 item is gone and the file is reported as "its own total disagrees"). In the middle of the file the same row is excluded as totalMismatch. The only guard test (T:202) has a text cell (City) in the row, so it never reaches this path.
   Fix: either keep a label-only, arithmetic-disagreeing row as data with a bad-row mark when its label cell sits in a column that otherwise holds data values (here Item), or reword the claim to "label + numbers-only; disagreement is flagged". Add the Total Station case as a test.

8. P:281-284, P:271-276, P:594 — one value flags the whole column, and two shapes hit ordinary business data (the shapes come from I3, so this is a note for INT-3 as well).
   Example a (run): 25 EAN-13 barcodes -> column Barcode SECRET. About one random 13-digit number in ten passes Luhn, so nearly every barcode column of 30+ rows is dropped (distributors).
   Example b (run): an Id column of UUIDs (36 chars, letters+digits+hyphen) -> SECRET; the key moves to the Name column.
   Fails safe (a person can tick the column back), but the key and relations are lost. Fix: require a majority of values to be credential-shaped (or name + one value), exclude the canonical UUID shape, and require 15-19 digits or a card-prefix check for PAN.

9. P:762-775 — the own-total check adds all currencies of a column together.
   Example (run): [Ref,Amount] / A,"USD 10.00" / B,20.00 / Total,20.00 -> ownTotal {value:"20.00", agrees:false} and flag ownTotalDisagrees although the CAD total is right; a file total of 30.00 would "agree" by adding USD to CAD. Fix: with more than one currency in the column, compare per currency when the total row names one, else report agrees:null / a `mixedCurrencyTotal` flag.

10. E:121-128, E:146 — unbounded exponent in a stored number cell.
    Example (run): number cells "1e3000000" and "1e-3000000" in one column -> profileTables takes 1.9 s and returns a 6 MB profile string; one more digit in the exponent is minutes of CPU, and beyond that a RangeError out of a "pure" function. file-table.ts:17 says a CSV number cell carries the raw cell text, so the bound is not guaranteed by the parser. Fix: refuse |exponent| > 400 (outside IEEE double range) -> null (type miss).

11. P:441-445, T:484 — the 64-column limit has no test and throws with code `aiImport.tooManyRows` (run: 65 columns -> code tooManyRows, message "more than 64 columns"). Add a test; give it its own code or rename the one code to cover both.

12. Controls missing for stated invariants (brief: every invariant has a test and a real red). Present and really red: 7/7 as listed. Absent:
    - claim 1, second half (more decimals than the currency -> bad row, minorUnits null; P:732-740) — test T:452 exists, no control;
    - claim 2, second half ("Total ..." on a full data row stays data; P:509-512) — test T:202, no control;
    - claim 6, value-shaped secrets (P:594) — test T:299, no control; and nothing proves "no key or relation" for a secret column;
    - claim 7, the row limit (P:436) — test T:484, no control; determinism has a test that can only fail on randomness.
    Add one control each (four entries).

13. P:825-832, P:853-857 and design section 3 ("candidate keys: unique, non-empty") — a key with blanks and duplicates is reported as `rowIdentity.stable: true`.
    Example: the test's own customers fixture: key [0] has 1 blank and 1 folded duplicate (C-007/c-007), strict:false, yet stable:true (T:339-345). Amendment 11 identifies rows by source key; two rows then share one identity and one has none. Also any accidentally unique free-text column counts (run: [Description,Qty] with three different descriptions -> stable, key [0]); the keyless test only passes because its rows are duplicates.
    Fix: stable only for a strict key; a non-strict best key is reported as `{stable:false, reason:'keyNotUnique', key}`. State in the record that a unique free-text column counts as a key, or require a key-word name for the primary.

14. P:559-565 — once any subtotal exists, every data row with a single filled cell is silently dropped as a group header.
    Example (run): 1,C-001,10.00 / "2",(empty),(empty) / Total C,,10.00 / ... -> row 3 is groupHeader, not data, no bad row. Fix: treat as group header only when the cell is in the label column of the subtotals (or the first column); otherwise keep as data.

15. P:402-432 — a title row with two filled text cells is chosen as the header.
    Example (run): "Harbour Supply","Printed 2026" / blank / Num,Customer,Amount / rows -> headerRow 1, columns "Harbour Supply" and "Printed 2026" only, the real header row is data row 3, Amount column lost, no flag. Fix: prefer the header-shaped row whose width matches the rows that follow; flag when two candidates exist.

RECORD

16. docs/execution/packets/AIM-1b.md — (a) claim 2 and claim 3 are false as worded (findings 7 and 4); (b) "beside FILL's file-read.ts": no file-read.ts exists anywhere in this tree; (c) "packet/AIM-0 had not been pushed": origin/packet/AIM-0 exists now (1ec7dbba), so the local fixtures should be swapped for or checked against that corpus in the fix round (it carries the keyless and re-export files amendment 5 names); (d) line 4 `CI tier: full (pending)` is the form check-records warns about; AGENTS.md:104 says a pending tier is not eligible for the queue, which matches "rides a train". Other gate lines are plausible: 151 manifests counted, sandbox.ts:25 is 90_000, test registered last in both package.json and reachability-producers, scope is the 9 files listed.

Not defects (checked): exact arithmetic in exact-decimal.ts (bigint throughout, no Number on amounts, rescale refuses to drop digits, minor units null rather than rounded); stored-number exponent reading; deterministic ordering; secret columns kept out of keys, duplicates, relations and samples when the name or a value is recognised; relation threshold deviation (single miss allowed) is declared in the record.

For the owner
The money arithmetic itself is exact, but the code that decides what the numbers mean still guesses: a total row labelled "Totals" or "Subtotal" doubles the file's total without warning, "INV1001" is read as money in a currency called INV, US-dollar rows can be counted as Canadian, and a column called "Passwords" has its contents stored and shown.
Nothing here is wired to a screen yet, so no customer data is at risk today; it needs one fix round (findings 1-6 first) before the intake packet builds on it.

## Orchestrator ruling (2026-12-11)
FIX: all sixteen findings adopted. Guiding rule: when the profiler is unsure, it flags and asks; it never silently guesses money, currency, totals, keys or headers. Score every fix against the AIM-0 corpus now on origin/packet/AIM-0 (merge it in, never rebase) and add each review case as a fixture-backed test. Secrets: widen name matching to I3 and never store a secret-column sample; one value alone never decides a column (fail-safe flag kept, key and relations kept). Exponents bounded. Each guard gets a control. Reviewer: Fable 5.2.
