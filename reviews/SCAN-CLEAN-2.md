Verdict: ACCEPT
25f983030aabec1b4aa862a7f5051645ef88f7c3

Base 610cd3762. Read in full; no repository test was run. The old and new patterns and helpers were copied out and compared on random texts in a scratch folder.

Blocking: none.

1. Same texts as before: yes, no input differs.
- `line-words.ts` FIELD_ID: a run of `[a-z0-9.]` can only be followed by `:field.` at its end, so if the first letter of a run fails, every later letter fails too. The new extra matches hold no `:field.`; `candidates.has(id)` ignores them, because candidates are full field IDs. 1.5 million random texts: 0 differences.
- `taken-billing-words.ts` plainDecimal: 1.5 million random texts, 0 differences. "0"->"0", "0.00"->"0", "100"->"100", "-0.50"->"-0.5", ""->"", " "->" ", "1.0 "->"1.0 ", "1."->"1.", ".0"->"". An exponent is mangled exactly as before ("1.50e10"->"1.50e1"); stored decimals never have one.

2. No test is weaker.
- `pageText` equals the strictest old page reader (buying-orders-pages, plus `&lt;`/`&gt;`) on 400,000 random well-formed pages. Two differences by design: an unclosed `<style>`/`<script>` drops the rest, as a browser does (the product writes none), and `&lt;`/`&gt;`/`&nbsp;` are decoded. No test using these helpers asserts on the encoded form. Neither old nor new looks at CSS or `hidden`, so nothing changes between visible and hidden.
- `bodyRows` returns the same rows for well-formed tables; for malformed ones it returns more or shorter rows, and its one user compares with deepEqual, so it is stricter.
- `bill-stages`, `document-numbering`: the old patterns were fully escaped literals; `includes` is the same check. The control `bls-chosen-stages-ignored` still finds its sentence in the new message.
- `tax-report-page`: only a literal `<>` would now be kept (stricter). `workflow-host`, `visible-text`: same result.

4. Rightly left alone: the cookies (`__Host-` values the browser must send back), SHA-1 in `uuidV5` (stored names), `evidence.yml` (described for the orchestrator only). The diff touches no .github file, permission, session, migration or grant.

Filed (no round):
- 3. Still quadratic on typed text: `apps/web/src/control-semantics.ts:140` `canonicalDecimal`, `/0+$/u` on a posted decimal field (from `surface-runtime.ts:15156`, `surface-composition.ts:6429` and `:6576`, `document-editor.ts:2035` and `:4060`). Input `0.` + 65,000 zeros + `1`: 1.7 s a call here, 3.5 s in `decimalProblem`, which calls it twice; the server answers nobody meanwhile. It needs a signed-in person, the 64 KiB form cap bounds it, it is older than this branch and the brief said not to sweep bounded places. It is the same request text that BATCH-273 cured one layer lower in `validateMutationInput`, so that cure does not help a form post. Cure at the join, one line: `withoutTrailing(match[3] ?? '', '0')` from `linear-text.ts`, with the timed test beside the BATCH-273 one.
- Same shape and bound, smaller reach: `stock-numbers.ts:93` (typed lot quantity), `formula-text.ts:165` (owner's formula), `inventory-posting-capability-executor.ts:1534` (line quantity).
- The record's line "the other `/0+$/u` trims read stored decimals (column type) or computed digits" is therefore not right for these four: their bound is the HTTP body cap.

To run at the join: types, lint, `regen-shared --check`; unit `linear-text`, `visible-text`, `tax-report-page`, `invoice-words`; integration `workflow-host`; PostgreSQL `bill-stages`, `document-numbering`, `staff-reversal-by-hand`, `tasks-survive-staff`, `role-choices`, `merge-running-time`, `step-posting-books`, `step-posting-words`, `cash-flow`, `buying-orders`, `opening-bills`; the control `bls-chosen-stages-ignored`; `repository-hygiene` with a real Docker (the lane could not). Then read the code scan on the batch pull request: the lane did not rerun it.
