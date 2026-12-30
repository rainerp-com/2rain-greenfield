"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-742 (estimate 240 s)
/**
 * TAX-IN-COST-1 beside the other roads: a carrier's bill whose cost is added to
 * stock, a workshop's bill on a job whose goods are finished, and what a
 * supplier's credit gives back of a tax the bill had claimed in part or not at
 * all. The bills are a paper of the company's own, "Zorbel note", that no code
 * names.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
const tax_in_cost_world_js_1 = require("../helpers/tax-in-cost-world.js");
const FINISHED = 'custom_finished_goods';
const FINISH = `northstar.app:operation.${FINISHED}_action_receive_stock`;
(0, node_test_1.default)('TAX-IN-COST-1: carried, made and credited', async (t) => {
    await (0, tax_in_cost_world_js_1.withTaxInCost)('tax-in-cost-carried', async (w) => {
        const { operation: op, changed, told, taxed } = w;
        const person = await w.runtime.entry.run(w.manager, (view) => Promise.resolve(view.principalId));
        /** "Add cost to stock" of a note, on the goods of one arrival. */
        const addCost = async (note, amount, receipt) => {
            const [row] = await w.scoped(`SELECT set_config('north_star.principal_id',$5,true),x.args,
                north_star_internal.stock_cost_plan(p.release_id,$1,$2,$3,x.args::jsonb)->>'digest' AS digest
           FROM platform.active_release_pointers p,(SELECT jsonb_build_object('amount',$4::text,'split','value','receipts',
             (SELECT movement_id FROM platform.inventory_movement_facts WHERE source_record_id=$6))::text AS args) x`, [
                agent_world_js_1.COMPANY,
                `northstar.app:entity.${tax_in_cost_world_js_1.NOTE}`,
                note,
                amount,
                person,
                receipt,
            ]);
            await w.scoped(`SELECT set_config('north_star.principal_id',$5,true),
                north_star_internal.stock_cost_add(p.release_id,'test:operation.add',$1,$2,$3,$4::jsonb,$6,$7)
           FROM platform.active_release_pointers p`, [
                agent_world_js_1.COMPANY,
                `northstar.app:entity.${tax_in_cost_world_js_1.NOTE}`,
                note,
                row.args,
                person,
                row.digest,
                (0, node_crypto_1.randomUUID)(),
            ], true);
        };
        const finish = async (job, item) => {
            const goods = await w.create(FINISHED, { name: 'Finish', finished_at: (0, supplier_credit_world_js_1.instantOf)(new Date()) }, { made_on: job });
            await w.create(`${FINISHED}_lines`, { line_number: '1', quantity: '1', unit: 'EA' }, { parent: goods, item, stock_location: w.location });
            await w.move(FINISHED, goods, 'mark_ready');
            return w.confirm(goods, FINISH);
        };
        await w.setup.enable(FINISH);
        await w.account('6000', 'expense');
        for (const [code, legs, whole, worth] of [
            [
                'JUST-A',
                { expense: 5000, payable: -5250, tax_recoverable: 250 },
                '50',
                'CAD 170.00',
            ],
            ['FIVE-NOT', { expense: 5250, payable: -5250 }, '52.50', 'CAD 172.50'],
        ])
            await t.test(`D. a carrier's 50.00, ${code}: ${whole}`, async () => {
                const item = await w.item(`CARRIED-${code}`);
                const lot = await w.lot(item, '10', '12');
                const note = await w.note('50', code);
                strict_1.default.deepEqual(await changed(() => w.confirm(note, w.issueNote)), legs);
                // Not a cent of claimed tax more than the bill's own cost.
                await strict_1.default.rejects(addCost(note, String(Number(whole) + 0.01), lot.receipt), /stockCost\.moreThanLeft/u);
                await addCost(note, whole, lot.receipt);
                const value = await told(item);
                strict_1.default.equal(value[1], worth);
                strict_1.default.equal(await w.agree(code), '0');
            });
        for (const [code, made] of [
            ['JUST-A', 'CAD 170.00'],
            ['FIVE-NOT', 'CAD 172.50'],
        ])
            await t.test(`E. a note of 50.00 on a job, ${code}: ${made}`, async () => {
                const [part, goods] = [
                    await w.item(`PART-${code}`),
                    await w.item(`MADE-${code}`),
                ];
                await w.lot(part, '10', '12');
                const job = await w.jobWith([[part, '10']], { how_many: '1' }, { makes: goods });
                await w.confirm(await w.note('50', code, job), w.issueNote);
                await finish(job, goods);
                strict_1.default.equal((await told(goods))[1], made);
                await w.agree(`finished, ${code}`);
            });
        await t.test('E. its parts billed with tax: 128.40', async () => {
            const [part, goods] = [await w.item('PARTB'), await w.item('MADEB')];
            const lot = await w.lot(part, '10', '12');
            const job = await w.jobWith([[part, '10']], { how_many: '1' }, { makes: goods });
            await w.confirm(await taxed(lot, '10', '12', '120', 'A-AND-B'), op.issueBill);
            await finish(job, goods);
            strict_1.default.deepEqual(await told(goods), ['1', 'CAD 128.40', 'CAD 128.4']);
            strict_1.default.equal(await w.onRecord(job), 0);
            await w.agree('finished with its tax');
        });
        await t.test('a tax the company has no number for', async () => {
            // Its code says it can be claimed; without a number nothing was.
            const lot = await w.lot(await w.item('NONUMBER'), '10', '12');
            const bill = await taxed(lot, '10', '12', '120', 'ONLY-N');
            strict_1.default.deepEqual(await changed(() => w.confirm(bill, op.issueBill)), {
                accrued_liability: 12000,
                inventory_asset: 1200,
                payable: -13200,
            });
            const sent = await w.back(lot, '4');
            strict_1.default.deepEqual(await changed(async () => w.confirm(await w.credit(sent, '4', '48'), op.issueCredit)), { accrued_liability: -5280, payable: 5280 }, 'the credit claims a tax its bill never claimed');
            strict_1.default.equal(await w.agree('no number'), '0');
        });
        await t.test('two lines, one tax, claimed by half and whole', async () => {
            const [half, whole] = [
                await w.item('HALFLINE'),
                await w.item('WHOLELINE'),
            ];
            const [a, b] = [
                await w.lot(half, '10', '12'),
                await w.lot(whole, '10', '12'),
            ];
            const bill = await w.billOf([
                { of: a, quantity: '10', price: '12', code: 'JUST-HALF' },
                { of: b, quantity: '10', price: '12', code: 'HALF-WHOLE' },
            ]);
            strict_1.default.deepEqual(await changed(() => w.confirm(bill, op.issueBill)), {
                accrued_liability: 24000,
                inventory_asset: 420,
                payable: -25680,
                tax_recoverable: 1260,
            });
            strict_1.default.equal((await told(half))[1], 'CAD 124.20');
            strict_1.default.equal((await told(whole))[1], 'CAD 120.00');
            for (const [lot, clearing, tax] of [
                [a, 12420, 420],
                [b, 12000, 840],
            ]) {
                const sent = await w.back(lot, '10');
                strict_1.default.deepEqual(await changed(async () => w.confirm(await w.credit(sent, '10', '120'), op.issueCredit)), {
                    accrued_liability: -clearing,
                    payable: 12840,
                    tax_recoverable: -tax,
                }, 'a line gave back the part of the other');
            }
            strict_1.default.equal(await w.agree('each its own part'), '0');
        });
        await t.test('ten credits of 0.10: no part ever below nothing', async () => {
            const lot = await w.lot(await w.item('SMALL'), '10', '0.1');
            const bill = await taxed(lot, '10', '0.1', '1', 'JUST-HALF');
            const start = await w.balances();
            // 1.00 with 0.07 of tax, 0.04 claimed and 0.03 in the goods.
            strict_1.default.deepEqual(await changed(() => w.confirm(bill, op.issueBill)), {
                accrued_liability: 100,
                inventory_asset: 3,
                payable: -107,
                tax_recoverable: 4,
            });
            const sent = await w.back(lot, '10');
            const given = [];
            for (let n = 0; n < 10; n += 1) {
                const id = await w.credit(sent, '1', '0.1');
                await w.confirm(id, op.issueCredit);
                given.push(id);
                // One in the middle is made void and given again.
                if (n === 5) {
                    await w.voidIt('custom_supplier_credit', given[2]);
                    await w.confirm(await w.credit(sent, '1', '0.1'), op.issueCredit);
                }
            }
            const { rows } = await w.pool.query(`SELECT count(*)::text AS wrong FROM platform.document_tax_component_totals c
           JOIN platform.document_tax_assessments a USING (tenant_id,environment_id,assessment_id)
          WHERE a.record_id=ANY($1) AND NOT (c.recoverable BETWEEN 0 AND c.tax)`, [given]);
            strict_1.default.deepEqual(rows, [{ wrong: '0' }]);
            strict_1.default.equal(await w.agree('ten small credits'), '0');
            // All of the bill is given back: tax and payable stand where they stood.
            const end = await w.balances();
            for (const account of ['tax_recoverable', 'payable'])
                strict_1.default.equal(Number(end[account] ?? 0) - Number(start[account] ?? 0), 0, account);
            strict_1.default.equal(end.purchase_price_variance, start.purchase_price_variance);
        });
    });
});
