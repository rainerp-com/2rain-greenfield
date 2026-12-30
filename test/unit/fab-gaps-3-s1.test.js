"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * FAB-GAPS-3-S1 (docs/design-notes/FAB-GAPS-3.md §2-§4, design read
 * amendments 1-7): F1 the capability insert table, F2 a total over only the
 * records in given stages, F3 the drafter steers nested lines to a record.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const filtered_aggregates_js_1 = require("../../packages/canonical-model/src/filtered-aggregates.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const time_clock_js_1 = require("../../packages/customization/src/time-clock.js");
const filtered_aggregates_fixture_js_1 = require("../helpers/filtered-aggregates-fixture.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const rollups_nested_fixture_js_1 = require("../helpers/rollups-nested-fixture.js");
const TASK = `${filtered_aggregates_fixture_js_1.NS}:entity.custom_task`;
const TASK_VISIT = `${filtered_aggregates_fixture_js_1.NS}:relation.custom_task_visit`;
const VISIT_GET = `${filtered_aggregates_fixture_js_1.NS}:query.custom_visit_get`;
const DONE_HOURS = `${filtered_aggregates_fixture_js_1.NS}:field.custom_work_order_done_hours`;
const RAISE = 'Raise task';
const v6 = (authored) => (0, index_js_1.normalizeApplicationPackage)(authored);
const apply = (authored, patches) => {
    const result = (0, index_js_2.applyCustomizationPatches)(authored, patches.map((patch) => index_js_2.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
};
const total = (entity, value) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value,
});
const lifecycle = {
    kind: 'declareLifecycle',
    entity: filtered_aggregates_fixture_js_1.VISIT,
    initial: 'Planned',
    states: [{ label: 'Planned' }, { label: 'Done' }],
    transitions: [{ label: 'Finish', from: 'Planned', to: 'Done' }],
};
const doneHours = total(filtered_aggregates_fixture_js_1.ORDER, {
    kind: 'total',
    label: 'Done hours',
    relationId: filtered_aggregates_fixture_js_1.LINK,
    operator: 'sum',
    aggregandFieldId: (0, filtered_aggregates_fixture_js_1.v)('hours'),
    stages: ['Done'],
});
/** Work order <- Visit (clock-in, Raise task) <- Task. */
function shop() {
    const authored = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)({
        aggregates: false,
        patches: [
            {
                kind: 'addRecordType',
                label: 'Task',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            { kind: 'addLink', entity: TASK, label: 'Visit', target: filtered_aggregates_fixture_js_1.VISIT },
            {
                kind: 'declareDocumentGeneration',
                schemaVersion: 'v6',
                label: RAISE,
                source: filtered_aggregates_fixture_js_1.VISIT,
                target: {
                    kind: 'create',
                    entity: TASK,
                    backLink: TASK_VISIT,
                    header: [{ from: (0, filtered_aggregates_fixture_js_1.v)('status'), to: `${filtered_aggregates_fixture_js_1.NS}:field.custom_task_name` }],
                },
            },
            ...rollups_nested_fixture_js_1.materialsPatches.slice(0, 1),
            lifecycle,
        ],
    });
    return apply(authored, [
        {
            kind: 'changeSet',
            patches: [
                ...(0, time_clock_js_1.draftTimeEntries)(authored, { entityId: filtered_aggregates_fixture_js_1.VISIT }, []),
            ],
        },
    ]);
}
const refusalOf = (authored) => {
    const result = (0, line_totals_js_1.bindLineTotals)(v6(authored));
    return result.status === 'refused'
        ? result.message
        : 'bound';
};
const SERVER_WRITTEN = 'A total cannot count records the server writes itself (postings, receipts, settlements, open items): it could not hold their line maximum. “Raise task” makes Task itself. Total records that people add themselves, or take that action off first.';
// ---------------------------------------------------------------- F1 ----
function sources(dir, out = []) {
    for (const name of (0, node_fs_1.readdirSync)(dir)) {
        const path = (0, node_path_1.join)(dir, name);
        if (name === 'node_modules' || name === 'dist')
            continue;
        if ((0, node_fs_1.statSync)(path).isDirectory())
            sources(path, out);
        else if (/\.(ts|json)$/u.test(name) && !/\.test\.ts$/u.test(name))
            out.push(path);
    }
    return out;
}
(0, node_test_1.default)('FAB-GAPS-3-S1 F1: every capability the code base registers has a row (amendment 4)', () => {
    const found = new Set();
    const literal = /northstar\.[a-z_]+:capability\.[A-Za-z0-9_.-]+/gu;
    for (const pkg of (0, node_fs_1.readdirSync)('packages')) {
        const dir = (0, node_path_1.join)('packages', pkg, 'src');
        try {
            (0, node_fs_1.statSync)(dir);
        }
        catch {
            continue;
        }
        for (const file of sources(dir))
            for (const match of (0, node_fs_1.readFileSync)(file, 'utf8').matchAll(literal))
                found.add(match[0].replace(/[.]+$/u, ''));
    }
    for (const operation of JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')).operations)
        if (operation.effect.kind === 'registeredCapabilityEffect')
            found.add(operation.effect.capability.targetId);
    const missing = [...found].filter((id) => !Object.hasOwn(index_js_1.CAPABILITY_INSERTS, id));
    strict_1.default.deepEqual(missing, [], 'classify each capability in packages/canonical-model/src/capability-inserts.ts');
    strict_1.default.ok(found.size >= 40, `only ${String(found.size)} capabilities found`);
});
(0, node_test_1.default)('FAB-GAPS-3-S1 F1: a clock, a work log and a booking insert nothing; Raise inserts its record type; the default is module-wide', () => {
    const authored = shop();
    const revision = v6(authored);
    const ops = revision.operations.filter((op) => op.effect.kind === 'registeredCapabilityEffect');
    const byCapability = (id) => ops.filter((op) => op.effect.kind === 'registeredCapabilityEffect' &&
        op.effect.capability.targetId === id);
    const clock = byCapability('northstar.time:capability.entries');
    strict_1.default.ok(clock.length > 0, 'the clock declares no operation');
    for (const op of clock)
        strict_1.default.deepEqual((0, index_js_1.capabilityInserts)(op, revision), { kind: 'none' });
    const [raise] = byCapability('northstar.docgen:capability.generate');
    strict_1.default.ok(raise, 'Raise task declares no operation');
    // C-F1a: docgen create inserts the generated record type (and its lines).
    strict_1.default.deepEqual((0, index_js_1.capabilityInserts)(raise, revision), { kind: 'entities', ids: [TASK] }, 'Raise does not insert the record type it creates');
    // Amendment 2: by (capability, variant); an unlisted variant is unknown.
    const billVariant = {
        ...revision,
        documentGenerations: revision.documentGenerations.map((g) => ({
            ...g,
            target: { ...g.target, kind: 'forged' },
        })),
    };
    strict_1.default.deepEqual((0, index_js_1.capabilityInserts)(raise, billVariant), { kind: 'unknown' }, 'an unlisted docgen variant is not module-wide');
    // C-F1b: a line-stock draft inserts the slip it reads back and its lines.
    const draft = {
        ...raise,
        readBack: { ...raise.readBack, targetId: VISIT_GET },
        effect: {
            ...raise.effect,
            capability: {
                ...raise.effect.capability,
                targetId: line_stock_js_1.LINE_STOCK_DRAFT_CAPABILITY,
            },
        },
    };
    strict_1.default.deepEqual((0, index_js_1.capabilityInserts)(draft, revision), { kind: 'entities', ids: [filtered_aggregates_fixture_js_1.VISIT, rollups_nested_fixture_js_1.MATERIALS] }, 'a line-stock draft does not insert its slip and slip lines');
    // C-F1c: a capability without a row stays module-wide (fail closed).
    const posting = {
        ...draft,
        effect: {
            ...draft.effect,
            capability: {
                ...draft.effect.capability,
                targetId: 'northstar.purchasing:capability.receiving',
            },
        },
    };
    const withoutRow = { ...index_js_1.CAPABILITY_INSERTS };
    delete withoutRow['northstar.purchasing:capability.receiving'];
    strict_1.default.deepEqual((0, index_js_1.capabilityInserts)(posting, revision, withoutRow), { kind: 'unknown' }, 'a capability without a row is not module-wide');
    const written = (0, filtered_aggregates_js_1.directlyWrittenEntityIds)({
        ...revision,
        operations: [...revision.operations, posting],
    });
    // Its target's module (Visit) and every type relating into it stay written.
    for (const id of [filtered_aggregates_fixture_js_1.VISIT, rollups_nested_fixture_js_1.MATERIALS, TASK])
        strict_1.default.ok(written.has(id), `an unclassified writer narrowed ${id}`);
    // The real revision: Task is server-written, the rest of the module is not.
    const real = (0, filtered_aggregates_js_1.directlyWrittenEntityIds)(revision);
    strict_1.default.ok(real.has(TASK));
    for (const id of [filtered_aggregates_fixture_js_1.ORDER, filtered_aggregates_fixture_js_1.VISIT, rollups_nested_fixture_js_1.MATERIALS])
        strict_1.default.ok(!real.has(id), `${id} is marked server-written`);
});
(0, node_test_1.default)('FAB-GAPS-3-S1 F1: totals beside a clock compile; a total over raised records still refuses', () => {
    const authored = shop();
    strict_1.default.equal(refusalOf(apply(authored, [
        total(filtered_aggregates_fixture_js_1.ORDER, {
            kind: 'total',
            label: 'Visit hours',
            relationId: filtered_aggregates_fixture_js_1.LINK,
            operator: 'sum',
            aggregandFieldId: (0, filtered_aggregates_fixture_js_1.v)('hours'),
        }),
    ])), 'bound');
    strict_1.default.equal(refusalOf(apply(authored, [
        total(filtered_aggregates_fixture_js_1.VISIT, {
            kind: 'total',
            label: 'Tasks',
            relationId: TASK_VISIT,
            operator: 'count',
        }),
    ])), SERVER_WRITTEN, 'a total over records Raise inserts was admitted');
});
// ---------------------------------------------------------------- F2 ----
(0, node_test_1.default)('the stage total form uses the current link and actor, rejects stale stages and drafts only the selected records', async () => {
    const authored = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)({
        aggregates: false,
        patches: [lifecycle],
    });
    const offers = (0, index_js_2.customizationTargets)(authored);
    let current = offers;
    const actor = Object.freeze({ principalId: 'owner' });
    const drafts = [];
    const service = {
        targets: (who) => {
            strict_1.default.equal(who, actor);
            return Promise.resolve(current);
        },
        draft: (input, channel, signal, who) => {
            strict_1.default.equal(who, actor);
            strict_1.default.equal(channel, 'visualBuilder');
            strict_1.default.equal(signal, undefined);
            drafts.push(input);
            return Promise.resolve({
                status: 'drafted',
                patchId: 'p',
                renderedDiff: 'New total',
            });
        },
    };
    const url = '/?customize&stageTotal=' + encodeURIComponent(filtered_aggregates_fixture_js_1.LINK);
    const form = await (0, customize_screen_js_1.renderCustomizeScreen)(service, url, null, '', actor);
    strict_1.default.match(form.html, /Sum of Hours/u);
    strict_1.default.doesNotMatch(form.html, /Sum of Status/u);
    const submit = (values) => (0, customize_screen_js_1.renderCustomizeScreen)(service, url, {
        action: 'draft',
        kind: 'addStageTotal',
        relationId: filtered_aggregates_fixture_js_1.LINK,
        label: 'Done hours',
        measure: (0, filtered_aggregates_fixture_js_1.v)('hours'),
        ...values,
    }, '', actor);
    const selected = { 'stage:Done': 'on' };
    const invalid = [
        {},
        { 'stage:Done': 'off' },
        { ...selected, 'stage:Removed': 'on' },
        { ...selected, relationId: TASK_VISIT },
        { ...selected, measure: (0, filtered_aggregates_fixture_js_1.v)('status') },
        { ...selected, label: '  ' },
    ];
    for (const bad of invalid)
        strict_1.default.equal((await submit(bad)).statusCode, 409, JSON.stringify(bad));
    current = { ...offers, childLifecycles: [] };
    strict_1.default.equal((await submit(selected)).statusCode, 409);
    current = { ...offers, reports: [] };
    strict_1.default.equal((await submit(selected)).statusCode, 409);
    strict_1.default.equal(drafts.length, 0);
    current = offers;
    const result = await submit(selected);
    strict_1.default.match(result.html, /only in “Done”/u);
    await submit({
        ...selected,
        measure: 'count',
        label: 'Visits',
        'stage:Planned': 'on',
    });
    strict_1.default.deepEqual(drafts, [
        doneHours,
        total(filtered_aggregates_fixture_js_1.ORDER, {
            kind: 'total',
            label: 'Visits',
            relationId: filtered_aggregates_fixture_js_1.LINK,
            operator: 'count',
            stages: ['Done', 'Planned'],
        }),
    ]);
    strict_1.default.equal((0, line_totals_js_1.bindLineTotals)(v6(apply(authored, drafts))).status, 'bound');
});
(0, node_test_1.default)('FAB-GAPS-3-S1 F2: a stage total stores state IDs, binds, and its stage move takes the parent lock', () => {
    const authored = apply(shop(), [doneHours]);
    const rollup = authored.rollups.find((entry) => entry.fieldId === DONE_HOURS);
    const machine = authored.stateMachines.find((entry) => entry.entity.targetId === filtered_aggregates_fixture_js_1.VISIT);
    const done = machine.states.find((s) => s.label === 'Done');
    strict_1.default.deepEqual(rollup.filter.right.scalar, { kind: 'text', value: done.stateId }, 'the stage is not stored as its state ID');
    const bound = (0, line_totals_js_1.bindLineTotals)(v6(authored));
    strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound));
    const compiled = bound.binding.rollups
        .get(filtered_aggregates_fixture_js_1.ORDER)
        .find((entry) => entry.fieldId === DONE_HOURS);
    strict_1.default.deepEqual(Object.values(compiled.filter.fields), [{ kind: 'text' }]);
    // Amendment 5: the generic Finish of a Visit locks its Work order.
    strict_1.default.ok(bound.binding.transitionLocked
        .get(filtered_aggregates_fixture_js_1.VISIT)
        ?.some((entry) => entry.relationId === filtered_aggregates_fixture_js_1.LINK), 'a Visit transition does not lock its Work order');
    // The whole release compiles (its own permission bindings, no clock).
    const result = (0, filtered_aggregates_fixture_js_1.compileWorkOrders)((0, filtered_aggregates_fixture_js_1.workOrderAuthored)({ aggregates: false, patches: [lifecycle, doneHours] }));
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result).slice(0, 800));
});
(0, node_test_1.default)('FAB-GAPS-3-S1 F2: a stage moved outside the record’s own actions is refused, and a stage it no longer has (amendment 5, 6)', () => {
    const authored = apply(shop(), [doneHours]);
    const revision = v6(authored);
    const stage = (0, filtered_aggregates_js_1.aggregateStageField)(revision, filtered_aggregates_fixture_js_1.VISIT, 'Done hours');
    strict_1.default.ok(stage && !stage.movedBy);
    // A capability declaring a move of the Visit machine (X30 transitions).
    const machine = revision.stateMachines.find((m) => m.entity.targetId === filtered_aggregates_fixture_js_1.VISIT);
    const mover = revision.operations.find((op) => op.effect.kind === 'registeredCapabilityEffect');
    const moved = {
        ...revision,
        operations: [
            ...revision.operations,
            {
                ...mover,
                operationId: `${filtered_aggregates_fixture_js_1.NS}:operation.custom_visit_mover`,
                effect: {
                    ...mover.effect,
                    transitions: [
                        {
                            kind: 'transitionReference',
                            schemaVersion: 'v6',
                            targetId: machine.transitions[0].transitionId,
                        },
                    ],
                },
            },
        ],
    };
    const movedStage = (0, filtered_aggregates_js_1.aggregateStageField)(moved, filtered_aggregates_fixture_js_1.VISIT, 'Done hours');
    strict_1.default.equal(movedStage.movedBy, mover.effect.capability.targetId, 'a capability moving the stage was not named');
    const rollup = authored.rollups.find((entry) => entry.fieldId === DONE_HOURS);
    const fields = new Map(revision.fields
        .filter((f) => f.entity.targetId === filtered_aggregates_fixture_js_1.VISIT)
        .map((f) => [f.fieldId, f]));
    const refused = (0, filtered_aggregates_js_1.bindAggregateFilter)(rollup.filter, fields, new Set(), () => null, movedStage);
    strict_1.default.deepEqual(refused, {
        status: 'refused',
        message: `A total cannot count Visit by stage: the ${movedStage.movedBy.split(':capability.').pop().replaceAll('_', ' ')} action moves its stage outside its own actions.`,
    });
    // Amendment 6: a stage the type no longer has refuses, never counts zero.
    const gone = structuredClone(authored);
    const goneRollup = gone.rollups.find((entry) => entry.fieldId === DONE_HOURS);
    goneRollup.filter.right.scalar.value = `${filtered_aggregates_fixture_js_1.NS}:state.custom_visit_cancelled`;
    strict_1.default.equal(refusalOf(gone), '“Done hours” counts Visit in “custom_visit_cancelled”, a stage it no longer has. Remove it from the total first.', 'a stage the type no longer has was admitted');
});
(0, node_test_1.default)('FAB-GAPS-3-S1 F2: refusals in words, and the drafter is offered the stages', () => {
    const authored = shop();
    const refused = (0, index_js_2.applyCustomizationPatches)(authored, [
        index_js_2.CustomizationPatchSchema.parse(total(filtered_aggregates_fixture_js_1.ORDER, {
            ...doneHours.value,
            label: 'Closed hours',
            stages: ['Closed'],
        })),
    ]);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.equal(refused.message, 'Visit has no stage "Closed". Its stages are: Planned, Done.');
    const noStages = (0, index_js_2.applyCustomizationPatches)(authored, [
        index_js_2.CustomizationPatchSchema.parse(total(filtered_aggregates_fixture_js_1.VISIT, {
            kind: 'total',
            label: 'Done tasks',
            relationId: TASK_VISIT,
            operator: 'count',
            stages: ['Done'],
        })),
    ]);
    strict_1.default.equal(noStages.message, 'Task has no stages to count by.');
    const targets = (0, index_js_2.customizationTargets)(authored);
    strict_1.default.deepEqual(targets.childLifecycles?.find((offer) => offer.entityId === filtered_aggregates_fixture_js_1.VISIT), { entityId: filtered_aggregates_fixture_js_1.VISIT, label: 'Visit', stages: ['Planned', 'Done'] });
    strict_1.default.match((0, index_js_2.draftingSystemPrompt)(targets), /Stages a total may count by[^\n]*\n(?:[^\n]*\n)*- northstar\.app:entity\.custom_visit — Visit: Planned, Done/u);
});
// ---------------------------------------------------------------- F3 ----
(0, node_test_1.default)('FAB-GAPS-3-S1 F3: the drafter steers phases to a record linked to its parent', () => {
    strict_1.default.match(ai_draft_kinds_js_1.PHASE_AS_RECORD_GUIDANCE, /record type linked to its parent, never a line table/u);
    for (const kind of ['addLineTable', 'addRecordType'])
        strict_1.default.ok(ai_draft_kinds_js_1.DRAFTER_KINDS[kind].guidance.includes(ai_draft_kinds_js_1.PHASE_AS_RECORD_GUIDANCE), `${kind} does not steer to a record`);
    // The steered shape applies; the nested shape is refused at apply in words.
    const authored = apply(shop(), [
        {
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Phase',
                    companyOwnership: 'entityOwned',
                    fields: [{ label: 'Name', type: 'text', required: true }],
                },
                {
                    kind: 'addLink',
                    entity: `${filtered_aggregates_fixture_js_1.NS}:entity.custom_phase`,
                    label: 'Work order',
                    target: filtered_aggregates_fixture_js_1.ORDER,
                    required: true,
                },
                {
                    kind: 'addLineTable',
                    entity: `${filtered_aggregates_fixture_js_1.NS}:entity.custom_phase`,
                    label: 'Materials',
                    fields: [{ label: 'Part', type: 'text' }],
                },
            ],
        },
    ]);
    const nested = (0, index_js_2.applyCustomizationPatches)(authored, [
        index_js_2.CustomizationPatchSchema.parse({
            kind: 'addLineTable',
            entity: rollups_nested_fixture_js_1.MATERIALS,
            label: 'Parts',
            fields: [{ label: 'Part', type: 'text' }],
        }),
    ]);
    strict_1.default.equal(nested.message, 'A line table cannot have its own line table: make it a record type that links here, and add its lines there.');
});
// ------------------------------------------- review follow-ups (2026-12-11) ----
const CHANGE_ORDER = `${filtered_aggregates_fixture_js_1.NS}:entity.custom_change_order`;
const CHANGE_ORDER_LINK = `${filtered_aggregates_fixture_js_1.NS}:relation.custom_change_order_work_order`;
(0, node_test_1.default)('FAB-GAPS-3-S1 F1 (follow-up 2): a Project with a Bill button keeps its stage totals; Bill inserts its invoice and lines', () => {
    const b = docgen_fixture_js_1.DOCGEN_BILL;
    const recorded = (members, on) => {
        const outcome = (0, index_js_2.applyCustomizationPatches)(on, members.map((member) => (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(member))));
        strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
        return outcome.authored;
    };
    let authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    authored = recorded([
        {
            kind: 'changeSet',
            patches: [...(0, docgen_fixture_js_1.docgenBillTypes)().patches, ...(0, docgen_fixture_js_1.docgenBillPosting)()],
        },
    ], authored);
    authored = recorded([(0, docgen_fixture_js_1.billWorkOrder)()], authored);
    authored = recorded([
        {
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Change order',
                    companyOwnership: 'entityOwned',
                    fields: [
                        { label: 'Name', type: 'text', required: true },
                        {
                            label: 'Price change',
                            type: 'decimal',
                            scale: 2,
                            required: true,
                        },
                    ],
                },
                {
                    kind: 'addLink',
                    entity: CHANGE_ORDER,
                    label: 'Work order',
                    target: b.order,
                },
                {
                    kind: 'declareLifecycle',
                    entity: CHANGE_ORDER,
                    initial: 'Requested',
                    states: [
                        { label: 'Requested' },
                        { label: 'Approved' },
                        { label: 'Rejected' },
                    ],
                    transitions: [
                        { label: 'Approve', from: 'Requested', to: 'Approved' },
                        { label: 'Reject', from: 'Requested', to: 'Rejected' },
                    ],
                },
                total(b.order, {
                    kind: 'total',
                    label: 'Approved changes',
                    relationId: CHANGE_ORDER_LINK,
                    operator: 'sum',
                    aggregandFieldId: `${filtered_aggregates_fixture_js_1.NS}:field.custom_change_order_price_change`,
                    stages: ['Approved'],
                }),
            ],
        },
    ], authored);
    // Without the bill row the Work order module is server-written and the
    // Change order total refuses.
    strict_1.default.equal(refusalOf(authored), 'bound', 'a Bill button put the billed record’s stage totals under the server-written rule');
    const revision = v6(authored);
    const billOp = revision.operations.find((op) => op.operationId === b.operation);
    strict_1.default.ok(billOp, 'the Bill button declares no operation');
    strict_1.default.deepEqual((0, index_js_1.capabilityInserts)(billOp, revision), { kind: 'entities', ids: [b.invoice, b.invoiceLines] }, 'Bill does not insert exactly its invoice and the invoice lines');
    const written = (0, filtered_aggregates_js_1.directlyWrittenEntityIds)(revision);
    strict_1.default.ok(written.has(b.invoice) && written.has(b.invoiceLines));
});
(0, node_test_1.default)('FAB-GAPS-3-S1 F2 (follow-up 3): two stages and a condition store one all of the condition and any of the stages, and bind', () => {
    const billed = apply((0, filtered_aggregates_fixture_js_1.workOrderAuthored)({
        aggregates: false,
        patches: [
            {
                kind: 'declareLifecycle',
                entity: filtered_aggregates_fixture_js_1.VISIT,
                initial: 'Planned',
                states: [
                    { label: 'Planned' },
                    { label: 'Done' },
                    { label: 'Billed' },
                ],
                transitions: [
                    { label: 'Finish', from: 'Planned', to: 'Done' },
                    { label: 'Bill', from: 'Done', to: 'Billed' },
                ],
            },
        ],
    }), [
        total(filtered_aggregates_fixture_js_1.ORDER, {
            kind: 'total',
            label: 'Long finished hours',
            relationId: filtered_aggregates_fixture_js_1.LINK,
            operator: 'sum',
            aggregandFieldId: (0, filtered_aggregates_fixture_js_1.v)('hours'),
            where: [{ fieldId: (0, filtered_aggregates_fixture_js_1.v)('hours'), operator: 'greaterThan', value: '5' }],
            stages: ['Done', 'Billed'],
        }),
    ]);
    const field = `${filtered_aggregates_fixture_js_1.NS}:field.custom_work_order_long_finished_hours`;
    const rollup = billed.rollups.find((entry) => entry.fieldId === field);
    const machine = billed.stateMachines.find((entry) => entry.entity.targetId === filtered_aggregates_fixture_js_1.VISIT);
    const id = (label) => machine.states.find((s) => s.label === label).stateId;
    strict_1.default.equal(rollup.filter.kind, 'all', JSON.stringify(rollup.filter));
    const [condition, stages] = rollup.filter.terms;
    strict_1.default.equal(condition.kind, 'comparison');
    strict_1.default.equal(condition.left.fieldId, (0, filtered_aggregates_fixture_js_1.v)('hours'));
    strict_1.default.equal(stages.kind, 'any', 'two stages are not one any group');
    strict_1.default.deepEqual(stages.terms.map((term) => term.right.scalar.value), [id('Done'), id('Billed')]);
    const bound = (0, line_totals_js_1.bindLineTotals)(v6(billed));
    strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound));
    const compiled = (0, filtered_aggregates_fixture_js_1.compileWorkOrders)(billed);
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled).slice(0, 800));
});
(0, node_test_1.default)('FAB-GAPS-3-S1 F1 (follow-up 3): a row narrows only when it states its stage moves; a real line-stock draft inserts its slip and slip lines', () => {
    // The rule in capability-inserts.ts: every narrowed row states `moves`.
    for (const [id, row] of Object.entries(index_js_1.CAPABILITY_INSERTS))
        if (Object.values(row.variants).some((rule) => rule !== 'unknown'))
            strict_1.default.ok(row.moves, `${id} is narrowed without stating its moves`);
    const authored = shop();
    const revision = v6(authored);
    const clock = revision.operations.find((op) => op.effect.kind === 'registeredCapabilityEffect' &&
        op.effect.capability.targetId === 'northstar.time:capability.entries');
    const silent = {
        ...index_js_1.CAPABILITY_INSERTS,
        'northstar.time:capability.entries': {
            variants: { '*': 'none' },
            why: 'a row that does not state its moves',
        },
    };
    strict_1.default.deepEqual((0, index_js_1.capabilityInserts)(clock, revision, silent), { kind: 'unknown' }, 'a row that does not state its moves was narrowed');
    // A real release with "Lines take stock" (C-F1b on a real declareLineStock).
    const chained = (0, line_stock_fixture_js_1.applyChain)([(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)()]);
    strict_1.default.ok(chained.status === 'applied', JSON.stringify(chained));
    const stock = v6(chained.authored);
    const take = stock.operations.find((op) => op.operationId ===
        `${filtered_aggregates_fixture_js_1.NS}:operation.custom_repair_order_lines_stock_draft_take`);
    strict_1.default.ok(take, 'the line-stock draft declares no take operation');
    const slip = `${filtered_aggregates_fixture_js_1.NS}:entity.custom_repair_order_lines_stock_slip`;
    strict_1.default.deepEqual((0, index_js_1.capabilityInserts)(take, stock), { kind: 'entities', ids: [slip, `${slip}_lines`] }, 'a real line-stock draft does not insert its slip and slip lines');
    const written = (0, filtered_aggregates_js_1.directlyWrittenEntityIds)(stock);
    for (const id of [slip, `${slip}_lines`])
        strict_1.default.ok(written.has(id), `${id} is not server-written`);
    // Every stage it moves is declared, so a stage total over its slip names it.
    const stage = (0, filtered_aggregates_js_1.aggregateStageField)(stock, slip, 'Ready slips');
    strict_1.default.equal(stage?.movedBy, line_stock_js_1.LINE_STOCK_DRAFT_CAPABILITY);
});
