"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-784 (estimate 200 s)
/**
 * BATCH-279: STAGE-BILLS-1 with LINES-FOLLOW-1. A repair of 5 hoses at 20.00,
 * 3 of them taken, and a seal in words alone, for 90.00 agreed in all. While
 * that total stands for them, no line of the repair is lowered, put back,
 * removed or given its item; an extra on top still is, and so is every line
 * once the total is taken off. Repairs are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bill_rules_draft_js_1 = require("../../packages/customization/src/bill-rules-draft.js");
const lines_follow_designs_js_1 = require("../helpers/lines-follow-designs.js");
const lines_follow_world_js_1 = require("../helpers/lines-follow-world.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const postgres_js_1 = require("../helpers/postgres.js");
const LINES = `${part_for_record_designs_js_1.JOB}_lines`;
const kind = (label) => `${part_for_record_designs_js_1.ns}option.${LINES}_kind_${label}`;
/** Repairs billed by the amount of their lines, with a choice that says what a
 * line is. */
function design() {
    const chosen = (0, part_for_record_designs_js_1.changed)((0, lines_follow_designs_js_1.withFollowing)({ billed: true, itemLater: true }), {
        kind: 'addField',
        entity: (0, part_for_record_designs_js_1.entity)(LINES),
        field: {
            label: 'Kind',
            type: 'choice',
            options: ['Agreed total', 'Extra'],
        },
    });
    const buttons = (0, bill_rules_draft_js_1.billRuleButtons)(chosen);
    const button = buttons.find((one) => one.button.includes(`.${part_for_record_designs_js_1.JOB}_`));
    strict_1.default.ok(button);
    return (0, part_for_record_designs_js_1.changed)(chosen, (0, bill_rules_draft_js_1.draftBillRules)(buttons, {
        button: button.button,
        rules: {
            marks: {
                fieldId: (0, part_for_record_designs_js_1.field)(`${LINES}_kind`),
                agreed: [kind('agreed_total')],
                extra: [kind('extra')],
            },
        },
    }));
}
const HELD = /the agreed total of its record stands for it, so it cannot be /u;
(0, node_test_1.default)('BATCH-279: a line an agreed total stands for is held as billed work is', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('batch-279-total-holds', async ({ connection, pool }) => {
        const w = await (0, lines_follow_world_js_1.linesFollowWorld)(design(), 'batch-279-total-holds', connection, pool);
        await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
        const r = w.of(part_for_record_designs_js_1.JOB);
        try {
            const [hose, ring] = [await w.item('HOSE'), await w.item('RING')];
            await w.shelve(hose, '20');
            await w.shelve(ring, '20');
            const a = await r.open('Agreed', [
                [hose, '5'],
                [ring, '4'],
            ], w.main, '20');
            const [line, extra] = a.lines;
            await r.take(a.recordId, { [line]: '3', [extra]: '2' });
            const seal = await r.describe(a.recordId, 'Seal', '1', '3', '40');
            const total = await r.describe(a.recordId, 'All', '1', '4', '90');
            w.succeeded(await r.save(extra, { kind: kind('extra') }));
            w.succeeded(await r.save(total, { kind: kind('agreed_total') }));
            const lowered = await (0, lines_follow_world_js_1.refusal)(r.save(line, { needed: '4' }));
            strict_1.default.match(lowered, HELD);
            strict_1.default.match(lowered, /lowered to 4/u);
            // Below what was taken: the page asks nothing back, it says why.
            strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.ask(line, '2')), HELD);
            strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.remove(line)), /removed/u);
            const chosen = await (0, lines_follow_world_js_1.refusal)(r.choose(seal, ring));
            strict_1.default.match(chosen, HELD);
            strict_1.default.match(chosen, /given another item/u);
            strict_1.default.equal(await r.needs(line), 5);
            strict_1.default.deepEqual(await w.shelf(hose), {
                here: 17,
                held: 2,
                free: 15,
            });
            // An extra comes on top of the total: it is lowered as ever.
            await r.need(extra, '3');
            strict_1.default.deepEqual(await w.shelf(ring), {
                here: 18,
                held: 1,
                free: 17,
            });
            // The total is taken off: every line is free again.
            w.succeeded(await r.save(total, { kind: null }));
            await r.need(line, '4');
            strict_1.default.deepEqual(await w.shelf(hose), {
                here: 17,
                held: 1,
                free: 16,
            });
            strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.choose(seal, ring)), /^saved/u);
            // Agreed again, billed and issued: held as before, and nothing of the
            // repair is billed beside that total afterwards.
            w.succeeded(await r.save(total, { kind: kind('agreed_total') }));
            const generate = async () => w.press(`${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.JOB}_repair_bill_generate`, {
                recordId: a.recordId,
                expectedRevision: (await w.world.read(part_for_record_designs_js_1.JOB, a.recordId)).revision,
            });
            w.succeeded(await generate());
            const lines = async () => (await pool.query(`SELECT 1 FROM ${w.table((0, part_for_record_designs_js_1.entity)(`${lines_follow_designs_js_1.REPAIR_BILL}_lines`)).name} WHERE archived_at IS NULL`)).rowCount;
            strict_1.default.equal(await lines(), 2, 'the total and the extra');
            const [bill] = (await pool.query(`SELECT record_id::text AS id FROM ${w.table((0, part_for_record_designs_js_1.entity)(lines_follow_designs_js_1.REPAIR_BILL)).name} WHERE archived_at IS NULL`)).rows;
            w.succeeded(await w.world.invoke(`${lines_follow_designs_js_1.REPAIR_BILL}_update`, {
                recordId: bill.id,
                expectedRevision: (await w.world.read(lines_follow_designs_js_1.REPAIR_BILL, bill.id))
                    .revision,
                patch: { [(0, part_for_record_designs_js_1.field)(`${lines_follow_designs_js_1.REPAIR_BILL}_document_date`)]: (0, part_for_record_designs_js_1.companyDay)() },
            }));
            await w.posted(`${part_for_record_designs_js_1.ns}operation.${lines_follow_designs_js_1.REPAIR_BILL}_action_issue`, bill.id);
            strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.save(line, { needed: '3' })), HELD);
            strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.ask(line, '2')), HELD);
            strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.choose(seal, hose)), HELD);
            await (0, lines_follow_world_js_1.refusal)(generate());
            strict_1.default.equal(await lines(), 2, 'nothing is billed beside the total');
            // Words that a total stands for ask for no item, before the bill and
            // after it: nothing is left to do, and the repair is closed. Beside
            // it an extra in words waits for its item, and is named.
            const words = async (name, also) => {
                const b = await r.open(name, [[ring, '1']], w.main, '20');
                await r.describe(b.recordId, 'Seal, about 40 mm', '1', '2', '40');
                const all = await r.describe(b.recordId, 'All', '1', '3', '90');
                w.succeeded(await r.save(all, { kind: kind('agreed_total') }));
                if (also) {
                    const top = await r.describe(b.recordId, 'Belt', '1', '4', '15');
                    w.succeeded(await r.save(top, { kind: kind('extra') }));
                }
                return b.recordId;
            };
            const asked = (record) => w.runtime.entry.run(w.manager, async (view) => {
                const button = view.projections.surface.payload.documentGenerations.find(({ operationId }) => operationId.endsWith(`${part_for_record_designs_js_1.JOB}_repair_bill_generate`));
                return {
                    bill: await w.runtime.unbilledLines.lines(view, w.scope[2], button, record),
                    page: await w.runtime.orderedFor.withoutItem(view, w.scope[2], { entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), recordId: record }),
                };
            });
            const billed = async (record) => JSON.stringify(await w.press(`${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.JOB}_repair_bill_generate`, {
                recordId: record,
                expectedRevision: (await w.world.read(part_for_record_designs_js_1.JOB, record)).revision,
            }));
            const alone = await words('Alone', false);
            strict_1.default.deepEqual((await asked(alone)).page, []);
            strict_1.default.doesNotMatch(await billed(alone), /choose its item/iu);
            strict_1.default.equal(await lines(), 3, 'the 90.00 alone');
            strict_1.default.deepEqual(await asked(alone), {
                bill: { status: 'none' },
                page: [],
            });
            await w.move(part_for_record_designs_js_1.JOB, alone, 'close');
            const beside = await words('Beside', true);
            strict_1.default.match(await billed(beside), /Belt/u);
            strict_1.default.equal(await lines(), 4, 'the 90.00 alone again');
            const left = await asked(beside);
            strict_1.default.match(JSON.stringify(left.bill), /Belt/u);
            strict_1.default.doesNotMatch(JSON.stringify(left), /Seal/u);
            strict_1.default.deepEqual(left.page, ["Line 4 'Belt'"]);
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
