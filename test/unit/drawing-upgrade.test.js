"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CODE-SCREEN-1: a drawing never stops an upgrade, a release or a page. A made-
 * up "Location" stands for a list of ours nobody arranged; the company draws
 * it, and then our next version changes it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const drawings_js_1 = require("../../apps/web/src/drawings.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const drawings_js_2 = require("../../packages/postgres-provider/src/drawings.js");
const logic_block_runtime_js_1 = require("../../packages/postgres-provider/src/logic-block-runtime.js");
const drawing_start_js_1 = require("../helpers/drawing-start.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const time_totals_fixture_js_1 = require("../helpers/time-totals-fixture.js");
const NS = 'northstar.app';
const LOCATION = 'custom_location';
const LIST = `${NS}:surface.${LOCATION}_list`;
const PLACE = `${NS}:field.${LOCATION}_place`;
const ours = (0, line_host_fixture_js_1.applied)((0, time_totals_fixture_js_1.readApp)(), [
    (0, line_host_fixture_js_1.patch)({
        kind: 'addRecordType',
        label: 'Location',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Place', type: 'text' },
        ],
    }),
    (0, line_host_fixture_js_1.patch)({
        kind: 'addRecordType',
        label: 'Tool',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    }),
]);
// As most of our own lists ship: without columns written down.
delete ours.surfaces.find((one) => one.surfaceId === LIST).list;
const remark = (0, line_host_fixture_js_1.patch)({
    kind: 'addField',
    entity: `${NS}:entity.custom_tool`,
    field: { label: 'Remark', type: 'text' },
});
let drawn;
let chain;
(0, node_test_1.before)(async () => {
    drawn = (await (0, drawing_start_js_1.startedDrawing)(ours, LIST, null));
    chain = [drawn, remark];
});
const listOf = (design) => design.surfaces.find((one) => one.surfaceId === LIST).list;
const changed = (change) => {
    const next = structuredClone(ours);
    change(next);
    return next;
};
const without = (design, fieldId) => {
    const query = design.queries.find((one) => one.queryId === `${NS}:query.${LOCATION}_list`);
    query.selections = query.selections.filter((one) => one.field.targetId !== fieldId);
};
/** The company's changes on our next version, as an upgrade applies them. */
const upgraded = (next) => {
    const result = (0, upgrade_replay_js_1.replayCustomizationPatches)(next, chain, chain.map((_, at) => ({
        parent: ours,
        differentBase: true,
        patchId: `change-${String(at)}`,
    })));
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
    return result.authored;
};
const idleOf = (design) => (0, index_js_2.customizationTargets)(design).drawings.map(({ idle }) => idle);
(0, node_test_1.default)('the columns of a list nobody arranged stand in the change, and applying it only copies them', () => {
    strict_1.default.equal(listOf(ours), undefined);
    const design = (0, line_host_fixture_js_1.applied)(ours, chain);
    strict_1.default.deepEqual(listOf(design).columns, drawn.arranged.columns);
    strict_1.default.equal((0, drawings_js_2.drawingsOf)(design).size, 1);
    strict_1.default.deepEqual(idleOf(design), [undefined]);
    // Our next version calls the field something else: the company's list keeps
    // what was approved, and the same chain gives the same bytes.
    const renamed = changed((next) => {
        for (const field of next.fields)
            if (field.fieldId === PLACE)
                field.label = 'Whereabouts';
    });
    const once = upgraded(renamed);
    strict_1.default.deepEqual(listOf(once).columns, drawn.arranged.columns);
    strict_1.default.equal((0, index_js_1.canonicalize)(once), (0, index_js_1.canonicalize)(upgraded(renamed)));
    strict_1.default.equal((0, drawings_js_2.drawingsOf)(once).size, 1);
});
(0, node_test_1.default)('an upgrade that adds a first view, or takes a drawn column off, goes through; the drawing is idle and says why', () => {
    const viewed = (0, line_host_fixture_js_1.applied)(ours, [
        (0, line_host_fixture_js_1.patch)({
            kind: 'saveListView',
            surface: LIST,
            label: 'In use',
            columns: drawn.arranged.columns.map(({ columnId }) => columnId),
            sort: [],
            filters: [],
        }),
    ]);
    for (const [next, why] of [
        [viewed, /^Choose one of the views of “Location”: .*“In use”/u],
        [changed((one) => without(one, PLACE)), /^“Location” has no column /u],
        [
            changed((one) => {
                for (const surface of one.surfaces)
                    if (surface.surfaceId === LIST)
                        surface.surfaceRole = 'record';
            }),
            /^Choose a list to draw\.$/u,
        ],
    ]) {
        const design = upgraded(next);
        strict_1.default.equal((0, index_js_1.canonicalize)(design), (0, index_js_1.canonicalize)(upgraded(next)));
        // The other change of the company is there; the table is what is offered.
        strict_1.default.ok(design.fields.some((one) => one.fieldId === `${NS}:field.custom_tool_remark`));
        strict_1.default.equal((0, drawings_js_2.drawingsOf)(design).size, 0);
        strict_1.default.match(idleOf(design)[0], why);
    }
});
(0, node_test_1.default)('a column written as a day whose field holds none any more is left out, and the upgrade goes on', () => {
    const dated = {
        ...drawn,
        arranged: {
            ...drawn.arranged,
            columns: drawn.arranged.columns.map((column) => column.field === PLACE ? { ...column, format: 'date' } : column),
        },
    };
    const result = (0, index_js_2.applyCustomizationPatches)(ours, [dated]);
    strict_1.default.ok(result.status === 'applied');
    strict_1.default.deepEqual(listOf(result.authored).columns.map(({ label }) => label), ['Name']);
    strict_1.default.match(idleOf(result.authored)[0], /has no column/u);
});
(0, node_test_1.default)('a drawing that does not go with its list, or a second one of a view, is refused while it is drafted', () => {
    const said = (design, change) => {
        const result = (0, index_js_2.draftedDrawing)(design, change);
        return 'message' in result ? result.message : result.status;
    };
    const viewed = (0, line_host_fixture_js_1.applied)(ours, chain);
    strict_1.default.equal(said(viewed, drawn), 'drafted');
    strict_1.default.match(said(viewed, {
        ...drawn,
        block: { ...drawn.block, logicBlockId: 'another-one' },
    }), /is drawn by “[^”]+” already/u);
    const { draws } = drawn.block;
    strict_1.default.match(said(viewed, {
        ...drawn,
        block: {
            ...drawn.block,
            draws: { ...draws, viewId: `${NS}:list_view.gone` },
        },
    }), /Choose one of the views/u);
    // Columns that an author sent along are never the ones that are kept.
    const forged = (0, index_js_2.draftedDrawing)(ours, {
        ...drawn,
        arranged: { columns: [], pageSize: 1 },
    });
    strict_1.default.deepEqual(forged, { status: 'drafted', change: drawn });
    strict_1.default.equal((0, index_js_2.applyCustomizationPatches)(ours, chain).status, 'applied');
});
(0, node_test_1.default)('a style that is no longer in the list stops the drawing alone, never a release', async () => {
    const { block } = drawn;
    const old = {
        ...block,
        compiled: {
            executable: block.compiled.executable.replace("gap: '4px'", "'gone-style': '4px'"),
        },
    };
    strict_1.default.notEqual(old.compiled.executable, block.compiled.executable);
    const run = await (0, logic_block_runtime_js_1.evaluateApprovedLogicBlock)(old, block.examples[0].input);
    strict_1.default.equal(run.status, 'refused', JSON.stringify(run).slice(0, 400));
    strict_1.default.match(JSON.stringify(run), /gone-style/u);
    strict_1.default.deepEqual(await (0, logic_block_runtime_js_1.releaseLogicBlockIssues)({ logicBlocks: [old] }), []);
});
(0, node_test_1.default)('a look for a drawing that fails is no drawing, and one text leaves out a day alone', async (t) => {
    const days = (0, drawings_js_2.changeDays)([
        {
            block: {
                logicBlockId: 'one',
                examples: [{ input: { text: 'A\u0000B' } }],
            },
        },
        {},
        { block: { logicBlockId: 'two' } },
    ].map((payload, at) => ({
        payload: Buffer.from(JSON.stringify(payload)),
        day: `2027-03-0${String(at + 1)}`,
    })));
    strict_1.default.deepEqual([...days], [
        ['one', '2027-03-01'],
        ['two', '2027-03-03'],
    ]);
    const log = t.mock.method(console, 'error', () => undefined);
    const failing = {
        of: () => Promise.reject(new Error('731.25 is what Loader 1 cost')),
    };
    strict_1.default.equal(await (0, drawings_js_1.drawingOfView)(failing, {}, LIST, null), null);
    strict_1.default.equal(await (0, drawings_js_1.drawingOfView)(undefined, {}, LIST, null), null);
    strict_1.default.equal(log.mock.callCount(), 1);
    strict_1.default.doesNotMatch(JSON.stringify(log.mock.calls[0].arguments), /731/u);
});
