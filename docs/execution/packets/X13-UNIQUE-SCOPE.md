# X13 · Scoped unique fields

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46273412563 (TRAIN-AN train full)

Fix round complete on executable `f1b7fa96035f0847da8e0e9cce11c91a97784aa1`. PostgreSQL and repository hygiene passed. [Hosted evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46250898269)
Customize and its AI drafter declare live uniqueness across the tenant environment, within each company, or within each line’s parent. The same rule covers rental asset tags, service serials and distribution part numbers.
On create, update and restore, optional scoped text stores an empty string as NULL. Required scoped text, such as the test’s Required code, refuses an empty string by field name.
On a company-owned type, the “Across all companies” scope discloses only that the value exists elsewhere. The refusal names the field and omits the record and company.
Document numbering retains its existing key. A scoped declaration on a numbered field is refused by field name.
## Stays narrow
Single-line text uses case folding alone, matching document numbers, and preserves whitespace and Unicode normalization distinctions. Whole numbers compare exactly.
Single-field keys give each refusal one field to name. Composite keys need a declaration and a shared refusal across fields.
The closed set of scopes uses established tenant, company and mandatory parent identities. Arbitrary relations need their own scope eligibility rules.
Adding uniqueness to an existing field needs validation of existing rows and is deferred to a later packet. An existing type may gain a new optional unique field.
Verification probes folded text and exact whole-number duplicates once their indexes are available. Activation checks the physical index for an added field before serving.
Try it in Customize with a text field unique within each company. Save two empty values in one company, then save a text value twice to see the named refusal. Clear the first value to reuse it.
Surface reader rung 70. The preceding serving binary query, replay and named refusal proof is owed before the first tenant.
