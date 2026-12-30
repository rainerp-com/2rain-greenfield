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
// postgres-suite: postgres-623 (estimate 100 s)
/**
 * RECORD-PARTS-1 on PostgreSQL: a part shows the rows of any engine's list that
 * are about ONE record, and the figures engines work out of it, with the rights,
 * the reader and the snapshot of the list itself. Engine: the stages that must
 * be done by a day. By hand, on 2026-12-10: a job promised for 2026-11-30 is 10
 * days late, one promised for 2026-12-09 is 1 day late, and neither page tells
 * of the other. Nothing here is written for that engine.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const page_part_answers_js_1 = require("../../apps/web/src/page-part-answers.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const engine_sources_js_1 = require("../../packages/canonical-model/src/engine-sources.js");
const step_deadline_source_js_1 = require("../../packages/canonical-model/src/step-deadline-source.js");
const engine_source_reads_js_1 = require("../../packages/postgres-provider/src/engine-source-reads.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const known_for_page_js_1 = require("../../packages/customization/src/known-for-page.js");
const fill_form_fixture_js_1 = require("../helpers/fill-form-fixture.js");
const first_page_fixture_js_1 = require("../helpers/first-page-fixture.js");
const first_page_world_js_1 = require("../helpers/first-page-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const figure = (local, which) => `northstar.steps:figure.${which}_${local}`;
/** The page of this type with the engine's rows and figures in one part. */
const placed = (local) => (authored) => {
    const page = (0, first_page_fixture_js_1.surface)(`${local}_detail`);
    const known = (0, known_for_page_js_1.knownForPages)(authored, (0, engine_sources_js_1.engineCatalogue)(authored))(authored.surfaces.find((one) => one.surfaceId === page));
    return (0, index_js_1.layoutCommand)({ ...(0, fill_form_fixture_js_1.layoutOf)(authored, page, 'detail'), known }, {
        action: 'addPart',
        part: {
            label: 'By when',
            entries: [
                {
                    source: step_deadline_source_js_1.STEP_DUE_SOURCE,
                    show: 'table',
                    columns: [step_deadline_source_js_1.STEP_DUE.stage, step_deadline_source_js_1.STEP_DUE.due, step_deadline_source_js_1.STEP_DUE.late].map((columnId) => ({ columnId })),
                },
                {
                    source: 'page:figures',
                    show: 'figures',
                    columns: ['due', 'late'].map((which) => ({
                        columnId: figure(local, which),
                    })),
                },
            ],
        },
    });
};
let w;
(0, node_test_1.before)(async () => {
    w = await (0, first_page_world_js_1.firstPageWorld)('record-parts-rows', (0, role_reads_fixture_js_1.roleReadsRelease)(...first_page_fixture_js_1.TRADES, first_page_fixture_js_1.officeRole, first_page_fixture_js_1.byPromise, first_page_fixture_js_1.roundsInTwo, placed(first_page_world_js_1.JOB), placed(first_page_world_js_1.ROUND), {
        kind: 'addRecordType',
        label: 'Quotes',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            {
                label: 'Sum',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Currency' },
            },
        ],
    }));
    await w.today('2026-12-10');
});
/** What a page hands in: these entries need its names and its way to write. */
const reads = (view) => (0, surface_runtime_js_1.pageReadsOf)(view, w.world.runtime, { entityId: (0, role_reads_fixture_js_1.entity)(first_page_world_js_1.JOB), recordId: 'any', values: {} }, first_page_world_js_1.COMPANY);
/** What the part says to this person of one record, by its columns. */
const told = (who, local, recordId) => w.run(who.actor, async (view) => {
    const { runtime } = w.world;
    const answers = await (0, page_part_answers_js_1.pagePartAnswers)({
        view,
        company: first_page_world_js_1.COMPANY,
        children: [],
        page: reads(view),
        record: {
            entityId: (0, role_reads_fixture_js_1.entity)(local),
            recordId,
            values: {},
        },
    }, runtime, [
        {
            entries: [
                { source: step_deadline_source_js_1.STEP_DUE_SOURCE, show: 'table', columns: [] },
                {
                    source: 'page:figures',
                    show: 'figures',
                    columns: ['due', 'late'].map((which) => ({
                        columnId: figure(local, which),
                    })),
                },
            ],
        },
    ]);
    const of = (source, columns) => {
        const answer = answers.find((one) => one.source === source);
        return (answer?.state ??
            answer?.rows.map(({ cells }) => columns.map((id) => cells[id]?.text)) ??
            null);
    };
    return {
        says: answers.flatMap(({ say }) => say),
        rows: of(step_deadline_source_js_1.STEP_DUE_SOURCE, [step_deadline_source_js_1.STEP_DUE.stage, step_deadline_source_js_1.STEP_DUE.due, step_deadline_source_js_1.STEP_DUE.late]),
        figures: of('page:figures', [
            figure(local, 'due'),
            figure(local, 'late'),
        ]),
    };
});
(0, node_test_1.default)('two jobs: each page tells of its own day alone, as row and as figure', async () => {
    const job = (name, promised) => w.made(first_page_world_js_1.JOB, { name, value: '1', ...(promised && { promised }) }, { technician: w.ben.worker });
    const november = await job('November', '2026-11-30');
    const wednesday = await job('Wednesday', '2026-12-09');
    const never = await job('No date');
    strict_1.default.deepEqual(await told(w.ana, first_page_world_js_1.JOB, november), {
        says: [],
        rows: [['Open', '2026-11-30', '10 days']],
        figures: [['2026-11-30', '10 days']],
    });
    strict_1.default.deepEqual(await told(w.ana, first_page_world_js_1.JOB, wednesday), {
        says: [],
        rows: [['Open', '2026-12-09', '1 day']],
        figures: [['2026-12-09', '1 day']],
    });
    strict_1.default.deepEqual(await told(w.ana, first_page_world_js_1.JOB, never), {
        says: [],
        rows: [['Open', '—', '—']],
        figures: [['—', '—']],
    });
    // Its stage is over: no row, and nothing in the figures.
    await w.act(w.ana, first_page_world_js_1.JOB, 'action_finish', november);
    strict_1.default.deepEqual(await told(w.ana, first_page_world_js_1.JOB, november), {
        says: [],
        rows: null,
        figures: [['—', '—']],
    });
});
(0, node_test_1.default)('a part the engine itself could not tell is said as well', async () => {
    const job = await w.made(first_page_world_js_1.JOB, { name: 'Partly', value: '1', promised: '2026-11-30' }, { technician: w.ben.worker });
    const reader = (0, engine_source_reads_js_1.engineSourceReader)('northstar.steps');
    const { source } = reader;
    const rows = [
        {
            rowId: 'one',
            values: {
                [step_deadline_source_js_1.STEP_DUE.record]: `${(0, role_reads_fixture_js_1.entity)(first_page_world_js_1.JOB)} ${job}`,
                [step_deadline_source_js_1.STEP_DUE.due]: '2026-11-30',
            },
        },
    ];
    const says = async (more) => {
        reader.source = () => Promise.resolve({ kind: 'rows', rows, ...more });
        try {
            return (await told(w.ana, first_page_world_js_1.JOB, job)).says;
        }
        finally {
            reader.source = source;
        }
    };
    strict_1.default.deepEqual(await says({}), []);
    for (const more of [{ partly: true }, { unread: ['any'] }])
        strict_1.default.deepEqual(await says(more), ['Not everything is shown to you.']);
});
(0, node_test_1.default)('who may not open the closed days is told that, whether there is a day or not', async () => {
    const late = await w.round('Late round', '2026-12-01');
    const fresh = await w.round('Fresh round', '2026-12-10');
    strict_1.default.deepEqual((await told(w.ana, first_page_world_js_1.ROUND, late)).figures, [
        ['2026-12-03', '7 days'],
    ]);
    await w.holdsOnly(w.ben, {
        key: 'no-closed-days',
        may: (id) => !id.includes(first_page_fixture_js_1.CLOSED),
    });
    for (const id of [late, fresh])
        strict_1.default.deepEqual(await told(w.ben, first_page_world_js_1.ROUND, id), {
            says: ['Not everything is shown to you.'],
            rows: [],
            figures: [['Not shown to you', 'Not shown to you']],
        });
});
(0, node_test_1.default)('a condition by the company’s own day decides which record has the part', async () => {
    const part = {
        id: 'part/7f2ba6a0-3f1e-4d0f-9a3a-0a1b2c3d4e5f',
        label: { schemaVersion: 'v6', text: 'Late' },
        entries: [],
        when: {
            where: {
                kind: 'comparison',
                schemaVersion: 'v6',
                operator: 'lessThan',
                left: {
                    kind: 'field',
                    schemaVersion: 'v6',
                    fieldId: first_page_fixture_js_1.PROMISED,
                    select: 'value',
                },
                right: { kind: 'today', schemaVersion: 'v6', of: 'day', add: 0 },
            },
        },
    };
    const shows = (promised, withheldFieldIds = []) => w.run(w.ana.actor, async (view) => (await (0, page_part_answers_js_1.shownParts)({
        view,
        company: first_page_world_js_1.COMPANY,
        children: [],
        page: reads(view),
        record: {
            entityId: (0, role_reads_fixture_js_1.entity)(first_page_world_js_1.JOB),
            recordId: 'any',
            values: { [first_page_fixture_js_1.PROMISED]: promised },
            withheldFieldIds,
        },
    }, {
        ...w.world.runtime,
        // The day of the calendar of this test, not of the clock.
        companyCivilDays: () => Promise.resolve(new Map([[0, { day: '2026-12-10' }]])),
    }, [part])).get(part.id));
    strict_1.default.equal(await shows('2026-12-09'), 'yes');
    strict_1.default.equal(await shows('2026-12-10'), 'no');
    strict_1.default.equal(await shows('2026-12-09', [first_page_fixture_js_1.PROMISED]), 'withheld');
});
(0, node_test_1.default)('an amount goes with its currency: whoever may not see the one is told so of both', async () => {
    const QUOTE = 'custom_quotes';
    const [sum, currency] = ['sum', 'currency'].map((one) => (0, role_reads_fixture_js_1.field)(`${QUOTE}_${one}`));
    const facts = (withheldFieldIds) => w.run(w.ana.actor, async (view) => {
        const [answer] = await (0, page_part_answers_js_1.pagePartAnswers)({
            view,
            company: first_page_world_js_1.COMPANY,
            children: [],
            page: reads(view),
            record: {
                entityId: (0, role_reads_fixture_js_1.entity)(QUOTE),
                recordId: 'any',
                values: {
                    [sum]: '80.00',
                    ...(withheldFieldIds.length ? {} : { [currency]: 'CAD' }),
                },
                withheldFieldIds,
            },
        }, w.world.runtime, [
            {
                entries: [
                    {
                        source: 'page:facts',
                        show: 'figures',
                        columns: [{ columnId: sum }],
                    },
                ],
            },
        ]);
        return answer.rows[0].cells[sum].text;
    });
    strict_1.default.match(await facts([]), /^(?:CAD 80\.00|80\.00 CAD)$/u);
    strict_1.default.equal(await facts([currency]), 'Not shown to you');
});
