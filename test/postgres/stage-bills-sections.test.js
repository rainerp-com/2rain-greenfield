"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-780 (estimate 220 s)
/**
 * STAGE-BILLS-1 on PostgreSQL, work in sections: a deposit of 1,000.00 against
 * sections of 4,000.00 and 6,000.00 comes off as 400.00 and 600.00, to the
 * cent, and nobody types a share. "Finish" bills all of a section.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const proof2_make_deal_js_1 = require("../helpers/proof2-make-deal.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const stage_bills_sections_js_1 = require("../helpers/stage-bills-sections.js");
(0, node_test_1.default)('a deposit follows its sections', { timeout: 900_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('stage-bills-sections', stage_bills_sections_js_1.SECTION_STEPS, async (w) => {
    await w.books();
    const o = (0, proof2_make_deal_js_1.office)(w, await w.party('Customer A'));
    /** Agreed with its deposit, and each section in work. */
    const working = async (name, deposit, ...agreed) => {
        const deal = await o.deal(name, agreed.map((one, at) => ({
            name: `S${String(at)}`,
            agreed: one,
        })));
        await w.edit(proof2_make_contract_js_1.DEAL, deal.id, { deposit_agreed: deposit });
        await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        for (const { id } of deal.sections)
            await o.startByHand(deal.id, id);
        return deal;
    };
    const finish = (id) => w.move(proof2_make_contract_js_1.SECTION, id, 'finish');
    /** What each bill line of these sections says, by its section's name. */
    const lines = async (name) => {
        const said = [];
        for (const { recordId } of await o.all(proof2_make_contract_js_1.BILL))
            for (const { values } of await o.linesOf(proof2_make_contract_js_1.BILL, recordId))
                for (const value of Object.values(values))
                    if (typeof value === 'string' && value.startsWith(`${name} `))
                        said.push(value);
        return said.sort();
    };
    await t.test('1,000.00 is 400.00 and 600.00', async () => {
        const deal = await working('One', '1000', '4000', '6000');
        await finish(deal.sections[0].id);
        await finish(deal.sections[1].id);
        strict_1.default.deepEqual(await lines('One'), [
            'One S0: 100 % of 4,000.00; deposit to take off this bill 400.00',
            'One S1: 100 % of 6,000.00; deposit to take off this bill 600.00',
        ]);
    });
    await t.test('the last one first: the same', async () => {
        const deal = await working('Two', '1000', '4000', '6000');
        await finish(deal.sections[1].id);
        await finish(deal.sections[0].id);
        strict_1.default.deepEqual(await lines('Two'), [
            'Two S0: 100 % of 4,000.00; deposit to take off this bill 400.00',
            'Two S1: 100 % of 6,000.00; deposit to take off this bill 600.00',
        ]);
    });
    await t.test('the last one billed takes the odd cent', async () => {
        const deal = await working('Three', '1000', '3333.33', '3333.33', '3333.34');
        for (const { id } of deal.sections)
            await finish(id);
        strict_1.default.deepEqual((await lines('Three')).map((one) => one.split(' ').at(-1)), ['333.33', '333.33', '333.34']);
    });
    await t.test('one that is only offered takes no part', async () => {
        const deal = await working('Four', '1000', '4000', '6000');
        const offered = await o.section(deal.id, {
            name: 'Four offered',
            agreed: '10000',
        });
        await w.move(proof2_make_contract_js_1.SECTION, offered.id, 'ask');
        for (const { id } of deal.sections)
            await finish(id);
        strict_1.default.deepEqual((await lines('Four')).map((one) => one.split(' ').at(-1)), ['400.00', '600.00']);
    });
    await t.test('billed to 90 %: it keeps its part, the rest is shared', async () => {
        const deal = await working('Five', '1000', '4000', '6000');
        const [a, b] = deal.sections;
        await o.billUpTo(b, '90');
        const late = await o.section(deal.id, {
            name: 'Five late',
            agreed: '2000',
        });
        // An extra: asked, approved, and taken up with its own work order.
        await w.move(proof2_make_contract_js_1.SECTION, late.id, 'ask');
        await w.edit(proof2_make_contract_js_1.SECTION, late.id, { answer: 'Yes' });
        await w.move(proof2_make_contract_js_1.SECTION, late.id, 'approve');
        await w.create(proof2_make_contract_js_1.WORK, { name: 'Late' }, { section: late.id, project: deal.id });
        await w.move(proof2_make_contract_js_1.SECTION, late.id, 'start_the_extra');
        // 400.00 is left for 4,000.00 and 2,000.00: 266.66 and 133.34.
        await finish(a.id);
        await finish(late.id);
        await finish(b.id);
        strict_1.default.deepEqual(await lines('Five'), [
            'Five S0: 100 % of 4,000.00; deposit to take off this bill 266.66',
            'Five S1: 100 % of 6,000.00; deposit to take off this bill 600.00',
            'Five late: 100 % of 2,000.00; deposit to take off this bill 133.34',
        ]);
    });
}));
