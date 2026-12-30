"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-470 (estimate 200 s)
/**
 * BATCH-272, the second join: the sections of one job stand on one draft
 * (SECTIONS-ONE-BILL-1), and that draft has tax from the company's rules (T4A),
 * a customer's proof (T5) and a report (T8). Invented: tax A 10 %, tax B 4 %;
 * work in Place 1 has both, in Place 2 only A.
 *
 * | bill                                  | before tax |     A |     B |  total |
 * | North 40 %, West; South is taken off  |     900.00 | 90.00 | 16.00 | 1,006.00 |
 * | the same, with a proof for tax B      |     900.00 | 90.00 |  0.00 |   990.00 |
 * | the rest of North, the proof is over  |     600.00 | 60.00 | 24.00 |   684.00 |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const billed_stands_fixture_js_1 = require("../helpers/billed-stands-fixture.js");
const billed_stands_world_js_1 = require("../helpers/billed-stands-world.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const proof2_make_deal_js_1 = require("../helpers/proof2-make-deal.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const sales_tax_world_js_1 = require("../helpers/sales-tax-world.js");
const tax_proofs_world_js_1 = require("../helpers/tax-proofs-world.js");
const tax_rules_world_js_1 = require("../helpers/tax-rules-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const TAXED_STEPS = [
    ...billed_stands_fixture_js_1.STANDS_STEPS,
    {
        name: 'A section says where it is made',
        draft: () => ({
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.SECTION),
            field: { label: 'Made at', type: 'text' },
        }),
    },
    {
        name: 'Tax on bills and their credits',
        draft: () => (0, three_in_one_setup_js_1.set)([proof2_make_contract_js_1.BILL, billed_stands_fixture_js_1.CREDIT].map((type) => ({
            kind: 'declareDocumentTax',
            schemaVersion: 'v6',
            entity: (0, proof_names_js_1.entity)(type),
        }))),
    },
    {
        name: 'The rules name the code of a section',
        draft: () => ({
            kind: 'declareDocumentTax',
            schemaVersion: 'v6',
            entity: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.BILL),
            rules: {
                places: [
                    { entity: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.SECTION), field: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.SECTION}_made_at`) },
                ],
            },
            lineCodes: [
                {
                    maker: JSON.stringify([
                        `northstar.app:operation.${proof2_make_contract_js_1.SECTION}_bill_generate`,
                    ]),
                    kind: 'Work',
                },
            ],
        }),
    },
];
(0, node_test_1.default)('BATCH-272: one bill of several sections, with rules and a proof', { timeout: 1_200_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('batch-272-sections', TAXED_STEPS, async (w) => {
    const o = await (0, billed_stands_world_js_1.standsWorld)(w);
    const { tenantId, environmentId } = w.app.runtime.identity;
    await (0, sales_tax_world_js_1.taxCatalog)(w.pool, [tenantId, environmentId, agent_world_js_1.COMPANY], ['2190', '2191']);
    const rules = (0, tax_rules_world_js_1.taxRules)(w);
    const proofs = (0, tax_proofs_world_js_1.taxProofs)(w);
    const second = await rules.place('Place 2');
    await rules.enter('Work', 'BOTH');
    await rules.enter('Work', 'ONLY-A', { place: second });
    /** What the review of an Issue says, or why there is none. */
    const reviewed = (bill) => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => w.app.runtime.operationGateway
        .prepareIssueConfirmation(view, `northstar.app:operation.${proof2_make_contract_js_1.BILL}_action_issue`, bill, agent_world_js_1.COMPANY)
        .then((one) => one.review.summary));
    const taxes = async (bill) => (await w.pool.query(`SELECT concat_ws(' ', c.component_id, c.taxable_base::numeric(12,2), c.exempt_base::numeric(12,2), c.tax::numeric(12,2)) AS shown
               FROM platform.document_tax_assessments a JOIN platform.document_tax_component_totals c USING (tenant_id,environment_id,assessment_id)
              WHERE a.record_id=$1 ORDER BY 1`, [bill])).rows.map((row) => row.shown);
    const report = () => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
        const answer = await w.app.runtime.taxReport.read(view, {
            company: agent_world_js_1.COMPANY,
            from: '2025-01-01',
            through: '2099-12-31',
        });
        strict_1.default.ok(answer.kind === 'report', JSON.stringify(answer));
        strict_1.default.equal(answer.ties, true, JSON.stringify(answer.broken));
        return answer.taxes.map((r) => [
            r.label,
            r.taxed,
            r.untaxed,
            r.collected,
        ]);
    });
    /** A job whose sections are in work, each with its place. */
    const job = async (name, sections) => {
        const deal = await o.deal(name, sections.map(([one, agreed]) => ({ name: one, agreed })));
        for (const [k, [, , made_at]] of sections.entries())
            await o.edit(proof2_make_contract_js_1.SECTION, deal.sections[k].id, { made_at });
        await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        const works = [];
        for (const { id } of deal.sections)
            works.push(await o.startByHand(deal.id, id));
        return { ...deal, works };
    };
    const j = await job('Job', [
        ['North', '1000', 'Place 1'],
        ['South', '2000', 'Place 1'],
        ['West', '500', 'Place 2'],
    ]);
    const [north, south, west] = j.sections;
    let draft = '';
    let proof = '';
    await t.test('three presses, one draft; each line has the tax of its own section', async () => {
        for (const [one, upTo] of [
            [north, '40'],
            [south, '50'],
            [west, '100'],
        ]) {
            const made = (await o.billUpTo(one, upTo)).documentId;
            strict_1.default.equal(draft || made, made, 'the job has two drafts');
            draft = made;
        }
        strict_1.default.equal(await o.draftTotal(draft), '1900.00');
        await o.edit(proof2_make_contract_js_1.BILL, draft, {
            document_date: new Date().toLocaleDateString('en-CA', {
                timeZone: 'America/Edmonton',
            }),
        });
        // A on 1,900.00 is 190.00; B on 1,400.00 is 56.00.
        strict_1.default.match(await reviewed(draft), /Total CAD 2,?146\.00/u);
    });
    await t.test('a section that is called off leaves with its tax; a proof found later counts at once', async () => {
        await o.edit(proof2_make_contract_js_1.WORK, j.works[1], { reason: 'Not wanted' });
        strict_1.default.equal(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.WORK, j.works[1], 'cancel')), 'done');
        strict_1.default.notEqual(await (0, proof2_make_deal_js_1.refused)(o.issue(draft)), 'done');
        strict_1.default.deepEqual(await taxes(draft), [], 'a refused Issue kept tax');
        await o.billUpTo(south, '50');
        strict_1.default.equal(await o.draftTotal(draft), '900.00');
        strict_1.default.match(await reviewed(draft), /Total CAD 1,?006\.00/u);
        proof = await proofs.enter(o.customer);
        const said = await reviewed(draft);
        strict_1.default.match(said, /Total CAD 990\.00/u);
        strict_1.default.match(said, /Tax B is not charged: “Paper 4471”\./u);
    });
    await t.test('issued: 900.00 and 90.00, tax B on nothing; the entry ties', async () => {
        const net = await o.since();
        await o.issue(draft);
        strict_1.default.equal(await o.total(draft), '990.00');
        strict_1.default.deepEqual(await taxes(draft), [
            'tax-a 900.00 0.00 90.00',
            'tax-b 0.00 400.00 0.00',
        ]);
        strict_1.default.deepEqual(await net(), {
            receivable: '990.00',
            revenue: '-900.00',
            tax_payable: '-90.00',
        });
        strict_1.default.deepEqual(await report(), [
            ['Tax A', '900.00', '0.00', '90.00'],
            ['Tax B', '0.00', '900.00', '0.00'],
        ]);
    });
    await t.test('the rest of a section has the tax of its own bill; the first bill cannot go before it, and nothing moves', async () => {
        await proofs.end(proof, '2020-01-02');
        const rest = (await o.billUpTo(north, '100')).documentId;
        await o.issue(rest);
        strict_1.default.equal(await o.total(rest), '684.00');
        const before = await report();
        strict_1.default.deepEqual(before, [
            ['Tax A', '1500.00', '0.00', '150.00'],
            ['Tax B', '600.00', '900.00', '24.00'],
        ]);
        const books = await o.since();
        const kept = await taxes(draft);
        const said = await o.voidSaid(draft);
        strict_1.default.ok(said.includes(await o.number(rest)), said);
        strict_1.default.deepEqual(await report(), before, 'a refused Void took tax');
        strict_1.default.deepEqual(await books(), {});
        strict_1.default.deepEqual(await taxes(draft), kept);
        for (const bill of [rest, draft])
            strict_1.default.equal(await o.voidSaid(bill), 'done');
        strict_1.default.ok((await report()).every(([, taxed, , collected]) => Number(taxed) === 0 && Number(collected) === 0), JSON.stringify(await report()));
    });
    await t.test('shares are rounded bill by bill: 66.10 in two halves has 6.62 of tax A, whole 6.61', async () => {
        const totals = async (name, steps) => {
            const { sections } = await job(name, [['All', '66.1', 'Place 2']]);
            const made = [];
            for (const upTo of steps) {
                const bill = (await o.billUpTo(sections[0], upTo)).documentId;
                await o.issue(bill);
                made.push(await o.total(bill));
            }
            return made;
        };
        strict_1.default.deepEqual(await totals('Whole', ['100']), ['72.71']);
        strict_1.default.deepEqual(await totals('Halves', ['50', '100']), [
            '36.36',
            '36.36',
        ]);
    });
}));
