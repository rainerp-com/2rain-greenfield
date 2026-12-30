"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-787 (estimate 260 s)
/**
 * BATCH-279: STAGE-BILLS-1 with the credit limit, LINES-MOVE-1, a customer
 * changed later (LINK-SET-LATER-S3) and a line without its item
 * (LINES-FOLLOW-1). A line that moves counts once, at its new job. A job of
 * 314.00 with 150.00 agreed counts 150.00 for its new customer, too. And 54.00
 * that waits is named beside a part whose item is not chosen yet. Jobs of a
 * repair shop are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const bill_stage_words_js_1 = require("../../apps/web/src/bill-stage-words.js");
const batch_279_lines_js_1 = require("../helpers/batch-279-lines.js");
const lines_mover_js_1 = require("../helpers/lines-mover.js");
const link_later_change_js_1 = require("../helpers/link-later-change.js");
const link_later_world_js_1 = require("../helpers/link-later-world.js");
const proof_jobs_js_1 = require("../helpers/proof-jobs.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof2_repair_shop_js_1 = require("../helpers/proof2-repair-shop.js");
const proof2_repair_stock_steps_js_1 = require("../helpers/proof2-repair-stock-steps.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
const stage_bills_limits_js_1 = require("../helpers/stage-bills-limits.js");
const stage_bills_shop_js_1 = require("../helpers/stage-bills-shop.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const STEPS = [
    // The price of an hour is read through the customer, so with it the customer
    // stays as it is; nothing here is about hours.
    ...stage_bills_limits_js_1.LIMIT_STEPS.filter(({ name }) => !/hour|Bill time/u.test(name)),
    {
        name: 'The item of a part may be chosen later',
        draft: () => ({
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            states: [],
            transitions: [],
            stock: { lines: (0, proof_names_js_1.relation)(`${proof_jobs_js_1.PART_LINE}_parent`), itemLater: true },
        }),
    },
    {
        name: 'The customer of a job may be changed later',
        draft: () => (0, link_later_change_js_1.mayChange)(proof_jobs_js_1.JOB, ['customer']),
    },
    {
        name: 'Other costs go to another job',
        draft: (authored) => (0, batch_279_lines_js_1.movingDraft)(authored, (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB), (0, proof_names_js_1.relation)(`${proof2_repair_stock_steps_js_1.COST}_parent`)),
    },
];
(0, node_test_1.default)('BATCH-279: what is owed counts once, wherever it stands, and what waits is named', { timeout: 900_000 }, (t) => (0, proof2_repair_world_js_1.withRepairWorld)('batch-279-limit-waits', STEPS, async (world) => {
    const w = await (0, proof2_repair_shop_js_1.workshop)(world);
    const b = (0, stage_bills_shop_js_1.billing)(w);
    const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
    const { runtime } = w.app;
    const buyer = async (name) => w.create('party', {
        number: `C-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
        name,
        contact_summary: 'Terms',
        default_currency: `${proof_names_js_1.N}option.party_default_currency_cad`,
        credit_limit: '300',
    });
    await t.test('an extra of 214.00 moves, and counts once', async () => {
        const of = await buyer('Account A');
        const { id: from } = await w.job('From', [], { of });
        const { id: into } = await w.job('Into', [], { of });
        const welding = await b.cost(from, 'Welding', '214', 'extra');
        await b.cost(from, 'Our own rag', '5', 'ours');
        await b.cost(into, 'Lift', '80');
        const { move } = (0, lines_mover_js_1.linesMover)(runtime, (0, batch_279_lines_js_1.movingButton)((0, three_in_one_setup_js_1.composeSteps)(STEPS).authored, proof_jobs_js_1.JOB), (id) => world.revision(proof_jobs_js_1.JOB, id));
        const said = await move(from, { lines: [welding], into });
        const now = await w.linesOf(proof2_repair_stock_steps_js_1.COST, into);
        strict_1.default.ok(now.some(({ recordId }) => recordId === welding), said);
        // 214.00 + 80.00 of 300.00: 6.01 is a cent too much, 6.00 is not.
        for (const id of [from, into])
            strict_1.default.match(await w.said(b.cost(id, 'More', '6.01')), /CAD 0\.01 is over/u);
        await b.cost(into, 'More', '6');
    });
    await t.test('150.00 agreed counts for a new customer', async () => {
        const pages = (0, link_later_world_js_1.linkLaterPages)({
            run: (actor, body) => runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, body),
            gateway: runtime.linkChanges,
        });
        const next = await buyer('Account B');
        const changed = async (total) => {
            const { id } = await w.job(`Changed ${total ?? 'plain'}`, []);
            await b.cost(id, 'Welding', '314');
            if (total)
                await b.cost(id, 'All', total, 'agreed_total');
            return {
                id,
                answer: await pages.change(pages.ask(proof_jobs_js_1.JOB, 'customer', id, next)),
            };
        };
        const plain = await changed();
        strict_1.default.notEqual(plain.answer.kind, 'changed');
        strict_1.default.match(JSON.stringify(plain.answer), /limit|14\.00/iu);
        const agreed = await changed('150');
        strict_1.default.equal(agreed.answer.kind, 'changed', JSON.stringify(agreed.answer));
        strict_1.default.match(await w.said(b.cost(agreed.id, 'On top', '150.01', 'extra')), /CAD 0\.01 is over/u);
        await b.cost(agreed.id, 'On top', '150', 'extra');
    });
    await t.test('what waits, beside a part without its item', async () => {
        const inspection = await w.create(stage_bills_limits_js_1.INSPECTION, {
            name: 'Pressure test',
        });
        const kit = await w.item('Seal kit');
        await w.buy(kit, '5', '20');
        const { id, lines } = await w.job('Sealed', [{ item: kit, needed: '1', price: '54', words: 'Seal kit' }], { links: { inspection } });
        await w.edit(proof_jobs_js_1.PART_LINE, lines[0], { billed: stage_bills_limits_js_1.AFTER_INSPECTION });
        await w.create(proof_jobs_js_1.PART_LINE, {
            line_number: '2',
            description: 'A hose, about 40 mm',
            needed: '1',
            price: '20',
            charge: '20',
        }, { parent: id });
        await w.take(id);
        const row = await runtime.entry.run(manager, async (view) => {
            const read = await runtime.unbilledLines.ready(view, w.company, view.projections.surface.payload.documentGenerations.find(({ label }) => label === 'Bill what was taken'));
            strict_1.default.equal(read.status, 'read');
            return read.status === 'read'
                ? read.rows.find(({ recordId }) => recordId === id)
                : undefined;
        });
        strict_1.default.equal(row?.amount, 'CAD 54.00');
        strict_1.default.match(String(row?.waits), /Seal kit waits/u);
        strict_1.default.match(String(row?.unchosen), /A hose, about 40 mm/u);
        await b.complete(id);
        const closing = await runtime.entry.run(manager, (view) => (0, bill_stage_words_js_1.moveBillStopWarning)(view, runtime.unbilledLines, {
            entityId: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            operationId: `${proof_names_js_1.N}operation.${proof_jobs_js_1.JOB}_action_close_completed`,
            recordId: id,
            company: w.company,
        }));
        strict_1.default.match(String(closing), /Seal kit waits/u);
        strict_1.default.match(String(closing), /A hose, about 40 mm/u);
    });
}));
