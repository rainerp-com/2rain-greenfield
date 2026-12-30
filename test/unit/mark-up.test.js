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
 * MARKUP-1: a price made of a cost on the line itself, by a percentage or the
 * owner's table, as Customize, the compiler and the exact arithmetic see it.
 * On PostgreSQL: test/postgres/mark-up.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const role_reads_js_1 = require("../../packages/canonical-model/src/role-reads.js");
const starting_value_schema_js_1 = require("../../packages/canonical-model/src/starting-value-schema.js");
const starting_value_js_1 = require("../../packages/canonical-model/src/starting-value.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const starting_value_offers_js_1 = require("../../packages/customization/src/starting-value-offers.js");
const mark_up_fixture_js_1 = require("../helpers/mark-up-fixture.js");
const index_js_3 = require("../../packages/canonical-model/src/index.js");
const index_js_4 = require("../../packages/compiler/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const logic_block_verification_js_1 = require("../../packages/postgres-provider/src/logic-block-verification.js");
const helpers_js_1 = require("../compiler/helpers.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const starting_values_fixture_js_1 = require("../helpers/starting-values-fixture.js");
const shipped = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const parse = (input) => {
    const parsed = customization.parseCustomizationPatch(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
};
const applied = (from, ...changes) => {
    const outcome = customization.applyCustomizationPatches(from, changes.map(parse));
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome));
    return outcome.authored;
};
const types = applied(shipped, ...mark_up_fixture_js_1.MARK_UP_TYPES.map((one) => one.draft()));
const base = applied(types, mark_up_fixture_js_1.MARK_UP_RULES[0].draft());
const refused = (...changes) => {
    const outcome = customization.applyCustomizationPatches(base, changes.map(parse));
    strict_1.default.equal(outcome.status, 'refused');
    return outcome.message;
};
const normal = (source) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(source));
const rung = (source) => Math.max(0, ...(0, document_posting_engines_js_1.postingOperationReaderFloors)(normal(source)));
const bound = (source) => {
    const outcome = (0, line_totals_js_1.bindLineTotals)(normal(source));
    strict_1.default.equal(outcome.status, 'bound', JSON.stringify(outcome));
    return (0, starting_value_schema_js_1.startingValues)(outcome.binding.resolved.get(`northstar.app:entity.${mark_up_fixture_js_1.COSTS}`));
};
const rule = (percent) => ({
    kind: 'start',
    fieldId: 'f',
    sourceFieldId: 's',
    percent,
    basisFieldId: 'b',
    referenceValueFieldId: 'k',
    names: { source: 'Cost' },
    decimal: { precision: 20, scale: 2 },
});
(0, node_test_1.default)('so many percent on top of a cost, or off it, rounded once to the cent', () => {
    strict_1.default.deepEqual((0, starting_value_js_1.startingValueOf)(rule('25'), { source: '120.00' }), {
        value: '150',
        basis: 'Cost 120.00 plus 25 %',
    });
    for (const [percent, cost, sells] of [
        ['30', '31.20', '40.56'],
        ['30', '22', '28.6'],
        ['20', '120', '144'],
        ['20', '135', '162'],
        ['12.5', '0.99', '1.11'],
        ['-10', '120', '108'],
        ['25', '0', '0'],
        ['25', '0.33', '0.41'],
    ])
        strict_1.default.equal((0, starting_value_js_1.startingValueOf)(rule(percent), { source: cost }).value, sells, `${cost} and ${percent} %`);
    strict_1.default.equal((0, starting_value_js_1.startingValueOf)(rule('-10'), { source: '120' }).basis, 'Cost 120.00 less 10 %');
    strict_1.default.deepEqual((0, starting_value_js_1.startingValueOf)(rule('25'), { source: null }), {
        value: null,
        basis: 'Nothing in “Cost”',
    });
});
(0, node_test_1.default)('what the price would be now is said beside it, once', () => {
    const now = (0, starting_value_js_1.startingValueOf)(rule('25'), { source: '135' });
    const said = (0, starting_value_js_1.sinceThen)('Cost 120.00 plus 25 %', now, '150');
    strict_1.default.equal(said, 'Cost 120.00 plus 25 %. Since then: Cost 135.00 plus 25 %, which makes 168.75, 18.75 more than here. Empty this field and save to take that, as long as it is on no issued bill and not agreed');
    strict_1.default.equal((0, starting_value_js_1.notTypedOver)(said), 'Cost 120.00 plus 25 %');
    strict_1.default.equal((0, starting_value_js_1.notTypedOver)((0, starting_value_js_1.sinceThen)((0, starting_value_js_1.typedOver)({ value: '1', basis: 'x' }), now, '1')), 'x');
    strict_1.default.match((0, starting_value_js_1.sinceThen)('Cost 135.00 plus 20 %', { value: '132', basis: 'b' }, '144'), /which makes 132\.00, 12\.00 less than here/u);
    strict_1.default.equal((0, starting_value_js_1.sinceThen)('a', { value: null, basis: 'Nothing in “Cost”' }, '1'), 'a. Since then: Nothing in “Cost”');
    // Where nobody may empty it, the way is another line, or a credit.
    strict_1.default.equal((0, starting_value_js_1.sinceThen)('a', now, '150', 'issued'), 'a. Since then: Cost 135.00 plus 25 %. It is on an issued bill, so it stays at 150.00. Now it would be 168.75, 18.75 more: put the difference on a line of its own if you want to charge it');
    strict_1.default.match((0, starting_value_js_1.sinceThen)('a', { value: '137.5', basis: 'b' }, '150', 'agreed'), /It is agreed, so it stays at 150\.00\. Now it would be 137\.50, 12\.50 less: give the difference back with a credit/u);
    strict_1.default.ok((0, starting_value_js_1.saysSince)(said));
    strict_1.default.ok(!(0, starting_value_js_1.saysSince)('Cost 120.00 plus 25 %'));
});
(0, node_test_1.default)('the note always fits its field: a name or the advice gives way, never an amount', () => {
    const long = `What the subcontractor asks for this part of the work ${'and more '.repeat(20)}`;
    for (const name of [
        'Cost of outside work',
        'What the subcontractor asks',
        long.slice(0, 80),
        long.slice(0, 180),
    ])
        for (const percent of ['25', '-12.5']) {
            const made = {
                ...rule(percent),
                names: { source: name },
            };
            const names = [name];
            const was = (0, starting_value_js_1.startingValueOf)(made, { source: '1200000.00' });
            const now = (0, starting_value_js_1.startingValueOf)(made, { source: '1350000.00' });
            const more = percent === '25' ? '187500.00 more' : '131250.00 more';
            for (const base of [
                was.basis,
                (0, starting_value_js_1.typedOver)(was, names),
                // Said again over a note that was shortened already.
                (0, starting_value_js_1.notTypedOver)((0, starting_value_js_1.sinceThen)(was.basis, now, was.value, null, names)),
            ])
                for (const held of [null, 'issued', 'agreed']) {
                    const said = (0, starting_value_js_1.sinceThen)(base, now, was.value, held, names);
                    strict_1.default.ok(said.length <= 240, `${String(said.length)}: ${said}`);
                    for (const amount of ['1200000.00', '1350000.00', more])
                        strict_1.default.ok(said.includes(amount), `${amount} is missing: ${said}`);
                    strict_1.default.match(said, /Since then/u);
                }
        }
    strict_1.default.ok((0, starting_value_js_1.typedOver)({ value: '1', basis: `${long.slice(0, 180)} 1 ${'9'.repeat(60)}` }, [long.slice(0, 180)]).length <= 240);
});
(0, node_test_1.default)('a company’s own calculation never sets what a price is made of, whichever came first', () => {
    const block = (target) => {
        const definition = index_js_3.LogicBlockDefinitionSchema.parse({
            logicBlockId: 'least-cost',
            label: 'Least cost',
            description: 'A cost for so many.',
            inputs: [{ key: 'count', label: 'Count', type: 'integer' }],
            outputs: [{ key: 'cost', label: 'Cost', type: 'integer' }],
            body: 'return { cost: input.count * 0 + 12000 };',
            examples: [
                { label: 'One', input: { count: 100 }, output: { cost: 12000 } },
            ],
            uses: [
                {
                    entityId: mark_up_fixture_js_1.plus25.entity,
                    inputs: [
                        { port: 'count', fieldId: (0, mark_up_fixture_js_1.field)(`${mark_up_fixture_js_1.COSTS}_count`), decimals: 2 },
                    ],
                    sets: [
                        {
                            port: 'cost',
                            fieldId: (0, mark_up_fixture_js_1.field)(`${mark_up_fixture_js_1.COSTS}_${target}`),
                            when: 'always',
                            decimals: 2,
                        },
                    ],
                    guards: [],
                },
            ],
        });
        return {
            kind: 'saveLogicBlock',
            block: { ...definition, compiled: (0, logic_block_compile_js_1.compileLogicBlock)(definition) },
        };
    };
    const setup = [
        ...mark_up_fixture_js_1.MARK_UP_TYPES.map((one) => one.draft()),
        mark_up_fixture_js_1.MARK_UP_RULES[0].draft(),
    ];
    const issues = (...changes) => {
        const { application } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, combined_business_js_1.installableRelease)([...setup, ...changes].map(parse)));
        return (0, logic_block_verification_js_1.logicBlockUseIssues)(JSON.parse(new TextDecoder().decode(application.normalizedDefinitionBytes)), (0, helpers_js_1.projectionPayload)(application.compiled, index_js_4.PROJECTION_FAMILY_IDS.operationCatalog)).join(' ');
    };
    const refusal = (label) => new RegExp(`“Least cost” cannot set (?:“)?${label}.*price or value lookup, which runs before a calculation`, 'u');
    strict_1.default.equal(issues(block('cost_each')), '');
    // The cost itself, in both orders.
    strict_1.default.match(issues(block('cost'), mark_up_fixture_js_1.plus25), refusal('Cost'));
    strict_1.default.match(issues(mark_up_fixture_js_1.plus25, block('cost')), refusal('Cost'));
    // The lowest price, and what the cost is worked out from.
    strict_1.default.match(issues(mark_up_fixture_js_1.travel, block('lowest')), refusal('Lowest'));
    strict_1.default.match(issues(block('rate'), mark_up_fixture_js_1.travel), refusal('Rate'));
});
(0, node_test_1.default)('a price that is compared with another currency stays in the one it was made in', () => {
    const loose = applied(shipped, ...mark_up_fixture_js_1.LOOSE_CURRENCY_TYPES);
    const outcome = customization.applyCustomizationPatches(loose, [mark_up_fixture_js_1.orderedCost].map(parse));
    strict_1.default.equal(outcome.status, 'refused');
    strict_1.default.match(outcome.message, /The currency field this value reads must be declared create-only and required.*“Currency” of Repairs/su);
    // One field names both, and no table: nothing is compared.
    applied(loose, mark_up_fixture_js_1.plus25);
});
(0, node_test_1.default)('the binder: the ordered cost comes first, currencies are compared, one field needs none', () => {
    const rules = bound(applied(base, ...mark_up_fixture_js_1.MARK_UP_RULES.slice(1).map((one) => one.draft())));
    strict_1.default.equal(rules[0].fieldId, mark_up_fixture_js_1.orderedCost.fieldId);
    strict_1.default.deepEqual(rules[0].currencies, {
        own: {
            via: [`northstar.app:relation.${mark_up_fixture_js_1.COSTS}_parent`],
            fieldId: (0, mark_up_fixture_js_1.field)('custom_repairs_currency'),
        },
        source: {
            via: [
                `northstar.app:relation.${mark_up_fixture_js_1.COSTS}_ordered_as`,
                'northstar.app:relation.custom_work_orders_lines_parent',
            ],
            fieldId: (0, mark_up_fixture_js_1.field)('custom_work_orders_currency'),
        },
    });
    const by = (fieldId) => rules.find((one) => one.fieldId === fieldId);
    strict_1.default.equal(by(mark_up_fixture_js_1.plus25.fieldId).relationId, undefined);
    strict_1.default.equal(by(mark_up_fixture_js_1.plus25.fieldId).percent, '25');
    strict_1.default.equal(by(mark_up_fixture_js_1.plus25.fieldId).currencies, undefined);
    strict_1.default.deepEqual(by(mark_up_fixture_js_1.banded.fieldId).currencies?.bands, { code: 'CAD' });
    strict_1.default.equal(by(mark_up_fixture_js_1.travel.fieldId).names.source, 'Worked out');
    strict_1.default.deepEqual(by(mark_up_fixture_js_1.travel.fieldId).currencies?.source, { code: 'CAD' });
});
(0, node_test_1.default)('only the new forms ask for a newer runtime', () => {
    const old = applied(shipped, (0, starting_values_fixture_js_1.changeSet)((0, starting_values_fixture_js_1.startingPatches)()));
    strict_1.default.ok(rung(applied(old, starting_values_fixture_js_1.hourlyRule, starting_values_fixture_js_1.sellingRule)) < starting_value_schema_js_1.MARKED_UP_OPERATION_READER);
    for (const one of [mark_up_fixture_js_1.plus25, mark_up_fixture_js_1.orderedCost])
        strict_1.default.ok(rung(applied(base, one)) >= starting_value_schema_js_1.MARKED_UP_OPERATION_READER);
    strict_1.default.ok(rung(applied(old, { ...starting_values_fixture_js_1.sellingRule, markUp: undefined, percent: '25' })) >=
        starting_value_schema_js_1.MARKED_UP_OPERATION_READER);
});
(0, node_test_1.default)('what cannot hold is refused in words', () => {
    const bare = { ...mark_up_fixture_js_1.plus25 };
    delete bare.percent;
    for (const [change, why] of [
        [bare, /the same as Cost\. Choose a percentage or a mark-up table/u],
        [
            { ...mark_up_fixture_js_1.plus25, markUp: mark_up_fixture_js_1.TABLE },
            /a percentage or a mark-up table, not both/u,
        ],
        [{ ...mark_up_fixture_js_1.plus25, percent: '0' }, /a percentage that is not 0/u],
        [{ ...mark_up_fixture_js_1.plus25, percent: '-100' }, /takes off less than everything/u],
        [
            { ...mark_up_fixture_js_1.plus25, from: (0, mark_up_fixture_js_1.beside)(mark_up_fixture_js_1.COSTS, 'price') },
            /starts from another field of this record/u,
        ],
        [
            { ...mark_up_fixture_js_1.plus25, otherwiseAmount: '95' },
            /not known in which currency the amount for “where there is none”/u,
        ],
        [
            { ...mark_up_fixture_js_1.plus25, otherwise: (0, mark_up_fixture_js_1.beside)(mark_up_fixture_js_1.COSTS, 'cost') },
            /field of a linked record/u,
        ],
    ])
        strict_1.default.match(refused(change), why);
    // A price made of a price made of a cost, and one that goes round.
    strict_1.default.match(refused(mark_up_fixture_js_1.plus25, { ...mark_up_fixture_js_1.banded, from: (0, mark_up_fixture_js_1.beside)(mark_up_fixture_js_1.COSTS, 'price') }), /Price starts from another field of this record itself/u);
    const round = {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: mark_up_fixture_js_1.travel.entity,
        value: {
            kind: 'derived',
            fieldId: (0, mark_up_fixture_js_1.field)(`${mark_up_fixture_js_1.COSTS}_cost`),
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'field', fieldId: (0, mark_up_fixture_js_1.field)(`${mark_up_fixture_js_1.COSTS}_price`) },
                right: { kind: 'decimalLiteral', value: '2' },
            },
        },
    };
    strict_1.default.match(refused(round, mark_up_fixture_js_1.plus25), /worked out from Price/u);
});
(0, node_test_1.default)('hiding the cost hides the price and the note; a mark-up may be shown over it', () => {
    const design = normal(applied(base, mark_up_fixture_js_1.plus25));
    const cost = (0, mark_up_fixture_js_1.field)(`${mark_up_fixture_js_1.COSTS}_cost`);
    const hidden = (0, role_reads_js_1.hiddenWith)(design, [cost]);
    for (const id of [
        mark_up_fixture_js_1.plus25.fieldId,
        `${mark_up_fixture_js_1.plus25.fieldId}_looked_up`,
        `${mark_up_fixture_js_1.plus25.fieldId}_comes_from`,
    ])
        strict_1.default.ok(hidden.has(id), id);
    const shown = (0, role_reads_js_1.hiddenWith)(design, [cost], [mark_up_fixture_js_1.plus25.fieldId]);
    strict_1.default.ok(!shown.has(mark_up_fixture_js_1.plus25.fieldId));
    strict_1.default.ok(shown.has(`${mark_up_fixture_js_1.plus25.fieldId}_comes_from`));
    // A percentage is a mark-up: the price is never the cost as it is.
    strict_1.default.deepEqual((0, starting_value_schema_js_1.startingValueCopies)(rule('25')), []);
});
(0, node_test_1.default)('a price is shown without its cost only where the mark-up can be hidden', () => {
    const role = parse((0, role_reads_fixture_js_1.technicianRole)(base));
    const [cost, workedOut, distance, rate] = [
        (0, mark_up_fixture_js_1.field)(`${mark_up_fixture_js_1.COSTS}_cost`),
        (0, mark_up_fixture_js_1.field)(`${mark_up_fixture_js_1.COSTS}_worked_out`),
        (0, mark_up_fixture_js_1.field)('custom_repairs_distance'),
        (0, mark_up_fixture_js_1.field)(`${mark_up_fixture_js_1.COSTS}_rate`),
    ];
    const tick = (price, ...hidden) => ({
        ...(0, role_reads_fixture_js_1.hide)(mark_up_fixture_js_1.COSTS, ...hidden),
        shownPrices: [price],
    });
    const refusedOn = (from, ...changes) => {
        const outcome = customization.applyCustomizationPatches(from, changes.map(parse));
        strict_1.default.equal(outcome.status, 'refused', JSON.stringify(changes));
        return outcome.message;
    };
    const people = (...changes) => applied(applied(base, ...changes), role);
    // (a) Whoever opens the design reads a percentage of the rule itself.
    const percent = people(mark_up_fixture_js_1.plus25);
    strict_1.default.match(refusedOn(percent, tick(mark_up_fixture_js_1.plus25.fieldId, cost)), /Only a price that starts from a cost with a mark-up can be shown/u);
    const byHand = structuredClone(applied(percent, (0, role_reads_fixture_js_1.hide)(mark_up_fixture_js_1.COSTS, cost)));
    byHand.roleReads[0].shownFieldIds = [mark_up_fixture_js_1.plus25.fieldId];
    strict_1.default.match((0, role_reads_js_1.roleReadsProblem)(byHand).rule, /its percentage stands in the rule itself.*a mark-up table instead: one record with “up to” left empty and 25 as its percentage/u);
    // The way it names works, and does not lead back.
    const bare = { ...mark_up_fixture_js_1.plus25 };
    delete bare.percent;
    const table = { ...bare, markUp: mark_up_fixture_js_1.TABLE };
    const shown = applied(people(table), tick(mark_up_fixture_js_1.plus25.fieldId, cost));
    strict_1.default.equal((0, role_reads_js_1.roleReadsProblem)(shown), null);
    strict_1.default.match(refusedOn(shown, mark_up_fixture_js_1.plus25), /its percentage stands in the rule/u);
    // (b) What it is worked out from tells the cost, through any steps.
    const trip = people({ ...table, from: (0, mark_up_fixture_js_1.beside)(mark_up_fixture_js_1.COSTS, 'worked_out') });
    strict_1.default.match(refusedOn(trip, tick(mark_up_fixture_js_1.plus25.fieldId, workedOut)), /“Worked out”, which is worked out from “(?:Distance|Rate)” and “(?:Distance|Rate)”, and this role sees all of them/u);
    strict_1.default.equal((0, role_reads_js_1.roleReadsProblem)(applied(trip, tick(mark_up_fixture_js_1.plus25.fieldId, workedOut, rate))), null);
    const second = applied(applied(base, {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: mark_up_fixture_js_1.plus25.entity,
        value: {
            kind: 'derived',
            fieldId: (0, mark_up_fixture_js_1.field)(`${mark_up_fixture_js_1.COSTS}_comes_to`),
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'field', fieldId: workedOut },
                right: { kind: 'decimalLiteral', value: '2' },
            },
        },
    }, { ...table, from: (0, mark_up_fixture_js_1.beside)(mark_up_fixture_js_1.COSTS, 'comes_to') }), role);
    strict_1.default.match(refusedOn(second, tick(mark_up_fixture_js_1.plus25.fieldId, workedOut, (0, mark_up_fixture_js_1.field)(`${mark_up_fixture_js_1.COSTS}_comes_to`))), /“Comes to”, which is worked out from “(?:Distance|Rate)” and/u);
    strict_1.default.ok(distance);
    // An amount the role sees, plus a percentage it can read, is the cost.
    const amount = (0, mark_up_fixture_js_1.field)(`${mark_up_fixture_js_1.ORDERED}_amount`);
    const marked = people({ ...mark_up_fixture_js_1.orderedCost, percent: '10' }, table);
    strict_1.default.match(refusedOn(marked, tick(mark_up_fixture_js_1.plus25.fieldId, cost)), /“Cost”, which is worked out from “Amount”, and this role sees that/u);
    strict_1.default.equal((0, role_reads_js_1.roleReadsProblem)(applied(applied(marked, (0, role_reads_fixture_js_1.hide)(mark_up_fixture_js_1.ORDERED, amount)), tick(mark_up_fixture_js_1.plus25.fieldId, cost))), null);
    // By another table: only while the role sees that table as well.
    const marks = 'custom_buying_marks';
    const [upTo, share] = [(0, mark_up_fixture_js_1.field)(`${marks}_up_to`), (0, mark_up_fixture_js_1.field)(`${marks}_share`)];
    const withMarks = applied(base, {
        kind: 'addRecordType',
        label: 'Buying marks',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            {
                label: 'Up to',
                type: 'money',
                currency: { kind: 'fixed', code: 'CAD' },
            },
            { label: 'Share', type: 'decimal', scale: 2 },
        ],
    });
    // The role reads that table too, so the change is drafted after it.
    const bought = applied(applied(withMarks, parse((0, role_reads_fixture_js_1.technicianRole)(withMarks))), {
        ...mark_up_fixture_js_1.orderedCost,
        markUp: `northstar.app:entity.${marks} ${upTo} ${share}`,
    }, table);
    strict_1.default.match(refusedOn(bought, tick(mark_up_fixture_js_1.plus25.fieldId, cost)), /“Cost”, which is worked out from “Amount” and “Up to” and “Share”/u);
    strict_1.default.equal((0, role_reads_js_1.roleReadsProblem)(applied(applied(bought, (0, role_reads_fixture_js_1.hide)(marks, share)), tick(mark_up_fixture_js_1.plus25.fieldId, cost))), null);
});
(0, node_test_1.default)('the form offers an amount beside it, and the approver reads what happens', () => {
    const offers = customization.customizationTargets(normal(base))
        .startingValueOffers ?? [];
    const price = offers.find((one) => one.fieldId === mark_up_fixture_js_1.plus25.fieldId);
    const from = price.sources.map(({ value }) => value);
    strict_1.default.ok(from.includes(mark_up_fixture_js_1.plus25.from));
    strict_1.default.ok(!from.includes((0, mark_up_fixture_js_1.beside)(mark_up_fixture_js_1.COSTS, 'price')));
    strict_1.default.equal(price.currencyNamed, true);
    // The form drafts what the assistant drafts.
    strict_1.default.deepEqual((0, index_js_2.changeKindFormInput)(index_js_2.startingValueKind, price, {
        from: mark_up_fixture_js_1.plus25.from,
        percent: '25',
    }), mark_up_fixture_js_1.plus25);
    strict_1.default.deepEqual(price.markUps.map(({ value }) => value), [mark_up_fixture_js_1.TABLE]);
    strict_1.default.ok(offers.some((one) => one.fieldId === mark_up_fixture_js_1.delivery.fieldId));
    const text = (0, starting_value_offers_js_1.startingValueChangeSentences)(normal(base), normal(applied(base, mark_up_fixture_js_1.plus25, mark_up_fixture_js_1.orderedCost))).join('\n');
    strict_1.default.match(text, /“Price” on Other costs starts as “Cost” plus 25 %\./u);
    strict_1.default.match(text, /A later change of “Cost” does not change it on a saved record\. .* a person who empties “Price” and saves takes that, as long as it is on no issued bill and not agreed\./u);
    strict_1.default.match(text, /The 25 % counts for every record of Other costs\./u);
    strict_1.default.match(text, /“Cost” is read by “[^.]*”\. Hidden from a role .*, it takes “Price”, the note and every total made of them with it\./u);
    strict_1.default.match(text, /Nothing is converted: .* stays empty and says so/u);
});
