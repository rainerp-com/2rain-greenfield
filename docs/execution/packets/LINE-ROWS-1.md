# LINE-ROWS-1 · Line rows are records: links, date-times and lifecycles (GAP-DISCOVERY G3, G6, G7)

## Slice 1 · record
Status: built in build mode (rule 24), not Critical except for one piece (the line-transition guard, a generic runtime guard change: one silent-harm review after the build, orchestrator ruling 2026-11-28). Branch `packet/LINE-ROWS-1`, cut from `origin/main` 9a51406cd. No migration. Rungs, claimed in NUMBER-RESERVATIONS: surface 61 `LINE_RELATION_READER`, 62 `LINE_DATE_TIME_FIELD_READER`, 63 `LONG_LIFECYCLE_READER`; operation floor 12 `LINE_TRANSITION_OPERATION_READER`. Merge condition: the runtime claims surface 62 and operation 12, so this packet merges after the packets holding surface rungs 58-60 and operation floor 11 (or the integrator renumbers). Design read: Mythos, `LINE-ROWS-1-design-read.result.txt` (PROCEED WITH CHANGES; all seven applied).

**Claims.**
1. Crash fix: `declareLifecycle` on a line table no longer throws (GAP R3e); it was a typed refusal until claim 5 landed.
2. G3: `addLink` from a line table (in the change set that creates it) declares a reference relation of the line, a create-time picker `lineRelations` on the header's editor and a column of the header page's line table labelled through the target's List (shared-list `relationLabels`, under that List's policy and company scope). A required line link must be offered (validator). A later link stays refused (`links on a published record type`), so no published table gains a relation column. A saved line shows its link as text; the update contract carries no relations.
3. A company-owned line links only to records of its own company: the line inherits its header's ownership, and the link's foreign key carries `legal_entity_id` (compiler storage `sameEntity`). A tenant-shared line cannot link to a company-owned record (compile refusal). On a server, a North line naming South's asset is `MODULE_RELATION_VIOLATION` naming the link.
4. G7: `addDateTimeField` on a line table (with the table or later): the line's own company calendar zone; entered in the header editor as a civil time the server resolves (the editor now writes any declared date-time, header or line, as a civil entry rather than a UTC instant) and shown in the line table. A field added later to a line table joins the editor and the line table (any type).
5. G6: `declareLifecycle` on a line table: status column and one selected-row action per move on the header page's line table. Each line transition carries `parentStates` in the compiled operation catalog (every header state with an outgoing action); the provider reads the header FOR SHARE, requires it active and in one of them, and otherwise refuses `MODULE_OPERATION_PRECONDITION_REFUSED`. Line edits keep the header's editable-state guard. A header without a lifecycle keeps the old path.
6. Up to 12 states (owner ruling) and 24 actions; a progression takes up to 12 steps.
7. `extendLifecycle` grows a published lifecycle add-only: new states append (orderKey = highest + 10, read from the machine), new actions join existing or new states, the initial state, labels, ids and order of existing ones never change; progression steps and status roles follow. Refused, typed: an existing label (by slug), an id another construct holds (incl. header "Lines out" versus line "Out"), more than 12 states or 24 actions, no lifecycle; a second `declareLifecycle` stays `editing a declared lifecycle`. The release transition admits the widened state field (storage's additive enum rule). Upgrade replay admits the kind (UPGRADE_PATCH_KINDS + named case).
8. A state an older release does not declare reads "Unknown status", never the bare id.

**Rule 17.** (a) A line row is an ordinary record owned by its header: it links to any record, holds any field type including a date-time, and has its own lifecycle; any lifecycle grows add-only. (b) Unchanged users: rental lines (unit, start and end, out and back), field-service task lines (asset, scheduled start, done), receipt lines (lot), clinic visit lines (procedure), hotel stay lines (room, check-in), logistics shipment legs (vehicle, departure, delivered). (c) Narrower on purpose: links are create-only (assign-at-dispatch needs relations on update: named follow-up with G19); the line-move guard is the compiled default "header in a state with an action", not author-chosen; no link to a line row (G16); intervals on lines stay an ADR-0087 gap (amendment L1 admits the point field only).

**Rule 12.** The drafter's kind descriptions are generated from the schemas (`extendLifecycle` added; line guidance on addLink, addField, declareLifecycle, addDateTimeField). Fake-model tests: `customization-ai-draft.test.ts` (line link, line lifecycle, line date-time, extension). Eval cases F07 (extendLifecycle) and M12 (line date-time; removes the addDateTimeField exception).

**Controls** (`test/evidence/LINE-ROWS-1.expected-red.json`, PostgreSQL, CI only): `line-rows-link-company-fk` (the link's FK loses its company column: the North line links to South's asset) and `line-rows-closed-header-guard` (the guard admits any header state: a line moves under a closed job).

**Gates.** Unit: line-rows (13), customization, customization-upgrade, the three drafter suites, line-logical-field, date-time-field, workflow-triggers. Typecheck, prettier. Architecture and preflight before push. New PostgreSQL suite `test/postgres/line-rows.test.ts` in `postgres-composed` beside the composed application (every budgeted shard is within 40 s of 650 s), CI only; no packet-own full run (rule 24).

**Decisions (one line each).**
- Row-link labels reuse the shared-list relation label join (no gateway or interpreter read change); a viewer who may not read the target List gets the whole line table refused, as declared Lists do.
- The line-move guard rides the compiled operation catalog (`parentStates`) so old and new binaries cannot decide one release differently (design read Q4).
- First-party lines declare no state machine (checked on app.authored.json), so no existing move changes path.
- A line may still be removed from a draft while its header is editable, whatever the line's state (FORK 2: header guard only).
- The progression cap moved 8 -> 12 behind rung 63; statusRoles already allowed 12.
- ADR-0087 amendment L1 closes the line-table target gap for the point field (bridge into an accepted ADR, disclosed here).
- Rule 21(c): four FIRST-TENANT-OWED rows (rungs 61-63, operation floor 12, patch parser floor).

**Test it yourself (under ten minutes).** `node --import tsx --test test/unit/line-rows.test.ts`: a job's task lines link to an asset and an item, carry their own start time, go Booked -> Out -> Returned while the job is open, a 12-state lifecycle compiles and a 13th is refused, and "Soft down" is added to a published asset lifecycle. Then read `test/postgres/line-rows.test.ts` for the same on a server.

**Record claim** (base: main 9a51406cd).

```record-claim
RECORD_CLAIM_PLACEHOLDER
```
