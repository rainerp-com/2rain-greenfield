# G12 landing A · Frozen input-tax evidence

Critical packet on lane P, blocked at executable tip `149275018377e7d8536f736ea26a8240bd29dfa5`. Landing C needs this evidence before it can post a payable.
Rule 17. Supplier bills, expense claims and any other input-tax payable store the non-recoverable amount per line and component in distribution, rentals, fabrication, logistics and handyman businesses.
Scope covers tax preview, assessment and registration closure. Landing C reads the frozen amounts when posting payables.
Review the registration lock and fresh claim read, the code and registration lock scans, and the exact component sum with fractional remainders ordered by line UUID when tied.
Both architecture checks passed. The PostgreSQL test and snapshot generator stopped at the missing X1 ordinal 0084. [File run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46250347550) · [Snapshot run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46250336255)
Four new controls and four updated TAX-2 controls failed to establish a green reference suite. Rerun on a contiguous branch and commit the CI-generated snapshot changes. [Controls run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46250376781)
TypeScript, ESLint and Prettier passed. Migration renumbered 0085 -> 0084 on this branch (the loader refuses gaps); X1 also holds 0084, so the integrator renumbers whichever lands second.
Test it yourself on a contiguous migration stream with `node --import tsx --test test/postgres/document-tax-issue.test.ts`. Three 0.10 lines carry PST costs of 0.01, 0.01 and 0.00 in UUID order.
Before the first tenant, prove migration and rollback for pre-allocation assessments. Their allocation stays absent until a catch-up can establish the cost.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46259554787 (TRAIN-AL train full)
