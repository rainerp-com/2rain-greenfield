GO

GO with amendments, and only for the first two slices. Per-line raise (3a) does not build until amendments 1–6 are in the note; the built-in purchase order target (3b) builds after 7–9; the built-in sale order source (3c) is not ruled here. The decision is generic (one optional key and one module flag on the existing Raise member, no new screen) and it does not touch labour cost, so nothing overlaps TIME-COST-1.

Read by `git show` only; nothing was run. Not opened: the INV-VALUATION note, the SERVICE-DIST S13 section body (only its read), the interpreter's raised-create body, and the purchasing definition.

1. **The once-key has no store.** Migration 0060 is a `generated_source` column on PDF document versions, not a record of raises. Today "once" is only the executor's lookup of a live target through the back link. A link to a line type is refused (`apply/link.ts`), and 3b drops the back link, so I1 and decision 5's "Raised PO-000123" rest on nothing. Add one tenant-, environment- and company-scoped platform table (source record, source line or null, target type, target record) with a partial unique index, written in the create's transaction. That makes 3a Critical (`db/migrations/**`, RLS), which the record denies.
2. **Key by what was raised from what, not by the generation.** A key on the generation's operation ID doubles every record after retire-and-redeclare; today's back-link check survives that, and the base design ruled the same for Bill (door D1, control D16). The advisory lock stays per source record, not per line. Add two controls: retire, redeclare, press raises nothing; two concurrent presses raise one set.
3. **I2 has no mechanism.** The raised create makes one record per call, with one ID derived from the operation and idempotency key. The note must name the batch form: N creates in one transaction, one receipt, IDs from operation, key and line. Source lines are read on a separate connection before the lock, and a line edit does not move the header revision; re-read line revisions under the key, with a red for a line archived between preview and press.
4. **Stored shape is undefined.** `line.<field>` is not a canonical ID and the map parser is strict. Write the closed shape and say whether `lines` is allowed beside `perLine` (recommend refuse in 3a). Name the surface reader rung (Bill took 107), the replay fixture and the preview sentence.
5. **The cap is a dead end.** With all-or-nothing and "refuse above 25", a 26-line order can never be raised. Raise the first 25 un-raised lines in line order and say how many remain, or take a selection.
6. **I4 has no control.** Add "company taken from the request scope → red" for the per-line case and for the purchase order, plus a refusal when the person holds purchase order create only in another company.
7. **Permissions sentence is ambiguous.** Tenant targets today need only the minted grant, and control D3 pins that. Say whether the extra target-create check is built-in only or all targets, and that the executor checks it against current policy, not the apply-time copy. `purchase_order_line_create` is a separate operation; if it has its own grant (not verified), a raise with lines needs it too.
8. **Take decision 6 off 3a.** `capability-inserts.ts` is not on this branch, and MFG amendment 7 already gives the proof to the FAB F1 integration lane. Name that one owner. The proof must cover the raised header counted by a parent total through the back link, not only the lines. Only the `create` variant changes; `bill` stays.
9. **3b admission is thin.**
   - **Field list:** the binder's server-written list covers only calculated, total, state and number fields, not received or billed quantities, so a bare `generationTarget: true` cannot refuse them. The module must declare an allow-list of mappable header and line fields.
   - **Where the flag lives:** name the operation schema key, its rung, the `builder.ts` mount-chain edit and the first-party-names baseline. Add a red that a tenant patch cannot set it.
   - **Cost deadlock:** show that F03 fills the purchase order's required inputs without a cost field (not verified); otherwise 3b waits on the "who sees cost" ruling.
   - **Second writer:** BOM-PLANNING's BOM-7 also drafts purchase orders through `purchase_order_create`. Both must use this one admitted path and grant rule.
10. **3c needs its own read.** It is one line, and it depends on S8c/S8d sections that are not yet rewritten. Say whether `perLine` over built-in sale order lines is in or out, and make the SERVICE-DIST note point here instead of rewriting S13.
11. **Walk flips are overstated.** MFG-GAPS and the walk test are only on MFG-AUDIT-1, so no flip can be recorded on this branch. C03, C03b, F03 and C02 move from missing to JSON-only, not closed, until the Raise form and drafter ship; name that packet and put `perLine` in its form. Existing pins also move: the "record type you built" sentence and D13's "offer a first-party target" mutation.
12. **Assistant rule is missing.** State what the in-app assistant may do: propose the block for a person to approve, and raise drafts under an owner setting. Recommended preset: a person confirms a raise into a purchase order.
13. **Size and base.**
    - **3a:** as written (member, once-table, batch create, reclass proof) it is more than a day. With amendment 8 moved out it is about a day, on the Critical tier.
    - **3b:** about a day after amendments 7–9.
    - **3c:** not sized.
    - **Base:** the branch is stacked on X5-DOCGEN-2, which is reverted on TRAIN-3. Cut 3a from main after X5-DOCGEN-2 re-lands.

For the owner:
The idea is right and reusable: one button setting that makes a record per order line, and a switch that lets built-in purchase orders be raised, with no special manufacturing screen.
It is not ready to build as written: the "never raise twice" promise has nowhere to be stored yet, and an order with more than 25 lines could never be raised, so those get fixed in the note first.

## Orchestrator ruling (2026-12-11)
GO for slices 3a (per-line raise) and 3b (built-in purchase order target) only. One lane first folds amendments 1-9 into the note (where the never-raise-twice key is stored; orders above 25 lines), then builds 3a, then 3b on top. 3c (built-in sale order source) is not ruled and is not built.
