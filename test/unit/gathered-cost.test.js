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
 * MADE-COST-1: "What goes into the cost" in Customize. The change names the
 * lines on the finish that is there, writes two operations under rights that
 * exist, and brings the three buttons; the compiler refuses a line that is none.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const gathered_cost_js_1 = require("../../packages/canonical-model/src/gathered-cost.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const stock_finish_js_1 = require("../../packages/canonical-model/src/stock-finish.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const declare_cost_lines_js_1 = require("../../packages/customization/src/change-kinds/declare-cost-lines.js");
const stock_setup_review_js_1 = require("../../packages/postgres-provider/src/stock-setup-review.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const finish_designs_js_1 = require("../helpers/finish-designs.js");
const made_cost_designs_js_1 = require("../helpers/made-cost-designs.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const before = (0, made_cost_designs_js_1.clockedJobs)();
const after = (0, made_cost_designs_js_1.madeCostDesign)();
const rows = (design, key) => design[key];
const applied = (design, patch) => customization.applyCustomizationPatches(design, [patch]);
(0, node_test_1.default)('it names the lines on the finish and writes two operations under rights that exist', () => {
    strict_1.default.deepEqual((0, gathered_cost_js_1.gatheredLinesOf)(after, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB)).map(({ line, label, kind }) => [
        line,
        label,
        kind,
    ]), [
        [made_cost_designs_js_1.LINES.hours, 'Hours', 'hours'],
        [made_cost_designs_js_1.LINES.overhead, 'Overhead', 'perHour'],
        [made_cost_designs_js_1.LINES.setup, 'Setup cost', 'field'],
        [made_cost_designs_js_1.LINES.percent, 'Small material', 'percent'],
    ]);
    strict_1.default.deepEqual(rows(after, 'permissions').map((p) => p.permissionId), rows(before, 'permissions').map((p) => p.permissionId), 'a permission is new');
    const finish = rows(after, 'operations').find((o) => o.operationId === finish_designs_js_1.IDS.finish);
    const wait = rows(after, 'operations').find((o) => o.gatheredCost?.act === 'wait');
    strict_1.default.deepEqual(wait.permission, finish.permission);
    const model = (0, index_js_1.normalizeApplicationPackage)(after);
    strict_1.default.equal((0, gathered_cost_js_1.gatheredCostDeclarationProblem)(model), null);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(model).includes(gathered_cost_js_1.GATHERED_COST_OPERATION_READER));
    const old = (0, index_js_1.normalizeApplicationPackage)(before);
    strict_1.default.ok(!(0, document_posting_engines_js_1.postingOperationReaderFloors)(old).includes(gathered_cost_js_1.GATHERED_COST_OPERATION_READER));
});
(0, node_test_1.default)('it brings its three buttons once, and a second choice keeps them', () => {
    const wanted = ['chooseCosts', 'costsWait', 'costsBack'].map((action) => (0, engine_press_js_1.placedButton)(action, part_for_record_designs_js_1.JOB, 'detail'));
    const buttons = (design) => rows(design, 'surfaces')
        .flatMap((surface) => (surface.popupActions ?? []))
        .map((one) => String(one.actionId))
        .filter((id) => wanted.includes(id));
    strict_1.default.deepEqual(buttons(before), []);
    strict_1.default.deepEqual(buttons(after), wanted);
    const less = applied(after, {
        kind: 'declareCostLines',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        hours: 'yes',
    });
    strict_1.default.equal(less.status, 'applied', JSON.stringify(less).slice(0, 300));
    strict_1.default.equal((0, gathered_cost_js_1.gatheredLinesOf)(less.authored, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB)).length, 1);
    strict_1.default.deepEqual(buttons(less.authored), buttons(after));
});
(0, node_test_1.default)('hours only at a rate of work, no percentage of itself, and nothing for a type that makes nothing', () => {
    const [offer] = (0, declare_cost_lines_js_1.costLinesOffers)((0, finish_designs_js_1.finishDesign)());
    strict_1.default.equal(offer.hours, false, 'no clock, so no hours');
    strict_1.default.equal((0, declare_cost_lines_js_1.costLinesOffers)(before)[0].hours, true);
    for (const [design, patch, said] of [
        [
            (0, finish_designs_js_1.finishDesign)(),
            { kind: 'declareCostLines', entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), hours: 'yes' },
            /cost rate may be for work/u,
        ],
        [
            before,
            { kind: 'declareCostLines', entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB) },
            /at least one/u,
        ],
        [
            before,
            { kind: 'declareCostLines', entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), percent: 'Extra' },
            /Say both/u,
        ],
        [
            before,
            {
                kind: 'declareCostLines',
                entity: (0, part_for_record_designs_js_1.entity)('location'),
                fields: [made_cost_designs_js_1.SETUP],
            },
            /goods go into stock/u,
        ],
        [after, made_cost_designs_js_1.COST_LINES, /exactly these costs already/u],
    ]) {
        const refused = applied(design, patch);
        strict_1.default.equal(refused.status, 'refused', JSON.stringify(patch));
        strict_1.default.match(String(refused.message), said);
    }
});
(0, node_test_1.default)('every refusal of the ledger has its words, and what is left out is named', () => {
    for (const [code, said] of [
        ['waitsMore: 4000 CAD 2', /CAD 40\.00 more waits here/u],
        ['onlyWaits: 9600 CAD 2', /Only CAD 96\.00 waits/u],
        ['hoursWithoutRate: 7200', /^2\.00 hours have no cost rate of work/u],
        ['noAccount: Overhead', /No account is named for “Overhead”/u],
        [
            'beforePress: 2026-06-02',
            /on 2026-06-02\. Name that day or a later one/u,
        ],
        ['nothingNew', /nothing new/u],
        ['nothingWaits', /Nothing of this record waits/u],
    ])
        strict_1.default.match((0, stock_finish_js_1.stockFinishSentence)(`stockFinish.${code}`) ?? '', said, code);
    const said = (0, stock_finish_js_1.costTold)({
        lines: [
            {
                label: 'Hours',
                kind: 'hours',
                came: '24700',
                took: '0',
                waits: '0',
                over: '0',
            },
            {
                label: 'Setup',
                kind: 'field',
                came: '8000',
                took: '10000',
                waits: '0',
                over: '2000',
            },
        ],
        off: [{ label: 'Overhead', kind: 'perHour' }],
        hours: {
            seconds: 21600,
            missing: 0,
            otherCurrency: 5400,
            currencies: ['USD'],
            otherCompany: 10800,
            older: [
                {
                    label: 'Overhead',
                    day: '2026-06-10',
                    currency: 'USD',
                    seconds: 16200,
                },
                {
                    label: 'Overhead',
                    day: '2026-06-11',
                    currency: 'USD',
                    seconds: 3600,
                },
                {
                    label: 'Overhead',
                    day: '2026-06-12',
                    currency: 'EUR',
                    seconds: 5400,
                },
            ],
            running: 1,
        },
        later: [
            { day: '2026-06-02', currency: 'CAD', scale: 2, amount: '12000' },
            // Another currency has decimals of its own.
            { day: '2026-06-03', currency: 'JPY', scale: 0, amount: '5000' },
        ],
    }, { currency: 'CAD', scale: 2 });
    strict_1.default.deepEqual(said.slice(0, 1), [
        'Hours: CAD 247.00 for 6.00 hours in all.',
    ]);
    const all = said.join('\n');
    for (const one of [
        /carry CAD 20\.00 more of Setup/u,
        /No overhead is in this figure/u,
        /1\.50 hours have a cost rate in USD and are left out/u,
        /“Overhead” leaves out 4\.50 hours of 2026-06-10, 1\.00 hours of 2026-06-11: an older amount in USD counts for those days\./u,
        /“Overhead” leaves out 1\.50 hours of 2026-06-12: an older amount in EUR counts for that day\./u,
        /3\.00 hours belong to another company/u,
        /One clock still runs/u,
        /CAD 120\.00 of 2026-06-02 is not in this figure/u,
        /JPY 5000 of 2026-06-03 is not in this figure/u,
    ])
        strict_1.default.match(all, one);
});
(0, node_test_1.default)('who switches the finish on in the books is offered the hours and the overhead, and nobody else is told a thing', () => {
    const offered = (design, operationId) => (0, stock_setup_review_js_1.costsOffered)(rows(design, 'operations'), operationId);
    strict_1.default.match(offered(after, finish_designs_js_1.IDS.finish), /Recommended: also the hours .* none is chosen for you/u);
    strict_1.default.match(offered(before, finish_designs_js_1.IDS.finish), /turn on “What goes into the cost”/u);
    strict_1.default.equal(offered(after, finish_designs_js_1.IDS.undoFinish), null);
    strict_1.default.equal((0, stock_setup_review_js_1.costsOffered)(null, finish_designs_js_1.IDS.finish), null);
});
(0, node_test_1.default)('declareCostLines: the builder form and the AI drafter propose the same member', async () => {
    const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(before));
    const offers = customization.changeKindOffers(declare_cost_lines_js_1.costLinesKind, targets);
    const offer = offers.find((one) => one.entityId === (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB));
    strict_1.default.ok(offer, 'the builder offers Jobs');
    const input = customization.changeKindFormInput(declare_cost_lines_js_1.costLinesKind, offer, {
        hours: 'yes',
        perHour: 'Overhead',
        percent: 'Small material',
        'percentOf:parts': 'yes',
        [`fields:${made_cost_designs_js_1.SETUP}`]: 'yes',
    });
    strict_1.default.deepEqual(input, made_cost_designs_js_1.COST_LINES);
    const [built] = customization.changeKindMembers(declare_cost_lines_js_1.costLinesKind, input, targets);
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareCostLines'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    let asked = 0;
    const model = {
        modelId: 'declare-cost-lines',
        next() {
            const answer = answers[asked++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
            });
        },
    };
    const result = await customization.draftPatchFromRequest(model, 'Our own hours, overhead, small material and setup belong in what we make', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
(0, node_test_1.default)('the company gives its hours a name of its own, and changes it', () => {
    const lineOf = (design) => (0, gathered_cost_js_1.gatheredLinesOf)(design, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB)).find(({ kind }) => kind === 'hours');
    strict_1.default.equal(lineOf(after)?.label, 'Hours');
    const named = applied(after, { ...made_cost_designs_js_1.COST_LINES, hoursLabel: 'Shop time' });
    strict_1.default.equal(named.status, 'applied', named.message);
    strict_1.default.deepEqual(lineOf(named.authored), {
        ...lineOf(after),
        label: 'Shop time',
    });
    const alone = { ...made_cost_designs_js_1.COST_LINES, hoursLabel: 'Shop time' };
    delete alone.hours;
    const refused = applied(after, alone);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.match(refused.message, /goes with the hours/u);
});
