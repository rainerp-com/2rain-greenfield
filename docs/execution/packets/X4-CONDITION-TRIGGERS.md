# X4-CONDITION-TRIGGERS — a workflow fires when a condition on a record turns true

Status: SKELETON (step 1, design note only; stop point). Tip: ef5a02b24 (note); this record follows. Base: origin/packet/X4-DATE-TRIGGERS a996fb1c3 (unmerged).
CI tier: pending quick
Evidence: none (docs only; no code, migration or test changed).
Adds (proposed, most general form): `docs/design-notes/X4-CONDITION-TRIGGERS.md` — member `{kind:'conditionOnRecord', triggerVersion:'v1', recordTypeId, condition (ValidationPredicate v6, own-row fields only), rearm: once | eachTimeTurnsTrue}`; evaluated by the scoped worker on the STORED committed row (every writer arms, F1); edge = not-true -> true; one state row per (company, workflow, record) with observed revision, truth and edge generation; exactly once per (record, generation) through 0070/0084's occurrence; firing definer locks state row then record and requires the evaluated revision (R4); per-row savepoints, class-22 only terminal (F2, R5); meter re-arm by a `nextServiceAt` field compare.
Stays narrow: own-row fields only (kernel stock balances, relation paths, aggregates, time operands are named gaps); the page is still a bounded per-poll anti-join scan of subscribed types (same owed item as X4-date).
Review focus (light Fable read: evaluation vs commit): §2 revision-equality as the firing re-check; §3 gap handling between observations (documented replay vs visible `gap.unobservable` only) against R1; attribution at the edge revision; self-cause as the only loop bound under eachTimeTurnsTrue.
Owed before first tenant: as X4-date (same-id two-company attribution, head-of-line retry, O2 change hint replacing the scan); next: Fable read, then a finish lane.
