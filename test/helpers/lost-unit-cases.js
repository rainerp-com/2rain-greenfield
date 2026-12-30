"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOST_AHEAD_CASES = exports.LOST_HELPER_CASES = exports.LOST_DATES_CASES = exports.LOST_BARE_CASES = exports.LOST_CASES = void 0;
/**
 * LOST-UNIT-1B: what the owner was promised of “Report lost”, case by case, on
 * a company of `lost-unit-world.ts`. By hand: a hire that went out ten days ago
 * at 09:00 and was lost three days ago lasted seven days and fifteen hours: one
 * week, 400.00, and a started day, 100.00. The delivery is 25.00, the unit
 * costs 11,300.00 to replace and stands at 9,400.00 in the books.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const step_actions_js_1 = require("../../packages/runtime/src/step-actions.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const lost_unit_world_js_1 = require("./lost-unit-world.js");
const ids = (rows) => new Set(rows.map(({ id }) => id));
/** What invoices charge beside a delivery, 25.00, and a unit, 11,300.00. */
const rentOf = (bills) => bills
    .flatMap(({ lines }) => lines.map(({ amount }) => Number(amount)))
    .filter((amount) => amount !== 25 && amount !== 11300)
    .reduce((sum, amount) => sum + amount, 0);
/** Refused, and nothing at all happened. */
async function refused(w, operation, rental, words, given) {
    const [entries, stock, bills] = [
        (await w.journal()).length,
        await w.stock(),
        await w.bills(),
    ];
    const before = await w.state(three_in_one_setup_js_1.TYPES.rental, rental);
    const reviewed = await w.review(operation, rental, given);
    strict_1.default.equal(reviewed.grant, undefined, w.said(reviewed));
    strict_1.default.match(w.said(reviewed), words);
    strict_1.default.equal((await w.journal()).length, entries);
    strict_1.default.deepEqual(await w.stock(), stock);
    strict_1.default.deepEqual(await w.bills(), bills);
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.rental, rental), before);
}
exports.LOST_CASES = [
    {
        name: 'every figure before the yes, one invoice, cost out, a later booking named, and all of it back',
        async run(w) {
            const unit = await w.unit('Loader 1');
            const rental = await w.out('Hire 1', unit, 10);
            const later = await w.agreedRental(w.make, 'Later hire', (0, lost_unit_world_js_1.at)(20), (0, lost_unit_world_js_1.at)(25));
            await w.book(later, unit, (0, lost_unit_world_js_1.at)(20), (0, lost_unit_world_js_1.at)(25));
            const stock = await w.stock();
            const known = ids(await w.bills());
            const entries = (await w.journal()).length;
            const reviewed = await w.review(lost_unit_world_js_1.REPORT, rental, w.lostOn(w.day(-3)));
            const said = w.said(reviewed);
            strict_1.default.ok(reviewed.grant, said);
            strict_1.default.match(said, new RegExp(`The booking ends on ${w.day(-3)}, and time is charged until the end of that day, 24:00`, 'u'));
            strict_1.default.match(said, new RegExp(`booked for later: ‹[^›]*${later}›, ${w.day(20)} to ${w.day(25)}`, 'u'));
            strict_1.default.match(said, /CAD -9400\.00/u);
            strict_1.default.match(said, /Total CAD 11825\.00/u);
            strict_1.default.equal((await w.journal()).length, entries, 'nothing yet');
            const key = (0, node_crypto_1.randomUUID)();
            const done = await w.confirm(lost_unit_world_js_1.REPORT, reviewed, key);
            strict_1.default.equal(done.outcome, 'succeeded');
            // The same request again does nothing twice.
            await w.confirm(lost_unit_world_js_1.REPORT, reviewed, key);
            const written = (await w.journal()).slice(entries);
            strict_1.default.deepEqual(written.map(({ day, lines }) => ({ day, lines })), [
                { day: w.day(0), lines: ['1200 C 940000', '5000 D 940000'] },
                { day: w.day(0), lines: ['1100 D 1182500', '4000 C 1182500'] },
            ]);
            const bills = await w.bills(known);
            strict_1.default.equal(bills.length, 1);
            strict_1.default.equal(bills[0].state, 'open');
            strict_1.default.deepEqual(bills[0].lines.map(({ amount }) => Number(amount)), [11300, 500, 25]);
            strict_1.default.deepEqual(await w.stock(), { ...stock, out: stock.out - 1 });
            strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.rental, rental), 'lost');
            strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'lost');
            strict_1.default.equal((await w.booking(rental)).state, 'returned');
            // The later booking keeps its unit, its hours and its stage, marked.
            strict_1.default.equal((await w.booking(later)).state, 'confirmed');
            strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.rental, later), 'agreed');
            strict_1.default.deepEqual(await w.marked(later), [unit]);
            strict_1.default.deepEqual(await w.marked(rental), []);
            const undone = await w.undo(rental);
            strict_1.default.match(w.said(undone), /is made void, dated today/u);
            const all = (await w.journal()).slice(entries);
            strict_1.default.deepEqual(all.slice(2).map(({ day, lines }) => ({ day, lines })), [
                { day: w.day(0), lines: ['1100 C 1182500', '4000 D 1182500'] },
                { day: w.day(0), lines: ['1200 D 940000', '5000 C 940000'] },
            ]);
            strict_1.default.deepEqual(await w.stock(), stock);
            strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.rental, rental), 'agreed');
            strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available');
            strict_1.default.equal((await w.booking(rental)).state, 'inUse');
            const after = await w.bills(known);
            strict_1.default.deepEqual(after.map(({ number, state }) => ({ number, state })), [{ number: bills[0].number, state: 'void' }]);
            strict_1.default.deepEqual(await w.marked(later), []);
            // Reported again for another day: the time is charged once, by that day.
            const again = ids(await w.bills());
            await w.report(rental, w.day(-9));
            strict_1.default.deepEqual((await w.bills(again)).map(({ lines }) => lines.map(({ amount }) => Number(amount))), [[11300, 200, 25]]);
            await w.undo(rental);
            // And it can come back as if nothing had been.
            await w.moveUnit(rental, 'return');
            strict_1.default.deepEqual(await w.stock(), {
                home: stock.home + 1,
                out: stock.out - 1,
            });
        },
    },
    {
        name: 'no replacement price is refused with what to fill in; 0.00 is a price',
        async run(w) {
            const unit = await w.unit('Loader 2', null);
            const rental = await w.out('Hire 2', unit, 10);
            await refused(w, lost_unit_world_js_1.REPORT, rental, /has no Replacement price\. Fill it in on that record/u, w.lostOn(w.day(-3)));
            await w.world.invoke(`${three_in_one_setup_js_1.TYPES.unit}_update`, {
                recordId: unit,
                expectedRevision: await w.revision(three_in_one_setup_js_1.TYPES.unit, unit),
                patch: { [`northstar.app:field.${three_in_one_setup_js_1.TYPES.unit}_replacement_price`]: '0' },
            });
            const known = ids(await w.bills());
            const stock = await w.stock();
            const entries = (await w.journal()).length;
            const key = (0, node_crypto_1.randomUUID)();
            const reviewed = await w.report(rental, w.day(-3), key);
            // Asked again, it says the same and does nothing.
            strict_1.default.equal((await w.confirm(lost_unit_world_js_1.REPORT, reviewed, key)).outcome, 'succeeded');
            const [bill, ...others] = await w.bills(known);
            strict_1.default.deepEqual(others, []);
            strict_1.default.equal(Number(bill.total), 525);
            // LOST-UNIT-2: what was read stands on the invoice too.
            strict_1.default.match(w.said(reviewed), /› is charged at 0\.00/u);
            strict_1.default.deepEqual(bill.lines.map(({ amount }) => Number(amount)), [500, 25, 0]);
            strict_1.default.equal(bill.state, 'open');
            strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'lost');
            // That invoice is the undo's too, though no line of the loss is on it:
            // money used on it is named, and it is made void with the rest.
            const paid = await w.pay(bill.id, '100');
            await refused(w, lost_unit_world_js_1.UNDO, rental, new RegExp(`Invoice ${bill.number} cannot be made void: ${paid.number} is used on it`, 'u'));
            await paid.release();
            await w.undo(rental);
            strict_1.default.equal((await w.bills(known))[0].state, 'void');
            strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available');
            strict_1.default.deepEqual(await w.stock(), stock);
            const all = (await w.journal()).slice(entries).map(({ lines }) => lines);
            strict_1.default.deepEqual(all.slice(0, 2), [
                ['1200 C 940000', '5000 D 940000'],
                ['1100 D 52500', '4000 C 52500'],
            ]);
            strict_1.default.deepEqual(all.slice(-2), [
                ['1100 C 52500', '4000 D 52500'],
                ['1200 D 940000', '5000 C 940000'],
            ]);
        },
    },
    {
        name: 'a day to come, one before it went out and no day at all are refused in words',
        async run(w) {
            const rental = await w.out('Hire 3', await w.unit('Loader 3'), 6);
            for (const [day, words] of [
                [w.day(1), /is still to come/u],
                [w.day(-7), new RegExp(`It went out on ${w.day(-6)}`, 'u')],
                ['', /Enter Lost on/u],
            ])
                await refused(w, lost_unit_world_js_1.REPORT, rental, words, day ? w.lostOn(day) : {});
            // Lost on the day it went out, and lost today.
            const reviewed = await w.review(lost_unit_world_js_1.REPORT, rental, w.lostOn(w.day(-6)));
            strict_1.default.match(w.said(reviewed), /Total CAD 11425\.00/u);
            await w.report(rental, w.day(0));
        },
    },
    {
        name: 'lost today: a minute that passes between reading and the yes changes nothing',
        async run(w) {
            const rental = await w.out('Hire 12', await w.unit('Loader 12'), 10);
            const known = ids(await w.bills());
            const reviewed = await w.review(lost_unit_world_js_1.REPORT, rental, w.lostOn(w.day(0)));
            strict_1.default.ok(reviewed.grant, w.said(reviewed));
            strict_1.default.match(w.said(reviewed), /time is charged until \d\d:\d\d of that day, now/u);
            const total = /Total CAD ([0-9]+[.][0-9]{2})/u.exec(w.said(reviewed))[1];
            await w.daysBack(-70 / 86_400, async () => {
                const done = await w.confirm(lost_unit_world_js_1.REPORT, reviewed);
                strict_1.default.equal(done.outcome, 'succeeded');
            });
            strict_1.default.equal(Number((await w.bills(known))[0].total), Number(total));
        },
    },
    {
        name: 'an ended hire takes no Return and no second report; its rent is not billed again',
        async run(w) {
            const rental = await w.out('Hire 4', await w.unit('Loader 4'), 10);
            await w.report(rental, w.day(-3));
            const known = ids(await w.bills());
            const { id, revision } = await w.booking(rental);
            await strict_1.default.rejects(w.press(rental, 'return', {
                bookingId: id,
                bookingRevision: revision,
                reason: null,
            }));
            await w.generate(rental);
            strict_1.default.deepEqual(await w.bills(known), []);
        },
    },
    {
        name: 'a payment used on the invoice stops the undo by name, and lets go of it',
        async run(w) {
            const rental = await w.out('Hire 5', await w.unit('Loader 5'), 10);
            const known = ids(await w.bills());
            await w.report(rental, w.day(-3));
            const [bill] = await w.bills(known);
            const paid = await w.pay(bill.id, '100');
            await refused(w, lost_unit_world_js_1.UNDO, rental, new RegExp(`Invoice ${bill.number} cannot be made void: ${paid.number} is used on it`, 'u'));
            await paid.release();
            await w.undo(rental);
        },
    },
    {
        name: 'a credit of the rent stops the undo by name, also on an earlier invoice',
        async run(w) {
            const rental = await w.out('Hire 6', await w.unit('Loader 6'), 10);
            const known = ids(await w.bills());
            await w.report(rental, w.day(-3));
            const [bill] = await w.bills(known);
            const rent = bill.lines.find(({ amount }) => Number(amount) === 500);
            const credit = await w.credit(bill.id, rent.id, '100');
            const number = await w.numberOf(three_in_one_setup_js_1.TYPES.credit, credit);
            await refused(w, lost_unit_world_js_1.UNDO, rental, new RegExp(`Invoice ${bill.number} cannot be made void: credit ${number} takes back CAD 100[.]00 of [^.]*20[0-9]{2}[.]`, 'u'));
        },
    },
    {
        name: 'a closed day is refused in words, for the report and for the undo',
        async run(w) {
            const rental = await w.out('Hire 7', await w.unit('Loader 7'), 10);
            await w.closed(w.day(0));
            await refused(w, lost_unit_world_js_1.REPORT, rental, /closed/iu, w.lostOn(w.day(-3)));
            await w.closed(null);
            await w.report(rental, w.day(-3));
            await w.closed(w.day(0));
            await refused(w, lost_unit_world_js_1.UNDO, rental, /closed/iu);
            await w.closed(null);
            await w.undo(rental);
        },
    },
    {
        name: 'two people press at the same moment: one loss, one invoice',
        async run(w) {
            const rental = await w.out('Hire 8', await w.unit('Loader 8'), 10);
            const known = ids(await w.bills());
            const [one, two] = [
                await w.review(lost_unit_world_js_1.REPORT, rental, w.lostOn(w.day(-3))),
                await w.review(lost_unit_world_js_1.REPORT, rental, w.lostOn(w.day(-4))),
            ];
            const pressed = await Promise.allSettled([
                w.confirm(lost_unit_world_js_1.REPORT, one),
                w.confirm(lost_unit_world_js_1.REPORT, two),
            ]);
            strict_1.default.equal(pressed.filter(({ status }) => status === 'fulfilled').length, 1, JSON.stringify(pressed).slice(0, 900));
            strict_1.default.equal((await w.bills(known)).length, 1);
        },
    },
    {
        name: 'a price in another currency than the hire is refused in words',
        async run(w) {
            const dollars = await w.out('Hire 10', await w.unit('Loader 10'), 10, 5, 'USD');
            await refused(w, lost_unit_world_js_1.REPORT, dollars, /is in CAD and this record is in USD/u, w.lostOn(w.day(-3)));
        },
    },
    {
        name: 'who may not take stock out is refused, told so, and never told the cost',
        async run(w) {
            const rental = await w.out('Hire 11', await w.unit('Loader 11'), 10);
            await w.without(`${three_in_one_setup_js_1.TYPES.rental}_lines_stock_slip_take`, async () => {
                const reviewed = await w.review(lost_unit_world_js_1.REPORT, rental, w.lostOn(w.day(-3)));
                strict_1.default.equal(reviewed.grant, undefined);
                strict_1.default.match(w.said(reviewed), /^permission: /mu);
                strict_1.default.doesNotMatch(JSON.stringify(reviewed), /9400/u);
            });
            await w.report(rental, w.day(-3));
            // Nor does the undo leave out a part that its person may not do.
            for (const right of [
                `${three_in_one_setup_js_1.TYPES.rental}_lines_stock_return_put_back`,
                `${three_in_one_setup_js_1.TYPES.invoice}_action_void`,
            ])
                await w.without(right, async () => {
                    const reviewed = await w.review(lost_unit_world_js_1.UNDO, rental);
                    strict_1.default.equal(reviewed.grant, undefined, w.said(reviewed));
                    strict_1.default.match(w.said(reviewed), /^permission: /mu);
                    strict_1.default.doesNotMatch(JSON.stringify(reviewed), /9400/u);
                    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.rental, rental), 'lost');
                });
            await w.undo(rental);
            // Nor for a person who works in another company than the hire's.
            const elsewhere = await w
                .review(lost_unit_world_js_1.REPORT, rental, w.lostOn(w.day(-3)), 'manager', (0, node_crypto_1.randomUUID)())
                .catch((error) => error);
            strict_1.default.ok(elsewhere instanceof Error || !elsewhere.grant);
        },
    },
];
/** On `LOST_BARE_STEPS`: no stock moves at a hand-over, none is in the books,
 * and the time is billed every seven days, until the agreed end. */
