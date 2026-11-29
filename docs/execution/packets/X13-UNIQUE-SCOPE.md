# X13 · Scoped unique fields

Ready for integration on `packet/X13-UNIQUE-SCOPE` over APPLY-SPLIT. Tested executable tip `bfc70636e81792e0cc401e9d9b3df2a02905e83d`.
A field's value is unique within a scope. Tenant records and their lines use the same declaration for rental asset tags, field service serials and distribution part numbers.
Customize and its AI drafter offer uniqueness across the tenant environment, within each company on a company-owned type, or within each line's parent. PostgreSQL enforces it on live rows.
Single-line text (including codes) uses Unicode case folding. Whole numbers compare exactly. These types have one unambiguous stored value for comparison. Adding a field to an existing type requires an optional, new column so old rows can stay empty.
Try it in Customize by adding a text field unique within each company. Save a value twice in one company to see the field's refusal. The same value saves in a second company.
The PostgreSQL test passed for duplicate creates, updates and restores, cross-scope reuse, multiple empty values and reuse after archive. Repository hygiene and module press law also passed. [Hosted evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46247613752)
The first run found admission probing an index before the approved attempt built it. Activation verifies the physical index before serving, and later releases probe the duplicate write. [Initial failure](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46246941276)
TypeScript, ESLint, Prettier, the scope unit tests and APPLY-SPLIT digests passed. Removing the company column made the compiler test fail.
CI tier: pending full
Surface reader rung 69. Before the first tenant, run the actual preceding serving binary, answer a query on the predecessor, reproduce its existing customization bytes and verify named refusal of a release carrying the scoped key.
