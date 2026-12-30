"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PAIR_CASES = exports.FOLLOWED_CASES = exports.storageOf = exports.CROSSING_CASES = exports.ends = exports.holdCompany = void 0;
/**
 * LOST-SAYS-1, part 7: one order of locks for all that is done to one hire: a
 * report, its undo, Generate, Issue, Return and an exchange. A third connection
 * holds one lock, so both presses are seen to wait by the database before it
 * lets go: no race, and PostgreSQL ends nobody.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const record_follows_host_js_1 = require("../../packages/postgres-provider/src/record-follows-host.js");
const step_charges_lock_js_1 = require("../../packages/postgres-provider/src/step-charges-lock.js");
const step_locks_js_1 = require("../../packages/postgres-provider/src/step-locks.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const lost_of_several_js_1 = require("./lost-of-several.js");
const lost_of_several_steps_js_1 = require("./lost-of-several-steps.js");
const lost_unit_world_js_1 = require("./lost-unit-world.js");
const proof_world_js_1 = require("./proof-world.js");
const says_locks_steps_js_1 = require("./says-locks-steps.js");
const several_units_js_1 = require("./several-units.js");
const two_connections_js_1 = require("./two-connections.js");
/** The physical table of a record type. */
const tableOf = async ({ w }, type, recordId) => {
    const { rows } = await w.pool.query(`SELECT ent->>'physicalTableName' AS name FROM platform.active_release_pointers p,
        jsonb_array_elements(north_star_internal.inventory_stock_plan(p.tenant_id,p.environment_id,p.release_id)->'entities') ent
      WHERE ent->>'entityId'=$1 LIMIT 1`, [(0, proof_world_js_1.entity)(type)]);
    strict_1.default.ok(rows[0], `${type} of ${recordId}`);
    return rows[0].name;
};
/** The company's own row, as whoever makes a record holds it, under the role
 * of whoever asks. */
const holdCompany = async (locks, client) => {
    const companies = await tableOf(locks, 'legal_entity', agent_world_js_1.COMPANY);
    const { rowCount } = await client.query(`SELECT FROM north_star_module."${companies}" WHERE record_id=$1 FOR NO KEY UPDATE`, [agent_world_js_1.COMPANY]);
    strict_1.default.equal(rowCount, 1, 'the company');
};
exports.holdCompany = holdCompany;
/** What each came to: 'done', or the words or code it was refused with. */
const ends = (press) => press.then(() => 'done', (error) => `${String(error.code)} ${JSON.stringify(error.details ?? {})} ${String(error.message)}`);
exports.ends = ends;
/** Both start while `hold` is held; both wait; then it is let go. */
async function together(locks, hold, first, second) {
    const { w, writer } = locks;
    const table = await tableOf(locks, hold.type, hold.recordId);
    const before = await (0, lost_of_several_js_1.deadlocks)(w);
    const holder = await writer();
    await holder.step((c) => (0, two_connections_js_1.holdRecord)(c, table, hold.recordId, 'FOR UPDATE'));
    const one = first();
    one.catch(() => undefined);
    await (0, two_connections_js_1.untilItWaits)((0, two_connections_js_1.anyoneWaits)(w.pool), one);
    const two = second();
    two.catch(() => undefined);
    await (0, two_connections_js_1.untilTheyWait)(w.pool, 2);
    await holder.commit();
    const answers = [await (0, exports.ends)(one), await (0, exports.ends)(two)];
    // The counter is written a moment after a backend ended a circle.
    await w.pool.query('SELECT pg_stat_clear_snapshot(), pg_sleep(1.1)');
    strict_1.default.equal(await (0, lost_of_several_js_1.deadlocks)(w), before, answers.join(' | '));
    return answers;
}
const lossesOf = async ({ w }, order) => (await w.world.list(`northstar.app:query.${lost_of_several_steps_js_1.LOSS}_list`, {
    parentScope: {
        recordId: order,
        relationId: (0, proof_world_js_1.relation)(`${lost_of_several_steps_js_1.LOSS}_parent`),
    },
}))
    .map(({ recordId }) => recordId)
    .sort();