exports.LOST_BARE_CASES = [
    {
        name: 'a unit that is not in stock takes none out; one that is leaves from where it is kept, without an entry',
        async run(w) {
            const none = await w.newItem();
            const unit = await w.unit('Loader 1', '700', { stock_item: none });
            const rental = await w.out('Hire 1', unit, 10);
            const known = ids(await w.bills());
            const entries = (await w.journal()).length;
            const reviewed = await w.report(rental, w.day(-3));
            strict_1.default.match(w.said(reviewed), /is not in stock, so nothing is taken/u);
            // Fourteen days at least, by the price rule: told, and not charged.
            strict_1.default.match(w.said(reviewed), /lost before a minimum of its price rule was reached, so that minimum is not charged/u);
            const [bill] = await w.bills(known);
            // Seven days, a started one and the delivery, whatever was agreed.
            strict_1.default.equal(Number(bill.total), 700 + 400 + 100 + 25);
            strict_1.default.equal((await w.journal()).length, entries + 1);
            await w.undo(rental);
            strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available');
            const kept = await w.unit('Loader 2');
            const second = await w.out('Hire 2', kept, 10);
            const stock = await w.stock();
            const before = (await w.journal()).length;
            await w.report(second, w.day(-3));
            strict_1.default.deepEqual(await w.stock(), { ...stock, home: stock.home - 1 });
            strict_1.default.equal((await w.journal()).length, before + 1, 'the invoice alone');
            await w.undo(second);
            strict_1.default.deepEqual(await w.stock(), stock);
        },
    },
    {
        name: 'rent billed past the loss is named with its invoice and amount, never netted; its credit stops the undo',
        async run(w) {
            const rental = await w.out('Hire 3', await w.unit('Loader 3'), 10);
            const known = ids(await w.bills());
            // By hand each press drafts one period: the delivery, then the week.
            await w.generate(rental);
            await w.generate(rental);
            const early = (await w.bills(known)).find(({ lines }) => Number(lines[0].amount) === 400);
            strict_1.default.ok(early, 'a week is due');
            await w.date(early.id);
            await w.post(three_in_one_setup_js_1.TYPES.invoice, early.id);
            const number = await w.numberOf(three_in_one_setup_js_1.TYPES.invoice, early.id);
            // Out for two days and fifteen hours: three days, 300.00, not 400.00.
            const reviewed = await w.review(lost_unit_world_js_1.REPORT, rental, w.lostOn(w.day(-8)));
            const said = w.said(reviewed);
            strict_1.default.ok(reviewed.grant, said);
            // LOST-UNIT-2: which invoice, which days, how much; never a choice.
            strict_1.default.match(said, new RegExp(`That is CAD 100[.]00 too much: ${number}, [^;.]*20[0-9]{2}, 100[.]00 too much[.] For it, give a credit for CAD 100[.]00 on ${number}[.]`, 'u'));
            await w.confirm(lost_unit_world_js_1.REPORT, reviewed);
            // Every charge stands once, and nothing is taken off by itself.
            strict_1.default.deepEqual((await w.bills(known))
                .flatMap(({ lines }) => lines.map(({ amount }) => Number(amount)))
                .sort((a, b) => a - b), [25, 400, 11300]);
            const rent = (await w.bills()).find(({ id }) => id === early.id)
                .lines[0];
            const credit = await w.credit(early.id, rent.id, '100');
            const named = await w.numberOf(three_in_one_setup_js_1.TYPES.credit, credit);
            await refused(w, lost_unit_world_js_1.UNDO, rental, new RegExp(`credit ${named} gave back CAD 100[.]00 of invoice ${number}, [^.]*20[0-9]{2}[.] .* Void credit ${named} first`, 'u'));
        },
    },
    {
        name: 'rent on a draft is billed once',
        async run(w) {
            const rental = await w.out('Hire 4', await w.unit('Loader 4'), 10);
            const known = ids(await w.bills());
            await w.generate(rental);
            await w.report(rental, w.day(-3));
            const bills = await w.bills(known);
            strict_1.default.deepEqual(bills
                .flatMap(({ lines }) => lines.map(({ amount }) => Number(amount)))
                .sort((a, b) => a - b), [25, 100, 400, 11300]);
        },
    },
    {
        name: 'rent on a draft that a person edited is billed once, and the draft stays theirs',
        async run(w) {
            const rental = await w.out('Hire 14', await w.unit('Loader 14'), 10);
            const known = ids(await w.bills());
            await w.generate(rental);
            await w.generate(rental);
            const drafts = await w.bills(known);
            const week = drafts.find(({ lines }) => lines.some(({ amount }) => Number(amount) === 400));
            await w.date(week.id);
            await w.world.create(`${three_in_one_setup_js_1.TYPES.invoice}_lines`, { line_number: '90', amount: '15' }, { parent: week.id });
            await w.report(rental, w.day(-3));
            strict_1.default.deepEqual((await w.bills(known))
                .flatMap(({ lines }) => lines.map(({ amount }) => Number(amount)))
                .sort((a, b) => a - b), [15, 25, 100, 400, 11300]);
        },
    },
    {
        name: 'an undo refuses when the press did more than the steps of today',
        async run(w) {
            const rental = await w.out('Hire 16', await w.unit('Loader 16'), 10);
            const key = (0, node_crypto_1.randomUUID)();
            await w.report(rental, w.day(-3), key);
            // FIXTURE: as if the owner had changed the steps since: the press is of a
            // release whose list ended with a step that today's does not have.
            const client = await w.admin.connect();
            const older = (0, node_crypto_1.randomUUID)();
            const copied = (table, more = '') => `INSERT INTO platform.${table} SELECT (jsonb_populate_record(l,to_jsonb(l)||jsonb_build_object('release_id',$2::text)${more})).*
           FROM platform.${table} l WHERE l.release_id=$1`;
            const now = (await client.query('SELECT release_id::text AS id FROM platform.semantic_operation_receipts WHERE idempotency_key=$1', [key])).rows[0].id;
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role=replica');
            const last = `northstar.app:linkedstep.${three_in_one_setup_js_1.TYPES.rental}_report_lost.7`;
            const then = `${last}_then`;
            const made = await client.query(`INSERT INTO platform.release_artifact_blobs SELECT (jsonb_populate_record(b,to_jsonb(b)||jsonb_build_object('content_hash',n.hash,'canonical_bytes',n.bytes::text,'byte_length',octet_length(n.bytes)))).*
           FROM platform.tenant_release_chunk_links c JOIN platform.release_artifact_blobs b ON b.content_hash=c.chunk_hash AND b.artifact_kind='projectionChunk'
           JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
           CROSS JOIN LATERAL (SELECT convert_to(replace(convert_from(b.canonical_bytes,'UTF8'),$2::text,$3::text),'UTF8') AS bytes) x
           CROSS JOIN LATERAL (SELECT x.bytes,encode(sha256(x.bytes),'hex') AS hash) n
          WHERE c.release_id=$1 AND p.projection_family_id='northstar.compiler:projection-family.operation-catalog' RETURNING content_hash AS hash`, [now, `"${last}"`, `"${then}"`]);
            strict_1.default.equal(made.rows.length, 1);
            await client.query(copied('tenant_release_projection_links'), [
                now,
                older,
            ]);
            await client.query(copied('tenant_release_chunk_links', "||jsonb_build_object('chunk_hash',$3::text)"), [now, older, made.rows[0].hash]);
            for (const table of [
                'semantic_operation_receipts',
                'trust_business_change_documents',
            ])
                await client.query(`UPDATE platform.${table} SET release_id=$2 WHERE action_id=$3 AND change_document_id=
             (SELECT change_document_id FROM platform.semantic_operation_receipts WHERE idempotency_key=$1)`, [key, older, lost_unit_world_js_1.REPORT]);
            const { rowCount } = await client.query('UPDATE platform.semantic_operation_receipts SET idempotency_key=$2 WHERE idempotency_key=$1', [(0, step_actions_js_1.stepRequestKey)(key, last), (0, step_actions_js_1.stepRequestKey)(key, then)]);
            strict_1.default.equal(rowCount, 1);
            await client.query('COMMIT');
            client.release();
            await refused(w, lost_unit_world_js_1.UNDO, rental, /changed in Customize since it was/u);
        },
    },
    {
        name: 'an exchanged unit: a day before that one went out is refused',
        async run(w) {
            const [first, second] = [
                await w.unit('Loader 5'),
                await w.unit('Loader 6'),
            ];
            const rental = await w.out('Hire 5', first, 10);
            await w.exchange(rental, second, 5);
            await refused(w, lost_unit_world_js_1.REPORT, rental, new RegExp(`It went out on ${w.day(-5)}`, 'u'), w.lostOn(w.day(-7)));
            await w.report(rental, w.day(-3));
            strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, first), 'available');
            strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, second), 'lost');
            await w.undo(rental);
            strict_1.default.equal((await w.booking(rental)).state, 'inUse');
        },
    },
    {
        name: 'an exchanged unit: what is billed past the loss is named with its amount',
        async run(w) {
            const rental = await w.out('Hire 17', await w.unit('Loader 17'), 10);
            await w.exchange(rental, await w.unit('Loader 18'), 9);
            const known = ids(await w.bills());
            await w.generate(rental);
            await w.generate(rental);
            const week = (await w.bills(known)).find(({ lines }) => lines.some(({ amount }) => Number(amount) === 400));
            await w.date(week.id);
            await w.post(three_in_one_setup_js_1.TYPES.invoice, week.id);
            const number = await w.numberOf(three_in_one_setup_js_1.TYPES.invoice, week.id);
            const said = w.said(await w.report(rental, w.day(-8)));
            strict_1.default.match(said, new RegExp(number, 'u'));
            strict_1.default.match(said, /That is CAD 100\.00 too much/u);
        },
    },
    {
        name: 'a unit in stock whose cost is not fully known is refused, with what is missing',
        async run(w) {
            const unit = await w.unit('Loader 9', '11300', {
                stock_item: w.uncosted,
            });
            const rental = await w.out('Hire 9', unit, 10);
            await refused(w, lost_unit_world_js_1.REPORT, rental, /The cost of .* in stock is not fully known .* Enter the missing cost/u, w.lostOn(w.day(-3)));
        },
    },
    {
        name: 'a booking that began after the loss and before the press counts as a later one',
        async run(w) {
            const unit = await w.unit('Loader 12');
            // Agreed until five days ago, and still out.
            const next = await w.agreedRental(w.make, 'Next hire', (0, lost_unit_world_js_1.at)(-2), (0, lost_unit_world_js_1.at)(4));
            const rental = await w.out('Hire 12', unit, 10, -5, 'CAD', {
                rental: next,
                from: -2,
                until: 4,
            });
            const reviewed = await w.report(rental, w.day(-3));
            strict_1.default.match(w.said(reviewed), new RegExp(`booked for later: ‹[^›]*${next}›, ${w.day(-2)}`, 'u'));
            strict_1.default.deepEqual(await w.marked(next), [unit]);
            // It stood there before the report and relies on nothing of it.
            await w.undo(rental);
            strict_1.default.equal((await w.booking(rental)).state, 'inUse');
            strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available');
            strict_1.default.deepEqual(await w.marked(next), []);
        },
    },
    {
        name: 'a booking that is over and may still be written down as gone out is named and marked',
        async run(w) {
            const unit = await w.unit('Loader 15');
            const next = await w.agreedRental(w.make, 'Missed hire', (0, lost_unit_world_js_1.at)(-2), (0, lost_unit_world_js_1.at)(-1));
            const rental = await w.out('Hire 15', unit, 10, -5, 'CAD', {
                rental: next,
                from: -2,
                until: -1,
            });
            const reviewed = await w.report(rental, w.day(-3));
            strict_1.default.match(w.said(reviewed), new RegExp(`booked for later: ‹[^›]*${next}›, ${w.day(-2)}`, 'u'));
            strict_1.default.deepEqual(await w.marked(next), [unit]);
            await w.undo(rental);
        },
    },
];
/** On `LOST_DATES_STEPS`: the time is billed by the order's own dates. */
exports.LOST_DATES_CASES = [
    {
        name: 'by the dates of the order: the time stops with the loss',
        async run(w) {
            const rental = await w.out('Hire 1', await w.unit('Loader 1'), 10);
            const known = ids(await w.bills());
            const reviewed = await w.report(rental, w.day(-3));
            strict_1.default.doesNotMatch(w.said(reviewed), /goes on with it/u);
            strict_1.default.deepEqual((await w.bills(known))
                .flatMap(({ lines }) => lines.map(({ amount }) => Number(amount)))
                .sort((a, b) => a - b), [25, 100, 700, 11300]);
            const later = ids(await w.bills());
            await w.generate(rental);
            strict_1.default.deepEqual(await w.bills(later), []);
        },
    },
    {
        name: 'by the dates of the order: what was billed past the loss is named, and the report goes on',
        async run(w) {
            const rental = await w.out('Hire 2', await w.unit('Loader 2'), 10);
            const known = ids(await w.bills());
            await w.generate(rental);
            await w.generate(rental);
            const early = (await w.bills(known)).find(({ lines }) => lines.some(({ amount }) => Number(amount) === 700));
            await w.date(early.id);
            await w.post(three_in_one_setup_js_1.TYPES.invoice, early.id);
            const number = await w.numberOf(three_in_one_setup_js_1.TYPES.invoice, early.id);
            const reviewed = await w.review(lost_unit_world_js_1.REPORT, rental, w.lostOn(w.day(-8)));
            const said = w.said(reviewed);
            strict_1.default.ok(reviewed.grant, said);
            strict_1.default.match(said, new RegExp(number, 'u'));
            // Out for two days and fifteen hours: three days, 300.00, not 700.00.
            strict_1.default.match(said, /That is CAD 400\.00 too much/u);
            await w.confirm(lost_unit_world_js_1.REPORT, reviewed);
            strict_1.default.deepEqual((await w.bills(known))
                .flatMap(({ lines }) => lines.map(({ amount }) => Number(amount)))
                .sort((a, b) => a - b), [25, 700, 11300]);
        },
    },
    {
        name: 'one of two units is lost: the time by the dates of the order goes on, and the page says so',
        async run(w) {
            const rental = await w.out('Hire 3', await w.unit('Loader 3'), 10);
            await w.spare(rental, await w.unit('Loader 4'), (0, lost_unit_world_js_1.at)(1), (0, lost_unit_world_js_1.at)(5));
            const known = ids(await w.bills());
            const reviewed = await w.report(rental, w.day(-8));
            strict_1.default.match(w.said(reviewed), /goes on with it/u);
            // The first week is whole: it is not cut at the third day.
            strict_1.default.deepEqual((await w.bills(known))
                .flatMap(({ lines }) => lines.map(({ amount }) => Number(amount)))
                .sort((a, b) => a - b), [25, 700, 11300]);
            await w.undo(rental);
        },
    },
    {
        name: 'an order that was over by its dates before the loss is owed as agreed',
        async run(w) {
            const rental = await w.out('Hire 5', await w.unit('Loader 5'), 10, -6);
            const known = ids(await w.bills());
            await w.report(rental, w.day(-3));
            strict_1.default.equal(rentOf(await w.bills(known)), 400);
        },
    },
    ...[
        ['before the loss', -9, 500],
        ['after the loss', -4, 800],
    ].map(([when, back, rent]) => ({
        name: `the other unit came back ${when}: the time by the dates of the order ends with the last of both`,
        async run(w) {
            // Agreed for ten days at 100.00, twelve days ago; lost on the fifth.
            const starts = (0, lost_unit_world_js_1.at)(-12, '00:00');
            const rental = await w.agreedRental(w.make, `Hire back ${when}`, starts, (0, lost_unit_world_js_1.at)(-2, '00:00'));
            const [first, second] = [
                await w.unit(`Loader ${when}`),
                await w.unit(`Spare ${when}`),
            ];
            const move = await w.daysBack(13, async () => {
                await w.book(rental, first, starts, (0, lost_unit_world_js_1.at)(-2, '00:00'));
                return w.spare(rental, second, starts, (0, lost_unit_world_js_1.at)(-2, '00:00'));
            });
            await w.moveUnit(rental, 'start', await w.instant(starts));
            await move('start', starts);
            await move('return', (0, lost_unit_world_js_1.at)(back, '00:00'));
            const known = ids(await w.bills());
            const reviewed = await w.report(rental, w.day(-8));
            strict_1.default.doesNotMatch(w.said(reviewed), /goes on with it/u);
            if (rent > 500)
                strict_1.default.match(w.said(reviewed), new RegExp(`came back on ${w.day(back)}`, 'u'));
            strict_1.default.equal(rentOf(await w.bills(known)), rent);
            await w.undo(rental);
        },
    })),
];
/** LOST-UNIT-2: one that nobody hands over is over with its hours, whatever the
 * engine calls it then: eight days at 100.00, not the five until the loss. */
