# X13 · Scoped unique fields

Built on `packet/X13-UNIQUE-SCOPE` over APPLY-SPLIT. Hosted checks pending.
A field's value is unique within a scope. Tenant records and their lines use the same declaration for rental asset tags, field service serials and distribution part numbers.
Customize and its AI drafter offer uniqueness across the tenant environment, within each company on a company-owned type, or within each line's parent. PostgreSQL enforces it on live rows.
Single-line text (including codes) uses Unicode case folding. Whole numbers compare exactly. Adding a field to an existing type requires an optional, new column so old rows can stay empty.
Try it in Customize by adding a text field unique within each company. Save a value twice in one company to see the field's refusal. The same value saves in a second company.
Surface reader rung 69. Before the first tenant, run the actual preceding serving binary, answer a query on the predecessor, reproduce its existing customization bytes and verify named refusal of a release carrying the scoped key.