exports.CROSSING_CASES = [
    {
        name: 'an undo holds no row of the order while it waits for the line it takes off: beside a report nobody is ended',
        async run(locks) {
            const { s, w, day } = locks;
            // The third one is another product: the two share no stock key.
            const other = await (0, several_units_js_1.severalUnits)(w, '5', new Date(Date.now() - 6 * 86_400_000).toISOString(), '-OTHER');
            const o = await s.out((0, lost_unit_world_js_1.at)(-5), [(0, lost_unit_world_js_1.at)(5), (0, lost_unit_world_js_1.at)(5), (0, lost_unit_world_js_1.at)(5)], undefined, {}, {
                2: other,
            });
            await w.clock(Date.now());
            const [a, b, c] = o.units;
            const charge = async (line) => {
                const reviewed = await s.review(says_locks_steps_js_1.CHARGE, line, s.lostOn(day(-3)));
                strict_1.default.ok(reviewed.grant, s.said(reviewed));
                const known = await lossesOf(locks, o.id);
                await s.confirm(says_locks_steps_js_1.CHARGE, reviewed);
                return (await lossesOf(locks, o.id)).find((id) => !known.includes(id));
            };
            const lines = [
                { unit: a, loss: await charge(a.line) },
                { unit: b, loss: await charge(b.line) },
            ].sort((x, y) => (x.loss < y.loss ? -1 : 1));
            const [low, high] = lines;
            const undone = await s.review(says_locks_steps_js_1.FOUND, low.unit.line);
            const reported = await s.review(says_locks_steps_js_1.CHARGE, c.line, s.lostOn(day(-3)));
            strict_1.default.ok(undone.grant, s.said(undone));
            strict_1.default.ok(reported.grant, s.said(reported));
            // The report holds the lower line and waits for the higher one, with the
            // order still to come; the undo wants the lower one.
            const answers = await together(locks, { type: lost_of_several_steps_js_1.LOSS, recordId: high.loss }, () => s.confirm(says_locks_steps_js_1.CHARGE, reported), () => s.confirm(says_locks_steps_js_1.FOUND, undone));
            strict_1.default.equal(answers[0], 'done');
            if (answers[1] !== 'done') {
                const again = await s.review(says_locks_steps_js_1.FOUND, low.unit.line);
                strict_1.default.ok(again.grant, s.said(again));
                await s.confirm(says_locks_steps_js_1.FOUND, again);
            }
            strict_1.default.equal(await w.state(several_units_js_1.UNIT, low.unit.line), 'agreed');
            strict_1.default.equal(await w.state(several_units_js_1.UNIT, c.line), 'charged');
            strict_1.default.equal((await lossesOf(locks, o.id)).length, 2);
        },
    },
    {
        name: 'an undo takes the diary of the unit before the unit: beside a later booking that is cancelled nobody is ended',
        async run(locks) {
            const { s, w, day } = locks;
            const o = await s.out((0, lost_unit_world_js_1.at)(-5), [(0, lost_unit_world_js_1.at)(1), (0, lost_unit_world_js_1.at)(5)]);
            const [a] = o.units;
            await w.clock(Date.now());
            const later = await s.order(s.customer, 'Later');
            const line = await later.unit((0, lost_unit_world_js_1.at)(6), (0, lost_unit_world_js_1.at)(8));
            await later.move('agree');
            await line.move('agree');
            await line.hold(a.pump);
            await line.confirm();
            const reviewed = await s.review(says_locks_steps_js_1.CHARGE, a.line, s.lostOn(day(-3)));
            strict_1.default.ok(reviewed.grant, s.said(reviewed));
            await s.confirm(says_locks_steps_js_1.CHARGE, reviewed);
            const undone = await s.review(says_locks_steps_js_1.FOUND, a.line);
            strict_1.default.ok(undone.grant, s.said(undone));
            // The cancel holds the diary and waits for its own line; the unit's row
            // comes after that.
            const answers = await together(locks, { type: several_units_js_1.UNIT, recordId: line.line }, () => line.cancel(), () => s.confirm(says_locks_steps_js_1.FOUND, undone));
            if (answers[1] !== 'done') {
                const again = await s.review(says_locks_steps_js_1.FOUND, a.line);
                strict_1.default.ok(again.grant, s.said(again));
                await s.confirm(says_locks_steps_js_1.FOUND, again);
            }
            strict_1.default.equal(await w.state(several_units_js_1.UNIT, a.line), 'agreed');
            strict_1.default.equal(await w.state(several_units_js_1.PUMP, a.pump), 'available');
        },
    },
];
/** The storage of the release that serves, as its own artifacts hold it. */
const storageOf = async ({ w, scope }) => JSON.parse((await w.pool.query(`SELECT convert_from(blob.canonical_bytes,'UTF8') AS plan
           FROM platform.active_release_pointers p
           JOIN platform.tenant_release_projection_links projection USING (tenant_id,environment_id,release_id)
           JOIN platform.tenant_release_chunk_links chunk USING (tenant_id,environment_id,release_id,projection_instance_id)
           JOIN platform.release_artifact_blobs blob ON blob.content_hash=chunk.chunk_hash AND blob.artifact_kind='projectionChunk'
          WHERE p.tenant_id=$1 AND projection.projection_family_id='northstar.compiler:projection-family.storage-target'`, [scope[0]])).rows[0].plan);