exports.LOST_HELPER_CASES = [
    {
        name: 'a booking nobody hands over counts until its end, also once it is called completed',
        async run(w) {
            const [starts, over] = [(0, lost_unit_world_js_1.at)(-12, '00:00'), (0, lost_unit_world_js_1.at)(-4, '00:00')];
            const rental = await w.agreedRental(w.make, 'Hire with a helper', starts, (0, lost_unit_world_js_1.at)(-2, '00:00'));
            const [first, helper] = [await w.unit('Loader H'), await w.unit('Hand')];
            await w.daysBack(13, async () => {
                await w.book(rental, first, starts, (0, lost_unit_world_js_1.at)(-2, '00:00'));
                await w.spare(rental, helper, starts, over, 'helper');
            });
            await w.moveUnit(rental, 'start', await w.instant(starts));
            const total = async () => {
                const reviewed = await w.review(lost_unit_world_js_1.REPORT, rental, w.lostOn(w.day(-8)));
                strict_1.default.ok(reviewed.grant, w.said(reviewed));
                strict_1.default.match(w.said(reviewed), new RegExp(`is charged until then|came back on ${w.day(-4)}`, 'u'));
                return /Total CAD ([0-9]+[.][0-9]{2})/u.exec(w.said(reviewed))[1];
            };
            // 800.00, the delivery and the unit; the same before and after.
            strict_1.default.equal((await w.booking(rental, 'helper')).state, 'confirmed');
            strict_1.default.equal(await total(), '12125.00');
            await w.admin.query(`SELECT north_star_internal.booking_finalize_due(f,north_star_internal.booking_now())
           FROM platform.booking_commitments f WHERE f.booking_id=$1`, [(await w.booking(rental, 'helper')).id]);
            strict_1.default.equal((await w.booking(rental, 'helper')).state, 'completed');
            strict_1.default.equal(await total(), '12125.00');
            const known = ids(await w.bills());
            await w.report(rental, w.day(-8));
            strict_1.default.equal(rentOf(await w.bills(known)), 800);
        },
    },
];
/** On `LOST_AHEAD_STEPS`: 900.00 for thirty days, billed in advance. */
exports.LOST_AHEAD_CASES = [
    {
        name: 'rent billed in advance: lost on day ten, 300.00 is owed',
        async run(w) {
            const rental = await w.out('Hire 1', await w.unit('Loader 1'), 10, 20, 'CAD', undefined, '00:00');
            const known = ids(await w.bills());
            await w.report(rental, w.day(-1));
            // Within a cent an hour, where the clocks change in those thirty days.
            strict_1.default.ok(Math.abs(rentOf(await w.bills(known)) - 300) < 1);
            await w.undo(rental);
        },
    },
    {
        name: 'rent billed in advance and invoiced: the 600.00 past the loss is named, and nothing is netted',
        async run(w) {
            const rental = await w.out('Hire 2', await w.unit('Loader 2'), 29, 1, 'CAD', undefined, '00:00');
            const known = ids(await w.bills());
            await w.generate(rental);
            const [ahead] = await w.bills(known);
            strict_1.default.equal(rentOf([ahead]), 900);
            await w.date(ahead.id);
            await w.post(three_in_one_setup_js_1.TYPES.invoice, ahead.id);
            const number = await w.numberOf(three_in_one_setup_js_1.TYPES.invoice, ahead.id);
            const reviewed = await w.review(lost_unit_world_js_1.REPORT, rental, w.lostOn(w.day(-20)));
            const said = w.said(reviewed);
            strict_1.default.ok(reviewed.grant, said);
            strict_1.default.match(said, new RegExp(number, 'u'));
            strict_1.default.match(said, /That is CAD (?:600\.\d\d|599\.\d\d) too much/u);
            await w.confirm(lost_unit_world_js_1.REPORT, reviewed);
            strict_1.default.equal(rentOf(await w.bills(known)), 900);
            await w.undo(rental);
        },
    },
];
