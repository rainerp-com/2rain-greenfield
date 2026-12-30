"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SMALL-GAPS-271, REPAIR S20: a saved view goes by the stage or a choice of
 * the record its rows link to. Customize, its form, the approval text, the
 * compiled release and the request the page sends; no database here
 * (`linked-views` reads the rows).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const list_declaration_js_1 = require("../../apps/web/src/list-declaration.js");
const calendar_js_1 = require("../../apps/web/src/calendar.js");
const withheld_names_js_1 = require("../../apps/web/src/withheld-names.js");
const linked_view_filter_js_1 = require("../../packages/canonical-model/src/linked-view-filter.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const index_js_2 = require("../../packages/runtime/src/list-behavior/index.js");
const index_js_3 = require("../../packages/canonical-model/src/index.js");
const linked_view_fixture_js_1 = require("../helpers/linked-view-fixture.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const at = (local) => `northstar.app:${local}`;
const types = (0, linked_view_fixture_js_1.linkedAuthored)(false);
const draftJobs = {
    link: linked_view_fixture_js_1.TASK_JOB,
    field: (0, linked_view_fixture_js_1.stageOf)(linked_view_fixture_js_1.JOB),
    values: ['Draft'],
    except: true,
};
const apply = (filters, type = linked_view_fixture_js_1.TASK, label = 'Probe') => (0, index_js_1.applyCustomizationPatches)(types, [
    (0, line_host_fixture_js_1.patch)((0, linked_view_fixture_js_1.viewOf)(types, type, label, filters)),
]);
const refusal = (filters, type = linked_view_fixture_js_1.TASK) => {
    const result = apply(filters, type);
    strict_1.default.equal(result.status, 'refused', JSON.stringify(result).slice(0, 400));
    return result.status === 'refused' ? result.message : '';
};
const listIn = (authored, type) => authored.surfaces.find((s) => s.surfaceId === (0, linked_view_fixture_js_1.listOf)(type))
    .list;
(0, node_test_1.default)('Customize offers the stage and the choices of every record a link names', () => {
    const lists = (0, index_js_1.customizationTargets)(types).lists;
    const offered = (type) => lists
        .find(({ surfaceId }) => surfaceId === (0, linked_view_fixture_js_1.listOf)(type))
        .savedView.linked.map((c) => [c.linkLabel, c.label, c.options.length]);
    strict_1.default.deepEqual(offered(linked_view_fixture_js_1.TASK), [['Job', 'Status', 3]]);
    strict_1.default.deepEqual(offered(linked_view_fixture_js_1.DELIVERY), [
        ['Hire', 'Status', 2],
        ['Hire', 'Terms', 2],
    ]);
    // A type without a link has nothing of the kind.
    strict_1.default.equal(lists.find(({ surfaceId }) => surfaceId === (0, linked_view_fixture_js_1.listOf)(linked_view_fixture_js_1.JOB)).savedView.linked, undefined);
});
(0, node_test_1.default)('the form drafts it, and ticking nothing asks nothing', () => {
    const form = {
        kind: 'saveListView',
        surface: (0, linked_view_fixture_js_1.listOf)(linked_view_fixture_js_1.TASK),
        label: linked_view_fixture_js_1.OPEN_TASKS,
        [`view_linked:${linked_view_fixture_js_1.TASK_JOB}|${(0, linked_view_fixture_js_1.stageOf)(linked_view_fixture_js_1.JOB)}`]: 'except',
    };
    const filters = (more) => (0, customize_screen_js_1.patchFromForm)({ ...form, ...more })
        .filters;
    strict_1.default.deepEqual(filters({}), []);
    strict_1.default.deepEqual(filters({
        [`view_linked_value:${linked_view_fixture_js_1.TASK_JOB}|${(0, linked_view_fixture_js_1.stageOf)(linked_view_fixture_js_1.JOB)}|${at(`state.${linked_view_fixture_js_1.JOB}_draft`)}`]: 'on',
    }), [{ ...draftJobs, values: [at(`state.${linked_view_fixture_js_1.JOB}_draft`)] }]);
});
(0, node_test_1.default)('it is stored by ID, read in words by the approver, and lifts the reader', () => {
    const authored = (0, linked_view_fixture_js_1.linkedAuthored)(true);
    const view = (type, label) => listIn(authored, type).views.find((v) => v.viewId === (0, linked_view_fixture_js_1.viewId)(type, label));
    strict_1.default.deepEqual(view(linked_view_fixture_js_1.TASK, linked_view_fixture_js_1.OPEN_TASKS).linked, [
        {
            relation: linked_view_fixture_js_1.TASK_JOB,
            field: (0, linked_view_fixture_js_1.stageOf)(linked_view_fixture_js_1.JOB),
            values: [at(`state.${linked_view_fixture_js_1.JOB}_draft`)],
            except: true,
        },
    ]);
    strict_1.default.deepEqual(view(linked_view_fixture_js_1.DELIVERY, linked_view_fixture_js_1.MONTHLY).linked, [
        {
            relation: linked_view_fixture_js_1.DELIVERY_HIRE,
            field: linked_view_fixture_js_1.TERMS,
            values: [at('option.custom_hire_terms_monthly')],
        },
    ]);
    const definition = (release) => (0, index_js_3.normalizeApplicationPackage)(structuredClone(release));
    const { text } = (0, render_js_1.renderReleaseDiff)({
        diff: {
            changes: [linked_view_fixture_js_1.TASK, linked_view_fixture_js_1.DELIVERY].map((type) => ({
                constructKind: 'surfaceDefinition',
                changeKind: 'changed',
                subjectId: (0, linked_view_fixture_js_1.listOf)(type),
            })),
        },
        from: definition(types),
        to: definition(authored),
        storage: [],
    });
    strict_1.default.match(text, /Filter: Progress is To do\.\n {2}It leaves out records whose Job has Status Draft\. One without a Job stays\. Who may not see the Job records cannot open this view\./u);
    strict_1.default.match(text, /It keeps only records whose Hire has Terms Monthly\. One without a Hire is left out\./u);
    strict_1.default.ok(linked_view_filter_js_1.LINKED_VIEW_SURFACE_READER > 226);
});
(0, node_test_1.default)('each refusal is said in words', () => {
    strict_1.default.equal(refusal([{ ...draftJobs, values: ['Lost'] }]), "'Lost' is not a Status of Job. Choose from: Draft, Open, Closed.");
    strict_1.default.equal(refusal([{ ...draftJobs, values: ['Draft', 'Open', 'Closed'] }]), 'Every Status of Job is chosen, so nothing would be told apart. Leave one out.');
    strict_1.default.equal(refusal([{ ...draftJobs, field: at(`field.${linked_view_fixture_js_1.JOB}_name`) }]), 'Choose what the view goes by on Job: Status.');
    strict_1.default.match(refusal([{ ...draftJobs, link: linked_view_fixture_js_1.DELIVERY_HIRE }]), /^Task shows no such link/u);
    strict_1.default.match(refusal([draftJobs, draftJobs]), /each filter field once/u);
    // The link's column stays while a view goes by it.
    const kept = (0, index_js_1.applyCustomizationPatches)((0, linked_view_fixture_js_1.linkedAuthored)(true), [
        (0, line_host_fixture_js_1.patch)({
            kind: 'arrangeLayout',
            surface: (0, linked_view_fixture_js_1.listOf)(linked_view_fixture_js_1.TASK),
            hide: [linked_view_fixture_js_1.TASK_JOB],
        }),
    ]);
    strict_1.default.match(kept.status === 'refused' ? kept.message : 'not refused', /^Keep the (?:link column|columns) used by the "My open tasks" view\.$/u);
});
(0, node_test_1.default)('the page, the count and the CSV ask the same, and none asks it of somebody who may not see the linked records', () => {
    const authored = (0, linked_view_fixture_js_1.linkedAuthored)(true);
    const list = listIn(authored, linked_view_fixture_js_1.TASK);
    const queryId = at(`query.${linked_view_fixture_js_1.TASK}_list`);
    const state = (0, list_declaration_js_1.readDeclaredListState)(list, new URL(`http://x.test/?view=${(0, linked_view_fixture_js_1.viewId)(linked_view_fixture_js_1.TASK, linked_view_fixture_js_1.OPEN_TASKS)}`));
    const asked = (mode) => {
        const args = (0, list_declaration_js_1.declaredListArguments)(list, state, {
            mode,
            now: new Date(0),
            queryId,
            scopeArguments: {},
            exportMaximumResultCount: 1000,
        });
        return (0, index_js_2.parseSharedListArguments)(args, {
            declaredParameterIds: [],
            exportMaximumResultCount: 1000,
            maximumResultCount: 100,
            queryId,
        });
    };
    const condition = [
        {
            fieldId: (0, linked_view_fixture_js_1.stageOf)(linked_view_fixture_js_1.JOB),
            queryId: at(`query.${linked_view_fixture_js_1.JOB}_list`),
            relationId: linked_view_fixture_js_1.TASK_JOB,
            values: [at(`state.${linked_view_fixture_js_1.JOB}_draft`)],
            except: true,
        },
    ];
    for (const mode of ['page', 'count', 'export']) {
        strict_1.default.deepEqual(asked(mode).linkedFilters, condition, mode);
        strict_1.default.deepEqual(asked(mode).fieldFilters, [
            { fieldId: linked_view_fixture_js_1.PROGRESS, value: at('option.custom_task_progress_to_do') },
        ]);
    }
    // Without the right to the jobs: neither their names nor only their names.
    for (const withheld of [
        at(`query.${linked_view_fixture_js_1.JOB}_list`),
        (0, withheld_names_js_1.linkedRead)(at(`query.${linked_view_fixture_js_1.JOB}_list`)),
    ])
        strict_1.default.equal((0, list_declaration_js_1.needsWithheldName)(list, state, state.viewId, new Set([withheld]), false), true, 'a view told the stage of a job to somebody who may not see it');
    strict_1.default.equal((0, list_declaration_js_1.needsWithheldName)(list, state, null, new Set([(0, withheld_names_js_1.linkedRead)('x')]), false), false);
});
(0, node_test_1.default)('a Calendar offers no tab for such a view, for it could not open it', () => {
    const { views } = listIn((0, linked_view_fixture_js_1.linkedAuthored)(true), linked_view_fixture_js_1.TASK);
    strict_1.default.ok(views.some(({ linked }) => linked?.length));
    strict_1.default.deepEqual((0, calendar_js_1.calendarTabs)(views).filter(({ linked }) => linked?.length), [], 'the Calendar offers a tab that ends in an error');
    const plain = views.filter(({ linked, open }) => !linked?.length && !open);
    strict_1.default.equal((0, calendar_js_1.calendarTabs)(views).length, plain.length);
});
