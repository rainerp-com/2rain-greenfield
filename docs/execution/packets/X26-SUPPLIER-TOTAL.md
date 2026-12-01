# X26 Purchasing · supplier invoice total

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46600599403/attempts/2
PR: #173 https://github.com/rainerp-com/2rain-greenfield/pull/173

- Status — tested tip `5b892048fbf4a13c1002b477d6c748bf97f4d89e`, files and controls green. Fable reviewed this slice for the lane S queue PR. No migration. [Bill, invoice, valuation, browser and surface](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306571418), [release and workspace contracts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306575781), [five expected reds](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306579897), [schema regeneration](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46304198296).
- Block / rule 17 — a settlement family can require an external total to equal a computed amount and show the signed difference on its document. Rental, field-service and distribution bills can share the same Task, detail view and posting guard.
- Narrow — payables opts in at zero tolerance. A real price difference or a partial invoice cannot post until s2 adds line selection and variance handling.
- Review focus and X35 ruling — X35 (LEAD-P2) must carry this guard when it moves first-party invoices and bills onto the open-item core and deletes the settlement executor. Keep the operation, Task and posted-figure tests unchanged.
- Test it yourself — on a received purchase order, open Bill, enter a supplier total one cent above the computed total and submit. Read both figures in the refusal. Enter the exact total on a bill and inspect the posted figures and zero difference.
- Owed before first tenant — preceding-binary proof for operation reader 36 and the build-mode money and company-isolation hardening read.
- checklist: pass
- Company scope — a bill and its order must belong to the same company. A restricted actor gets byte-identical refusals for foreign and unknown bills.
- Declaration — payables declares the comparison. The release declaration selects its reader floor and receivables keeps its existing invoice post and Task.
- Absent operands — missing stated total refuses even when the computed total is zero. Missing cost or inaccessible inputs stay unstated on the bill.
- Writers — the Task saves the draft. Named posting checks its locked revision and frozen tax and charges before writing any line. Generic writes enforce Draft state for edits, including gateway calls from imports, workflows and AI.
- Evidence coverage — the payables suite checks `PAYABLES_SUPPLIER_TOTAL_MISSING` and `PAYABLES_SUPPLIER_TOTAL_MISMATCH` with both amounts on mismatch, and files-mode evidence runs the browser spec that submits the bill Task.
- SQL and time — the five mutations preserve all bound parameters. The change adds a declared amount field through materialization. It introduces no function replacement, dropped object or new SavedDateTime operand.
