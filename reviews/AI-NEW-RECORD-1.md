Verdict: ACCEPT
b76ae86602ff34eb110e30b5cd52669cc27151f2

By reading only; nothing was run. Read: the packet's own commits (4c7d37160, bee1797cf, 3d77267a9, b9dc0684e, b76ae8660), `git diff 59b663994..b76ae8660`, the code it calls, and every control that differs from the base.
Base: the branch is cut from OWNER-REPAIR-1, whose merge base with main is 817c849c7, NOT cacd284d7. OWNER-REPAIR-1 has its own review and is not judged again here.

## Blocking defects
None.

## What was checked
- Save without the person's preview: the answer is choices only (no patch, token or draft). The page drops the gateway's draft when `proposed` is set (surface-runtime.ts, `const draft`), and app-server.ts never passes a save or review token on that path. `previewAsk` beside any other control is refused (400) before a read.
- Unreadable links: offered links are the release's targets cut down to the form's own live-eligible list. The reader checks both links against that list again, and the ordinary preview checks them a third time in a new snapshot.
- A right or release that ends while the model answers: the second pass runs the entry again and recomputes the page's base, so it ends in 409. The model runs after `finishReads`; no database connection is held meanwhile.
- The drafter that saves: `withGuidedChoices` strips a planted list and the reader refuses without the internal context, so `linkedDocument` cannot reach the service's save path.
- Same bytes: the proposal holds choices only. What is signed and saved is rebuilt from the posted form, as for a typed one.
- No migration, grant, permission, new AI exception or dependency. No owner-reserved ruling (tax, variance role, currency) was taken.
- Off by default; the provider's error text is not shown.

## Controls
The count of changed controls comes from comparing with cacd284d7 (batch 251), which this branch does not contain. By entry name and content:
- against cacd284d7: 39 changed, 80 missing, 12 new. The missing ones are batch 251's; nothing was deleted here.
- against the real base 817c849c7: 1 changed, 0 missing, 12 new (9 from OWNER-REPAIR-1, 3 from this packet).
- against OWNER-REPAIR-1 (59b663994): 0 changed, 3 new. This packet re-points nothing.
- The 38 others that differ from cacd284d7 are byte-equal to 817c849c7.
- The one re-pointed control, BUILDER-DEMAND-ISSUE-1 `combined-plan-issue`, comes from OWNER-REPAIR-1. Same mutation (`costing: 'withCost'` put on the stock member of the combined plan), same test and same kills; only the text around it moved. Not weakened.
- The `original` of every control on a product file changed since 817c849c7 occurs exactly once on this tip.
- New `assistant-proposal-unreadable-link` and `assistant-proposal-saved-without-preview` remove the protection they name, and the named assertion is the first that can fail.
- New `assistant-proposal-bytes-differ` drops one ticked box instead of removing a guard. It is still genuine: it proves the token comparison sees a lost choice.
- No test was loosened. The parity rows went from gap, member or exception to measured; the gap count 16 to 4 is right (1 lines, 8 stock plans, invoice, slip limit, progress).

## Non-blocking notes
1. The page says the assistant "reads this text" but not that the text goes to an outside model provider. The operations guide says so; the person typing is not told.
2. The saved change is recorded as `visualBuilder`. The record states this, but afterwards nobody can tell which designs began with the assistant. Worth telling the owner.
3. staff-signin.md says the ERP refuses to start without a key when the setting is `on`. With `STAFF_ERP_DRAFTING=off` it starts and silently leaves the assistant out.
4. No abort signal reaches the model: a closed page keeps its calls running. The worst case is about 9 minutes (3 calls, 3 tries, 60 s each) in a queue shared by the whole process. Only the assistant waits, not the ERP.
5. A person who may read a record type but not its lines can get a "receive against lines" proposal that the preview then refuses (422). It is loud, but the model gets no chance to repair it.
6. The guidance does not say that the receive actions work only when the form was opened on a stock location. Elsewhere the model spends three calls and the person reads "did not find choices".
7. An "unsupported" answer hides the model's own reason (`missingCapability`), so the person cannot see which part did not fit.
8. No test covers staff-assistant.ts (the queue, the busy answer) or the setting in staff-main.ts.
9. The record's status line says "gates green in lane", while its Gates section lists the unit core and three PostgreSQL files as PENDING. Full CI must settle them.

## Join notes
- Text conflicts with BATCH-252 (331600a0f): ci.yml, component-registry.ts, surface-runtime.ts, package.json, reachability-producers.ts, ai-builder-parity.test.ts.
- In surface-runtime.ts keep BOTH sides: this packet's `!proposed` on `const draft`, and 252's `reads.preview?.design` in `const own`. Taking 252's `draft` line brings Save back on a proposal; `assistant-proposal-saved-without-preview` would catch it.
- In component-registry.ts keep `assistantForm +` after 252's longer chain of forms.
- ai-builder-parity: keep 252's `staff booking` row and drop its old comment about the counted gap. GAP_STAFF_DOCUMENT no longer exists; recount the gaps.
- Shard 179 also holds a file in 252; repack (this file is estimated at 150 s, OWNER-REPAIR-1's at 570 s on 180). CLASSIFIED (1503 here) must be regenerated.
- BATCH-251L also conflicts in run-matrix.sh and expected-red-live-target.test.ts.
- OWNER-REPAIR-1 has four later commits (to af1d70005) that are not in this branch; they merge without conflict. Its first review read 48aeaf807, so its later commits need their own round.

## Not verified
- Any test, control, type check or CI run; red and restored results are the lane's claim.
- What a real model answers; the deployed staff process with the setting on; the page's look.