exports.storageOf = storageOf;
/** A list that brings two linked bookings back and drafts the charges of its
 * own record. No form of today drafts it for a hire, so the locks are taken by
 * the product's own functions, step by step. */
exports.FOLLOWED_CASES = [
    {
        name: 'a list with followers and one without take the charges before the diaries: at once, and nobody is ended',
        run: async (locks) => {
            const { s, w, writer } = locks;
            const o = await s.out((0, lost_unit_world_js_1.at)(-5), [(0, lost_unit_world_js_1.at)(5), (0, lost_unit_world_js_1.at)(5)]);
            await w.clock(Date.now());
            const [first, last] = o.units
                .map(({ line }) => line)
                .sort((x, y) => (x < y ? -1 : 1));
            const storage = await (0, exports.storageOf)(locks);
            const before = await (0, lost_of_several_js_1.deadlocks)(w);
            await w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                const scope = {
                    tenantId: view.tenantId,
                    environmentId: view.environmentId,
                };
                const steps = [
                    ...[first, last].map((targetRecordId, at) => ({
                        compiled: {
                            stepId: `northstar.docgen:step.back_${String(at)}`,
                            operationId: `northstar.app:operation.${several_units_js_1.UNIT}_pump_return`,
                            targetEntityId: (0, proof_world_js_1.entity)(several_units_js_1.UNIT),
                        },
                        reviewed: { targetRecordId },
                    })),
                    {
                        compiled: {
                            stepId: 'northstar.docgen:step.charges',
                            operationId: `northstar.app:operation.${several_units_js_1.ORDER}_billing_generate`,
                            targetEntityId: (0, proof_world_js_1.entity)(several_units_js_1.ORDER),
                            operationKind: 'action',
                            acts: 'billTime',
                        },
                        reviewed: { targetRecordId: o.id },
                    },
                ];
                const charges = (client) => () => (0, step_charges_lock_js_1.lockStepCharges)(client, storage, view, scope, agent_world_js_1.COMPANY, steps);
                const none = () => Promise.resolve();
                // The later diary is held, so whoever takes diaries stops half-way.
                const holder = await writer();
                await holder.step((c) => c.query('SELECT platform.lock_record_allocations($1,$2)', [
                    (0, proof_world_js_1.entity)(several_units_js_1.UNIT),
                    last,
                ]));
                const [followed, plain] = [await writer(), await writer()];
                const one = followed.step((client) => (0, record_follows_host_js_1.lockFollows)({ client, storage, view }, {
                    operationId: `northstar.app:operation.${several_units_js_1.ORDER}_action_close`,
                    company: agent_world_js_1.COMPANY,
                    records: [],
                    named: [],
                    entries: [],
                    steps,
                    customers: [],
                }, none, undefined, [], charges(client)));
                one.catch(() => undefined);
                await (0, two_connections_js_1.untilItWaits)((0, two_connections_js_1.anyoneWaits)(w.pool), one);
                const two = plain.step((client) => (0, step_locks_js_1.lockStepKeys)(client, storage, view, scope, agent_world_js_1.COMPANY, steps, `northstar.app:operation.${several_units_js_1.ORDER}_action_close`, none, [], [], charges(client)));
                two.catch(() => undefined);
                await (0, two_connections_js_1.untilTheyWait)(w.pool, 2);
                await holder.commit();
                await one;
                await followed.commit();
                await two;
                await plain.commit();
            });
            await w.pool.query('SELECT pg_sleep(1.1)');
            strict_1.default.equal(await (0, lost_of_several_js_1.deadlocks)(w), before);
        },
    },
    {
        name: 'a list that makes a record takes the diary of its unit before the company, as one with followers does: at once, and nobody is ended',
        run: async (locks) => {
            const { s, w, writer } = locks;
            const o = await s.out((0, lost_unit_world_js_1.at)(-5), [(0, lost_unit_world_js_1.at)(5)]);
            const { pump } = o.units[0];
            await w.clock(Date.now());
            const storage = await (0, exports.storageOf)(locks);
            const before = await (0, lost_of_several_js_1.deadlocks)(w);
            const company = (client) => () => (0, exports.holdCompany)(locks, client);
            const diary = (client) => () => client.query('SELECT platform.lock_record_allocations($1,$2)', [
                (0, proof_world_js_1.entity)(several_units_js_1.PUMP),
                pump,
            ]);
            await w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                const makes = (0, step_locks_js_1.generationsOf)(view).find(({ target }) => target.kind === 'create');
                strict_1.default.ok(makes, 'an action makes a record');
                const steps = [
                    {
                        compiled: {
                            stepId: 'northstar.docgen:step.makes',
                            operationId: makes.operationId,
                            targetEntityId: makes.sourceEntityId,
                            operationKind: 'action',
                        },
                        reviewed: { targetRecordId: o.id },
                    },
                ];
                // Whoever takes the diary stops there; what they hold by then, and
                // want next, is what may cross.
                const holder = await writer();
                await holder.step((c) => diary(c)());
                const [followed, plain] = [await writer(), await writer()];
                const one = followed.step((client) => (0, record_follows_host_js_1.lockFollows)({ client, storage, view }, {
                    operationId: `northstar.app:operation.${several_units_js_1.ORDER}_action_close`,
                    company: agent_world_js_1.COMPANY,
                    records: [],
                    named: [],
                    entries: [],
                    steps: [],
                    customers: [],
                }, company(client), async () => {
                    await diary(client)();
                    return () => Promise.resolve();
                }));
                one.catch(() => undefined);
                await (0, two_connections_js_1.untilItWaits)((0, two_connections_js_1.anyoneWaits)(w.pool), one);
                const two = plain.step((client) => (0, step_locks_js_1.lockStepKeys)(client, storage, view, { tenantId: view.tenantId, environmentId: view.environmentId }, agent_world_js_1.COMPANY, steps, `northstar.app:operation.${several_units_js_1.ORDER}_action_close`, () => (0, module_runtime_interpreter_js_1.withModuleRuntimeRole)(client, company(client)), [], [], undefined, () => Promise.resolve([{ entityId: (0, proof_world_js_1.entity)(several_units_js_1.PUMP), recordId: pump }])));
                two.catch(() => undefined);
                await (0, two_connections_js_1.untilTheyWait)(w.pool, 2);
                await holder.commit();
                // One that was refused lets go too, or the other one waits for ever.
                const ended = await Promise.all([
                    (0, exports.ends)(one.finally(() => followed.commit())),
                    (0, exports.ends)(two.finally(() => plain.commit())),
                ]);
                strict_1.default.deepEqual(ended, ['done', 'done']);
            });
            await w.pool.query('SELECT pg_stat_clear_snapshot(), pg_sleep(1.1)');
            strict_1.default.equal(await (0, lost_of_several_js_1.deadlocks)(w), before);
        },
    },
];
/** The six presses on one hire, each on a unit of its own. */
const PRESSES = [
    'report',
    'undo',
    'generate',
    'issue',
    'return',
    'exchange',
];
exports.PAIR_CASES = PRESSES.flatMap((one, k) => PRESSES.slice(k + 1).map((two) => ({
    name: `${one} beside ${two} on one hire: nobody is ended, and each is done once`,
    run: (locks) => pair(locks, one, two),
})));
async function pair(locks, one, two) {
    const { s, w, day } = locks;
    const asked = new Set([one, two]);
    // Each press has a unit of its own; one more was billed before.
    const names = [
        ...PRESSES.filter((name) => asked.has(name) && !['generate', 'issue'].includes(name)),
        ...(asked.has('issue') ? ['issue'] : []),
        ...(asked.has('generate') ? ['generate'] : []),
    ];
    // One more goes on, so the order is never done.
    const o = await s.out((0, lost_unit_world_js_1.at)(-5), [...names, 'goes on'].map(() => (0, lost_unit_world_js_1.at)(5)));
    const of = (name) => o.units[names.indexOf(name)];
    const now = () => w.clock(Date.now());
    await now();
    const dayAgo = () => new Date(Date.now() - 86_400_000).toISOString();
    // Before that draft: a report issues every draft of the hire.
    if (asked.has('undo'))
        await s.report(of('undo').line, day(-4));
    // A bill of a unit that came back, still a draft, where one is issued.
    let bill = '';
    if (asked.has('issue')) {
        await of('issue').back(dayAgo());
        const known = new Set((await s.bills()).map(({ id }) => id));
        strict_1.default.equal(await w.generate(several_units_js_1.ORDER, o.id), 'succeeded');
        bill = (await s.bills()).find(({ id }) => !known.has(id)).id;
    }
    if (asked.has('generate')) {
        await now();
        await of('generate').back(dayAgo());
    }
    const undone = asked.has('undo')
        ? await s.review(lost_of_several_steps_js_1.UNDO, of('undo').line)
        : null;
    const reported = asked.has('report')
        ? await s.review(lost_of_several_steps_js_1.REPORT, of('report').line, s.lostOn(day(-3)))
        : null;
    for (const reviewed of [undone, reported])
        if (reviewed)
            strict_1.default.ok(reviewed.grant, s.said(reviewed));
    const spare = asked.has('exchange') ? await s.pump(`X-${o.id}`) : '';
    const told = async (press) => {
        const answer = await press;
        if (answer !== 'succeeded')
            throw new Error(answer);
    };
    const press = {
        report: () => s.confirm(lost_of_several_steps_js_1.REPORT, reported),
        undo: () => s.confirm(lost_of_several_steps_js_1.UNDO, undone),
        generate: () => told(w.generate(several_units_js_1.ORDER, o.id)),
        issue: () => told(w.issue(several_units_js_1.INVOICE, bill, day(0))),
        return: () => now().then(() => of('return').back()),
        exchange: () => now().then(() => of('exchange').exchange(spare)),
    };
    const answers = await together(locks, { type: several_units_js_1.ORDER, recordId: o.id }, press[one], press[two]);
    // Whoever read a hire that changed meanwhile reads it again, once.
    for (const [k, name] of [one, two].entries()) {
        if (answers[k] === 'done')
            continue;
        // A report bills the draft that stood, so there is nothing left to issue.
        if (name === 'issue' && (await w.state(several_units_js_1.INVOICE, bill)) === 'open')
            continue;
        if (name === 'report')
            await s.report(of('report').line, day(-3));
        else if (name === 'undo')
            await s.undo(of('undo').line);
        else
            await press[name]();
    }
    strict_1.default.equal(await s.losses(o.id), asked.has('report') ? 1 : 0);
    if (asked.has('undo'))
        strict_1.default.equal(await w.state(several_units_js_1.UNIT, of('undo').line), 'agreed');
    if (asked.has('report')) {
        strict_1.default.equal(await w.state(several_units_js_1.UNIT, of('report').line), 'lost');
        strict_1.default.deepEqual(await s.cents(of('report').line), ['27000']);
    }
    if (asked.has('issue'))
        strict_1.default.equal(await w.state(several_units_js_1.INVOICE, bill), 'open');
    // Whoever was billed, was billed once.
    for (const { line } of o.units)
        strict_1.default.ok((await s.cents(line)).length <= 1, line);
}
