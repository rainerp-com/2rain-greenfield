"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-628 (estimate 120 s)
/**
 * CODE-READ-1 on PostgreSQL: a person kept to their own records, a field that
 * only narrows, and a link whose other end is not theirs to see.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const company_query_fixture_js_1 = require("../helpers/company-query-fixture.js");
const company_query_world_js_1 = require("../helpers/company-query-world.js");
(0, node_test_1.default)('who is kept to their own records gets no answer worked out from a part, unless the design says so', async () => {
    const w = await (0, company_query_world_js_1.companyQueryWorld)('company-query-own', ...(0, company_query_fixture_js_1.QUERIES)(), { kind: 'saveLogicBlock', block: (0, company_query_fixture_js_1.ownWorth)() }, {
        kind: 'saveLogicBlock',
        block: { ...(0, company_query_fixture_js_1.coldKilns)(1), logicBlockId: 'one-kiln' },
    }, company_query_fixture_js_1.seesKeepers, company_query_fixture_js_1.ownSkiffs, company_query_fixture_js_1.hideAnswers);
    const skiff = async (name, keeper, cost) => {
        const id = await w.made(company_query_fixture_js_1.SKIFF, { name, worth: '100' }, { keeper });
        await w.made(company_query_fixture_js_1.REPAIR, { line_number: '1', what: 'Mast', cost }, { parent: id });
    };
    await skiff('Heron', w.ana.worker, '180');
    await skiff('Tern', w.ben.worker, '120');
    strict_1.default.deepEqual((0, company_query_world_js_1.rowsOf)(await w.ask(w.ana, 'dear-skiffs'), 'skiff', 'over').sort(), [
        ['Heron', '80'],
        ['Tern', '20'],
    ]);
    strict_1.default.deepEqual(await w.ask(w.ben, 'dear-skiffs'), company_query_world_js_1.NOT_SHOWN, 'an answer worked out from a part');
    const own = await w.ask(w.ben, 'my-dear-skiffs');
    strict_1.default.deepEqual((0, company_query_world_js_1.rowsOf)(own, 'skiff', 'over'), [['Tern', '20']]);
    strict_1.default.ok(own.outcome === 'done');
    strict_1.default.equal(own.about.onlyOwn, true);
    // The ordinary list over it says so too, beside its count and its sum.
    const listed = async (who) => {
        const worth = (0, index_js_1.companyQueryColumnId)('my-worth', 'worth');
        const { listCoverage } = await w.list(who, company_query_fixture_js_1.SKIFF, {
            source: (0, index_js_1.companyQuerySourceId)('my-worth'),
            pageSize: 25,
            totals: [worth],
        });
        const { totalCount, totals, workedOut } = listCoverage;
        return [
            totalCount,
            totals[0].sums[0].value,
            workedOut.by,
            workedOut.onlyOwn,
        ];
    };
    strict_1.default.deepEqual(await listed(w.ben), [1, '100', (0, company_query_fixture_js_1.ownWorth)().label, true]);
    strict_1.default.deepEqual(await listed(w.ana), [
        2,
        '200',
        (0, company_query_fixture_js_1.ownWorth)().label,
        undefined,
    ]);
    // A hidden field that only narrows a read is no column, and tells as much.
    strict_1.default.deepEqual(await w.ask(w.ben, 'cold-kilns').catch((error) => error.message), company_query_world_js_1.NOT_SHOWN, 'a hidden field told by what it narrows');
    // A link whose other end he may not read any more stops the same query: it
    // is never handed on as "nobody".
    await w.benInOneCompany();
    strict_1.default.deepEqual(await w.ask(w.ben, 'my-dear-skiffs'), company_query_world_js_1.NOT_SHOWN);
    const whole = await w.ask(w.ana, 'my-dear-skiffs');
    strict_1.default.ok(whole.outcome === 'done');
    strict_1.default.deepEqual([whole.rows.length, whole.about.onlyOwn], [2, false]);
    // A read that may hold one record, and two are there.
    for (const name of ['One', 'Two'])
        await w.made(company_query_fixture_js_1.KILN, { name, kind: (0, company_query_fixture_js_1.option)(`${company_query_fixture_js_1.KILN}_kind_gas`) });
    const many = await w.ask(w.ana, 'one-kiln');
    strict_1.default.ok(many.outcome === 'refused');
    strict_1.default.equal(many.reason, 'tooManyRows');
});
