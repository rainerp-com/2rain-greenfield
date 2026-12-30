"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PLACE_CASES = exports.CODE_CASES = exports.DRAFT_CASES = exports.SECOND_CASES = exports.READER_CASES = exports.UNDO_CASES = exports.REPEAT_CASES = exports.REASON_CASES = exports.FINISH_JOB = void 0;
exports.slowly = slowly;
exports.jobInRepair = jobInRepair;
/**
 * LOST-SAYS-1: a list of steps says what really happened. On `LOST_TOLD_STEPS`,
 * over HTTP as a browser sends it, one slow step or one held lock at a time.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const engine_press_js_1 = require("./engine-press.js");
const lost_unit_pages_js_1 = require("./lost-unit-pages.js");
const sales_tax_world_js_1 = require("./sales-tax-world.js");
const tax_rules_world_js_1 = require("./tax-rules-world.js");
const lost_unit_page_cases_js_1 = require("./lost-unit-page-cases.js");
const lost_unit_told_cases_js_1 = require("./lost-unit-told-cases.js");
const lost_unit_world_js_1 = require("./lost-unit-world.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const { job: JOB, rental: RENTAL, unit: UNIT } = three_in_one_setup_js_1.TYPES;
exports.FINISH_JOB = `${agent_world_js_1.NS}:operation.${JOB}_action_finish_job`;
const UNFINISH_JOB = `${agent_world_js_1.NS}:operation.${JOB}_action_take_back_the_job`;
const BILL_JOB = `${agent_world_js_1.NS}:operation.${JOB}_action_bill_the_job`;
const UNBILL_JOB = `${agent_world_js_1.NS}:operation.${JOB}_action_take_back_the_bill`;
const LONG = /This took too long, so nothing was done; try again\./u;
const CHANGED = /Something changed|changed since|changed; check/u;
/** Every journal entry waits so long, or only the first `times` of them: a
 * sequence keeps its count when a review is undone. */
async function slowly(w, seconds, times, run) {
    await w.admin.query(`CREATE SEQUENCE public.slow_turns;
     GRANT USAGE ON SEQUENCE public.slow_turns TO PUBLIC;
     CREATE FUNCTION public.slow_step() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
       IF nextval('public.slow_turns')<=${String(times)} THEN PERFORM pg_sleep(${String(seconds)}); END IF; RETURN NEW; END $$;
     CREATE TRIGGER slow_step BEFORE INSERT ON platform.ledger_entries FOR EACH ROW EXECUTE FUNCTION public.slow_step()`);
    try {
        return await run();
    }
    finally {
        await w.admin.query(`DROP TRIGGER slow_step ON platform.ledger_entries; DROP FUNCTION public.slow_step(); DROP SEQUENCE public.slow_turns`);
    }
}
exports.REASON_CASES = [
    {
        name: 'one slow step ends a review once: it is tried again by itself, and the drafts stand on the page once',
        async run(w) {
            const rental = await w.out('Slow once', await w.unit('Loader S1'), 10);
            await (0, lost_unit_page_cases_js_1.pages)(w, async ({ review }) => {
                const before = await w.stock();
                const page = await slowly(w, 6, 1, () => review(rental, 'report_lost'));
                strict_1.default.equal(page.status, 200, page.said);
                strict_1.default.doesNotMatch(page.said, CHANGED);
                const drafts = [...page.html.matchAll(/data-step-draft="[^"]+"/gu)];
                const again = await review(rental, 'report_lost');
                strict_1.default.equal(drafts.length, [...again.html.matchAll(/data-step-draft="[^"]+"/gu)].length);
                strict_1.default.deepEqual(await w.stock(), before);
            });
        },
    },
    {
        name: 'a step that is always too slow is told as that, never as a change, and leaves nothing behind',
        async run(w) {
            const rental = await w.out('Slow', await w.unit('Loader S2'), 10);
            const known = (await w.bills()).length;
            await (0, lost_unit_page_cases_js_1.pages)(w, async ({ review }) => {
                const page = await slowly(w, 11, 99, () => review(rental, 'report_lost'));
                strict_1.default.equal(page.status, 422, page.said);
                strict_1.default.match(page.said, LONG);
                strict_1.default.doesNotMatch(page.said, CHANGED);
                strict_1.default.equal((await w.bills()).length, known);
                strict_1.default.equal(await w.state(RENTAL, rental), 'agreed');
            });
        },
    },
];
/** A job on a machine of our own that is in repair, with a part for each
 * charge. */
async function jobInRepair(w, name, charges = ['250']) {
    const unit = await w.unit(`Truck ${name}`);
    const { recordId: job } = await w.world.create(JOB, { name, currency: 'CAD' }, { customer: w.make.customer, location: w.make.kept, fleet_unit: unit });
    for (const [at, charge] of charges.entries())
        await w.world.create(`${JOB}_lines`, {
            line_number: String(at + 1),
            description: 'Pump',
            quantity: '1',
            charge,
        }, { parent: job, product: w.make.item });
    await w.world.invoke(`${JOB}_action_open`, {
        recordId: job,
        expectedRevision: await w.revision(JOB, job),
    });
    const taken = `${agent_world_js_1.NS}:operation.${JOB}_action_take_unit_in`;
    await w.confirm(taken, await w.review(taken, job));
    return { job, unit };
}
const notesOf = (done) => done.capabilityResult
    ?.notes ?? [];
exports.REPEAT_CASES = [
    {
        name: 'a press sent twice says the same steps by the same names, for a loss and for a job of the repair shop',
        async run(w) {
            const rental = await w.out('Twice', await w.unit('Loader T1'), 10);
            const { job } = await jobInRepair(w, 'T1');
            const known = new Set((await w.bills()).map(({ id }) => id));
            for (const [action, record, given, steps] of [
                [
                    lost_unit_world_js_1.REPORT,
                    rental,
                    w.lostOn(w.day(-3)),
                    [
                        'Fleet unit is lost',
                        'Write off',
                        'Add a line to Losses',
                        'Take losses from stock',
                        'Take from stock',
                        'Generate charges',
                        'Bill losses',
                        'Set Document date on Customer invoices',
                        'Issue',
                    ],
                ],
                [
                    exports.FINISH_JOB,
                    job,
                    undefined,
                    [
                        'Take work lines from stock',
                        'Take from stock',
                        'Bill lines',
                        'Set Document date on Customer invoices',
                        'Issue',
                    ],
                ],
            ]) {
                const reviewed = await w.review(action, record, given);
                strict_1.default.ok(reviewed.grant, w.said(reviewed));
                const key = (0, node_crypto_1.randomUUID)();
                const first = notesOf(await w.confirm(action, reviewed, key));
                const stock = await w.stock();
                const journal = await w.journal();
                strict_1.default.deepEqual(first.flatMap((note) => /^“(.+)” was done with it/u.exec(note)?.[1] ?? []), steps);
                strict_1.default.deepEqual(notesOf(await w.confirm(action, reviewed, key)), first);
                strict_1.default.deepEqual(await w.stock(), stock);
                strict_1.default.deepEqual(await w.journal(), journal);
            }
            strict_1.default.equal((await w.bills(known)).length, 2);
        },
    },
    {
        name: 'an old press sent again after its undo says that it was taken back since, and does nothing',
        async run(w) {
            const rental = await w.out('Old', await w.unit('Loader T2'), 10);
            const reviewed = await w.review(lost_unit_world_js_1.REPORT, rental, w.lostOn(w.day(-3)));
            const key = (0, node_crypto_1.randomUUID)();
            await w.confirm(lost_unit_world_js_1.REPORT, reviewed, key);
            await w.undo(rental);
            const [stock, journal, bills] = [
                await w.stock(),
                await w.journal(),
                await w.bills(),
            ];
            const [said] = notesOf(await w.confirm(lost_unit_world_js_1.REPORT, reviewed, key));
            strict_1.default.match(said, /^It was taken back since with “Undo report lost”, on \d{1,2} \w+ \d{4}, \d\d:\d\d\. This press was sent again and did nothing now\.$/u);
            strict_1.default.equal(await w.state(RENTAL, rental), 'agreed');
            strict_1.default.deepEqual(await w.stock(), stock);
            strict_1.default.deepEqual(await w.journal(), journal);
            strict_1.default.deepEqual(await w.bills(), bills);
            // Reported a second time, the new press says nothing of the old undo.
            const again = await w.review(lost_unit_world_js_1.REPORT, rental, w.lostOn(w.day(-3)));
            const next = (0, node_crypto_1.randomUUID)();
            const first = notesOf(await w.confirm(lost_unit_world_js_1.REPORT, again, next));
            strict_1.default.deepEqual(notesOf(await w.confirm(lost_unit_world_js_1.REPORT, again, next)), first);
            strict_1.default.doesNotMatch(first.join(' '), /taken back/u);
            strict_1.default.match(notesOf(await w.confirm(lost_unit_world_js_1.REPORT, reviewed, key))[0], /^It was taken back since/u);
        },
    },
    {
        name: 'a press that found nothing to bill bills nothing when it is sent again, though there is something by then',
        async run(w) {
            const { job } = await jobInRepair(w, 'T3');
            await drafted(w, JOB, 'Bill lines', job);
            const [bill] = (await w.bills()).slice(-1);
            const reviewed = await w.review(exports.FINISH_JOB, job);
            const key = (0, node_crypto_1.randomUUID)();
            const first = notesOf(await w.confirm(exports.FINISH_JOB, reviewed, key));
            strict_1.default.ok(!first.some((note) => note.startsWith('“Bill lines”')));
            // The line is taken off that draft by hand: it could be billed now.
            const line = bill.lines.find(({ amount }) => Number(amount) === 250);
            await w.world.invoke(`${three_in_one_setup_js_1.TYPES.invoice}_lines_archive`, {
                recordId: line.id,
                expectedRevision: await w.revision(`${three_in_one_setup_js_1.TYPES.invoice}_lines`, line.id),
            });
            const known = [await w.bills(), await w.stock(), await w.journal()];
            strict_1.default.deepEqual(notesOf(await w.confirm(exports.FINISH_JOB, reviewed, key)), first);
            strict_1.default.deepEqual([await w.bills(), await w.stock(), await w.journal()], known);
        },
    },
    {
        name: 'an undo belongs to the last press of the action: an older one that still stands is not called taken back',
        async run(w) {
            const { job } = await jobInRepair(w, 'T4');
            const finish = async () => {
                const reviewed = await w.review(BILL_JOB, job);
                strict_1.default.ok(reviewed.grant, w.said(reviewed));
                const key = (0, node_crypto_1.randomUUID)();
                return { again: () => w.confirm(BILL_JOB, reviewed, key) };
            };
            const known = new Set((await w.bills()).map(({ id }) => id));
            const one = await finish();
            const first = notesOf(await one.again());
            const press = async (action) => w.world.invoke(`${JOB}_action_${action}`, {
                recordId: job,
                expectedRevision: await w.revision(JOB, job),
            });
            await press('open_up');
            await w.world.create(`${JOB}_lines`, {
                line_number: '2',
                description: 'Hose',
                quantity: '1',
                charge: '60',
            }, { parent: job, product: w.make.item });
            await press('open');
            const taken = `${agent_world_js_1.NS}:operation.${JOB}_action_take_unit_in`;
            await w.confirm(taken, await w.review(taken, job));
            const two = await finish();
            await two.again();
            const undone = await w.review(UNBILL_JOB, job);
            strict_1.default.ok(undone.grant, w.said(undone));
            await w.confirm(UNBILL_JOB, undone);
            const bills = await w.bills(known);
            const standing = bills.map(({ total, state }) => `${total} ${state}`);
            strict_1.default.deepEqual(bills
                .map(({ total, state }) => [Number(total), state])
                .sort(([a], [b]) => a - b), [
                [60, 'void'],
                [250, 'open'],
            ]);
            // The 250.00 of the first press stands; the 60.00 of the second is void.
            strict_1.default.deepEqual(notesOf(await one.again()), first);
            strict_1.default.match(notesOf(await two.again())[0], /^It was taken back since with “Take back the bill”/u);
            strict_1.default.deepEqual((await w.bills(known)).map(({ total, state }) => `${total} ${state}`), standing);
        },
    },
    {
        name: 'an undo that would leave a machine out of its job is refused before the yes, with what to do by hand',
        async run(w) {
            const { job, unit } = await jobInRepair(w, 'T7');
            const known = new Set((await w.bills()).map(({ id }) => id));
            await w.confirm(exports.FINISH_JOB, await w.review(exports.FINISH_JOB, job));
            const before = [await w.bills(known), await w.stock(), await w.journal()];
            const undone = await w.review(UNFINISH_JOB, job);
            strict_1.default.equal(undone.grant, undefined);
            strict_1.default.match(w.said(undone), /“Back in service” moved another record with it, and that is not taken back in one press\. Nothing was undone\. Do it by hand: press “Send to repair” on that record, then make the invoice void, then put back what was taken out of stock, then move this record back by another action, if it has one\./u);
            strict_1.default.deepEqual([await w.bills(known), await w.stock(), await w.journal()], before);
            strict_1.default.deepEqual((await w.bills(known)).map(({ total, state }) => [
                Number(total),
                state,
            ]), [[250, 'open']]);
            strict_1.default.equal(await w.state(JOB, job), 'finished');
            strict_1.default.equal(await w.state(UNIT, unit), 'available');
        },
    },
    {
        name: 'an undo that cannot take back all of a press takes back nothing, and names what stays',
        async run(w) {
            const { job } = await jobInRepair(w, 'T6');
            const [aside, up] = ['set_aside', 'take_up'].map((action) => `${agent_world_js_1.NS}:operation.${JOB}_action_${action}`);
            const reviewed = await w.review(aside, job);
            strict_1.default.ok(reviewed.grant, w.said(reviewed));
            await w.confirm(aside, reviewed);
            const undone = await w.review(up, job);
            strict_1.default.equal(undone.grant, undefined);
            strict_1.default.match(w.said(undone), /“Take work lines from stock” was done with it, and that has no way back in one press\. Nothing was undone\. Undo each part by hand\./u);
            strict_1.default.equal(await w.state(JOB, job), 'aside');
        },
    },
];
const GONE = `${agent_world_js_1.NS}:operation.${RENTAL}_action_lost_with_its_visit`;
const TURNED_UP = `${agent_world_js_1.NS}:operation.${RENTAL}_action_it_turned_up`;
const VISIT = 'custom_visits';
const physical = (kind, id) => pg_1.default.escapeIdentifier((0, storage_js_1.physicalNameFor)('column', `${agent_world_js_1.NS}:${kind}.${id}${kind === 'relation' ? '/target-record-id' : ''}`));
/** FIXTURE: the press `key` is of an older release, whose lists `changed` puts
 * as they were then; `stored` rewrites what its change document says. */
async function pressedInOlder(w, key, changed, stored) {
    const client = await w.admin.connect();
    try {
        const { id: now, document } = (await client.query('SELECT release_id::text AS id,change_document_id::text AS document FROM platform.semantic_operation_receipts WHERE idempotency_key=$1', [key])).rows[0];
        const older = (0, node_crypto_1.randomUUID)();
        const { rows } = await client.query(`SELECT b.content_hash AS hash,convert_from(b.canonical_bytes,'UTF8') AS text
         FROM platform.tenant_release_chunk_links c JOIN platform.release_artifact_blobs b ON b.content_hash=c.chunk_hash AND b.artifact_kind='projectionChunk'
         JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
        WHERE c.release_id=$1 AND p.projection_family_id='northstar.compiler:projection-family.operation-catalog'`, [now]);
        strict_1.default.equal(rows.length, 1);
        const catalog = JSON.parse(rows[0].text);
        changed((id) => catalog.operations.find(({ operationId }) => operationId === id).effect
            .linkedSteps);
        const { rows: [said], } = await client.query('SELECT changes AS entries FROM platform.trust_business_change_documents WHERE change_document_id=$1', [document]);
        await client.query('BEGIN');
        await client.query('SET LOCAL session_replication_role=replica');
        const { hash } = (await client.query(`INSERT INTO platform.release_artifact_blobs SELECT (jsonb_populate_record(b,to_jsonb(b)||jsonb_build_object('content_hash',encode(sha256(convert_to($2,'UTF8')),'hex'),'canonical_bytes',convert_to($2,'UTF8')::text,'byte_length',octet_length(convert_to($2,'UTF8'))))).*
           FROM platform.release_artifact_blobs b WHERE b.content_hash=$1 AND b.artifact_kind='projectionChunk' RETURNING content_hash AS hash`, [rows[0].hash, JSON.stringify(catalog)])).rows[0];
        for (const [table, more, given] of [
            ['tenant_release_projection_links', '', []],
            [
                'tenant_release_chunk_links',
                "||jsonb_build_object('chunk_hash',$3::text)",
                [hash],
            ],
        ])
            await client.query(`INSERT INTO platform.${table} SELECT (jsonb_populate_record(l,to_jsonb(l)||jsonb_build_object('release_id',$2::text)${more})).*
           FROM platform.${table} l WHERE l.release_id=$1`, [now, older, ...given]);
        await client.query('UPDATE platform.trust_business_change_documents SET release_id=$2,changes=$3 WHERE change_document_id=$1', [document, older, JSON.stringify(stored(said.entries))]);
        await client.query('UPDATE platform.semantic_operation_receipts SET release_id=$2 WHERE idempotency_key=$1', [key, older]);
        await client.query('COMMIT');
    }
    finally {
        client.release();
    }
}
/** What an undo does with a step that moved a record of its own. */
exports.UNDO_CASES = [
    ...[
        [
            'Y2',
            'a loss whose press also called off a visit is taken back, and the visit that stays is named before the yes',
        ],
        [
            'Y4',
            'a loss is taken back also where the step that called off its visit was taken off the list since, and the visit is named all the same',
        ],
        [
            'Y5',
            'BATCH-278: the visit that press called off is named, though the link of the loss names another one since',
        ],
    ].map(([at, name]) => ({
        name,
        async run(w) {
            const { recordId: visit } = await w.world.create(VISIT, {
                name: `Visit ${at}`,
            });
            const unit = await w.unit(`Loader ${at}`);
            const rental = await w.out(`Visited ${at}`, unit, 10, 5, 'CAD', undefined, '09:00', {}, async (id) => {
                // FIXTURE: as if the visit had been chosen when the order was made.
                await w.admin.query(`UPDATE ${await w.table(RENTAL)} SET ${physical('relation', `${RENTAL}_visit`)}=$2 WHERE record_id=$1`, [id, visit]);
            });
            const stock = await w.stock();
            const known = new Set((await w.bills()).map(({ id }) => id));
            const reviewed = await w.review(GONE, rental, w.lostOn(w.day(-3)));
            strict_1.default.ok(reviewed.grant, w.said(reviewed));
            const key = (0, node_crypto_1.randomUUID)();
            await w.confirm(GONE, reviewed, key);
            if (at !== 'Y2') {
                // As if “Call off” had been another step of that list, gone since.
                const was = (list) => list(GONE).find(({ operationId }) => operationId.endsWith('_action_call_off'));
                let today = '';
                await pressedInOlder(w, key, (list) => {
                    today = was(list).stepId;
                    was(list).stepId = `${today}_gone_${at.toLowerCase()}`;
                }, (stored) => stored.map((entry) => entry.fieldId === (0, module_runtime_interpreter_js_1.auditFieldId)(today)
                    ? {
                        ...entry,
                        fieldId: (0, module_runtime_interpreter_js_1.auditFieldId)(`${today}_gone_${at.toLowerCase()}`),
                    }
                    : entry));
            }
            const { recordId: other } = await w.world.create(VISIT, {
                name: `Other visit ${at}`,
            });
            // LINK-SET-LATER S3: once no step goes by it, the link may be changed.
            if (at === 'Y5')
                await w.admin.query(`UPDATE ${await w.table(RENTAL)} SET ${physical('relation', `${RENTAL}_visit`)}=$2 WHERE record_id=$1`, [rental, other]);
            strict_1.default.equal(await w.state(VISIT, visit), 'not_needed');
            strict_1.default.equal(await w.state(UNIT, unit), 'lost');
            const undone = await w.review(TURNED_UP, rental);
            strict_1.default.ok(undone.grant, w.said(undone));
            strict_1.default.ok(w
                .said(undone)
                .includes(`‹${agent_world_js_1.NS}:entity.${VISIT} ${visit}› stays as it is: “Call off” moved it with that press, and this does not move it back. If it has to go back, press “Plan again” on it.`), w.said(undone));
            await w.confirm(TURNED_UP, undone);
            strict_1.default.equal(await w.state(RENTAL, rental), 'agreed');
            strict_1.default.notEqual(await w.state(UNIT, unit), 'lost');
            strict_1.default.deepEqual(await w.stock(), stock);
            strict_1.default.deepEqual((await w.bills(known)).map(({ total, state }) => [
                Number(total),
                state,
            ]), [[11300, 'void']]);
            strict_1.default.equal(await w.state(VISIT, visit), 'not_needed');
            strict_1.default.equal(await w.state(VISIT, other), 'planned');
        },
    })),
    {
        name: 'a step that moved a machine and was taken off the list since the press stops the undo, and nothing is made void',
        async run(w) {
            const { job, unit } = await jobInRepair(w, 'Y3');
            const known = new Set((await w.bills()).map(({ id }) => id));
            const reviewed = await w.review(BILL_JOB, job);
            const key = (0, node_crypto_1.randomUUID)();
            await w.confirm(BILL_JOB, reviewed, key);
            // As if the owner had taken “Back in service” off that list since: the
            // press is of a release whose list had it too, and its own change
            // document says that it moved the machine.
            const step = `${agent_world_js_1.NS}:linkedstep.${JOB}_bill_the_job.back`;
            await pressedInOlder(w, key, (list) => {
                const moved = list(exports.FINISH_JOB).find(({ operationId }) => operationId.endsWith('_back_in_service'));
                list(BILL_JOB).unshift({ ...moved, stepId: step });
            }, (stored) => [
                ...stored,
                {
                    classification: 'INTERNAL',
                    fieldId: (0, module_runtime_interpreter_js_1.auditFieldId)(step),
                    oldState: { state: 'ABSENT' },
                    newState: {
                        state: 'VALUE',
                        value: { targetRecordId: unit, outcome: 'moved' },
                    },
                },
            ]);
            const undone = await w.review(UNBILL_JOB, job);
            strict_1.default.equal(undone.grant, undefined, w.said(undone));
            strict_1.default.match(w.said(undone), /changed in Customize since it was/u);
            strict_1.default.deepEqual((await w.bills(known)).map(({ total, state }) => [
                Number(total),
                state,
            ]), [[250, 'open']]);
            strict_1.default.equal(await w.state(JOB, job), 'billed');
        },
    },
];
/** Where a week is billed before the loss is reported (`LOST_BARE_STEPS`). */
exports.READER_CASES = [
    {
        name: 'who may not read invoices any more reads the plain words of a press sent again, without its number and amount',
        async run(w) {
            const rental = await w.out('Rights', await w.unit('Loader T5'), 10);
            const known = new Set((await w.bills()).map(({ id }) => id));
            await w.generate(rental);
            await w.generate(rental);
            const early = (await w.bills(known)).find(({ lines }) => Number(lines[0].amount) === 400);
            await w.date(early.id);
            await w.post(three_in_one_setup_js_1.TYPES.invoice, early.id);
            const number = await w.numberOf(three_in_one_setup_js_1.TYPES.invoice, early.id);
            const reviewed = await w.review(lost_unit_world_js_1.REPORT, rental, w.lostOn(w.day(-8)));
            strict_1.default.ok(reviewed.grant, w.said(reviewed));
            const key = (0, node_crypto_1.randomUUID)();
            const first = notesOf(await w.confirm(lost_unit_world_js_1.REPORT, reviewed, key)).join(' ');
            strict_1.default.ok(first.includes(`${number}, `), first);
            strict_1.default.match(first, /100\.00 too much/u);
            await (0, lost_unit_told_cases_js_1.managerWithout)(w, `${three_in_one_setup_js_1.TYPES.invoice}_lines_read`, async () => {
                const again = notesOf(await w.confirm(lost_unit_world_js_1.REPORT, reviewed, key)).join(' ');
                strict_1.default.match(again, /More is billed than the time costs so far/u);
                strict_1.default.ok(!again.includes(number), again);
                strict_1.default.doesNotMatch(again, /100\.00/u);
            });
            strict_1.default.equal(notesOf(await w.confirm(lost_unit_world_js_1.REPORT, reviewed, key)).join(' '), first);
        },
    },
];
const AGO = /on \w+ \d+, \d{4}, .+, a moment ago/u;
exports.SECOND_CASES = [
    {
        name: 'who comes second reads what became of the machine and who did it, by its name only where they may read it: a loss and a finished job',
        async run(w) {
            const rental = await w.out('Second', await w.unit('Loader U1'), 10);
            const { job } = await jobInRepair(w, 'U2');
            await (0, lost_unit_page_cases_js_1.pages)(w, async ({ p, review }) => {
                for (const [type, record, name, stage, ask] of [
                    [
                        RENTAL,
                        rental,
                        'Loader U1',
                        '“Lost”',
                        (actor) => review(rental, 'report_lost', actor),
                    ],
                    [
                        JOB,
                        job,
                        'Truck U2',
                        '“Available”',
                        (actor) => p.ask(JOB, job, 'finish_job', {}, actor),
                    ],
                ]) {
                    const [mona, bo] = [await ask('manager'), await ask('buyer')];
                    const first = await p.yes(type, record, bo, 'buyer');
                    strict_1.default.equal(first.status, 200, first.said);
                    const second = await p.yes(type, record, mona, 'manager');
                    strict_1.default.equal(second.status, 409, second.said);
                    strict_1.default.match(second.said, /Bo Buyer did “.+” here already/u);
                    strict_1.default.match(second.said, AGO);
                    strict_1.default.ok(second.said.includes(`${name} is ${stage} since then.`), second.said);
                    await (0, lost_unit_told_cases_js_1.managerWithout)(w, `${UNIT}_read`, async () => {
                        const told = await p.yes(type, record, mona, 'manager');
                        strict_1.default.match(told.said, /did “.+” here already/u);
                        strict_1.default.ok(!told.said.includes(name), told.said);
                    });
                }
            });
        },
    },
    {
        name: 'who comes second after the first took it back, or moved it on, reads that and no stage that is over: a loss and a billed job',
        async run(w) {
            const rental = await w.out('Back', await w.unit('Loader U5'), 10);
            const { job, unit } = await jobInRepair(w, 'U6');
            const known = await w.bills();
            await (0, lost_unit_page_cases_js_1.pages)(w, async ({ p, review }) => {
                for (const [type, record, name, action, undo, ask] of [
                    [
                        RENTAL,
                        rental,
                        'Loader U5',
                        'Report lost',
                        () => review(rental, 'undo_report_lost', 'buyer'),
                        (actor) => review(rental, 'report_lost', actor),
                    ],
                    [
                        JOB,
                        job,
                        'Truck U6',
                        'Bill the job',
                        () => p.ask(JOB, job, 'take_back_the_bill', {}, 'buyer'),
                        (actor) => p.ask(JOB, job, 'bill_the_job', {}, actor),
                    ],
                ]) {
                    const [ann, ben] = [await ask('manager'), await ask('buyer')];
                    strict_1.default.equal((await p.yes(type, record, ben, 'buyer')).status, 200);
                    const back = await undo();
                    strict_1.default.equal(back.status, 200, back.said);
                    strict_1.default.equal((await p.yes(type, record, back, 'buyer')).status, 200);
                    const told = await p.yes(type, record, ann, 'manager');
                    strict_1.default.equal(told.status, 409, told.said);
                    strict_1.default.match(told.said, new RegExp(`Bo Buyer did “${action}” here on .+, a moment ago, and Bo Buyer took it back since with “.+”, on .+, a moment ago\\. Your own press did nothing\\. .*“${action}” can be done there again\\.`, 'u'));
                    strict_1.default.doesNotMatch(told.said, /done already|since then|done once/u);
                    strict_1.default.ok(!told.said.includes(`${name} is`), told.said);
                    // And it can be: the new review has its yes.
                    const again = await ask('manager');
                    strict_1.default.equal(again.status, 200, again.said);
                    strict_1.default.ok(again.form.confirmationGrant, again.said);
                }
                // Moved on by an action that takes nothing back: that one is told.
                const [ann, ben] = [
                    await p.ask(JOB, job, 'finish_job', {}, 'manager'),
                    await p.ask(JOB, job, 'finish_job', {}, 'buyer'),
                ];
                strict_1.default.equal((await p.yes(JOB, job, ben, 'buyer')).status, 200);
                await w.world.invoke(`${JOB}_action_reopen`, { recordId: job, expectedRevision: await w.revision(JOB, job) }, { actor: 'buyer' });
                const told = await p.yes(JOB, job, ann, 'manager');
                strict_1.default.equal(told.status, 409, told.said);
                strict_1.default.match(told.said, /Bo Buyer did “Reopen” on this record/u);
                strict_1.default.doesNotMatch(told.said, /done already|since then|done once/u);
                strict_1.default.equal(await w.state(UNIT, unit), 'available');
            });
            strict_1.default.ok((await w.bills()).length > known.length);
        },
    },
    {
        name: 'a machine that somebody else changed between the review and the yes is told by who did it, and nothing of the job is done',
        async run(w) {
            const { job, unit } = await jobInRepair(w, 'U3');
            const known = (await w.bills()).length;
            await (0, lost_unit_page_cases_js_1.pages)(w, async ({ p }) => {
                const mona = await p.ask(JOB, job, 'finish_job', {}, 'manager');
                strict_1.default.equal(mona.status, 200, mona.said);
                await w.world.invoke(`${UNIT}_update`, {
                    recordId: unit,
                    expectedRevision: await w.revision(UNIT, unit),
                    patch: { [`${agent_world_js_1.NS}:field.${UNIT}_name`]: 'Truck U3 red' },
                }, { actor: 'buyer' });
                const told = await p.yes(JOB, job, mona, 'manager');
                // The new review is there to be confirmed; the old yes did nothing.
                strict_1.default.equal(told.status, 200, told.said);
                strict_1.default.match(told.said, /Confirm Finish job/u);
                strict_1.default.match(told.said, /Bo Buyer changed Fleet units Truck U3 red on .+, a moment ago, after you read this, so nothing was done\./u);
                strict_1.default.doesNotMatch(told.said, LONG);
                strict_1.default.equal((await w.bills()).length, known);
                strict_1.default.equal(await w.state(JOB, job), 'unit_in_repair');
            });
        },
    },
    {
        name: 'a lock that somebody else keeps is told as that, and not as a change',
        async run(w) {
            const unit = await w.unit('Loader U4');
            const rental = await w.out('Locked', unit, 10);
            const holder = await w.admin.connect();
            try {
                await holder.query('BEGIN');
                await holder.query(`SELECT FROM ${await w.table(UNIT)} WHERE record_id=$1 FOR UPDATE`, [unit]);
                await (0, lost_unit_page_cases_js_1.pages)(w, async ({ review }) => {
                    const page = await review(rental, 'report_lost');
                    strict_1.default.equal(page.status, 422, page.said);
                    strict_1.default.match(page.said, /Somebody else is working on the same records at this moment, so nothing was done; try again\./u);
                    strict_1.default.doesNotMatch(page.said, CHANGED);
                });
            }
            finally {
                await holder.query('ROLLBACK');
                holder.release();
            }
        },
    },
];
const EXISTS = /A draft \S[^.]* exists already, and these lines go onto it\. Everything on it is issued with it\./u;
/** A record's lines billed by the button of that label, onto a draft. */
async function drafted(w, type, label, id) {
    const button = await w.world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve((0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((one) => one.label === label && one.operationId.includes(type)).operationId));
    await w.world.invoke(button.split('.').at(-1), {
        recordId: id,
        expectedRevision: await w.revision(type, id),
    });
}
exports.DRAFT_CASES = [
    {
        name: 'what stands on a draft invoice already is not billed again, and the page does not promise to issue it',
        async run(w) {
            const { job } = await jobInRepair(w, 'V1');
            const { job: fresh } = await jobInRepair(w, 'V2');
            await drafted(w, JOB, 'Bill lines', job);
            const known = await w.bills();
            await (0, lost_unit_page_cases_js_1.pages)(w, async ({ p }) => {
                const whole = await p.ask(JOB, job, 'finish_job');
                strict_1.default.equal(whole.status, 200, whole.said);
                strict_1.default.match(whole.said, /A draft invoice exists already with what Bill lines would bill for this jobs, so nothing is billed here, and that draft is not issued by this action\./u);
                strict_1.default.match(whole.said, /No customer invoices is issued here/u);
                strict_1.default.doesNotMatch(whole.said, /It gets its number when you confirm/u);
                const done = await p.yes(JOB, job, whole);
                strict_1.default.equal(done.status, 200, done.said);
                strict_1.default.deepEqual(await w.bills(), known);
                const own = await p.ask(JOB, fresh, 'finish_job');
                strict_1.default.equal(own.status, 200, own.said);
                strict_1.default.doesNotMatch(own.said, /exists already/u);
                strict_1.default.match(own.said, /It gets its number when you confirm/u);
            });
        },
    },
    {
        name: 'a draft invoice that the lines go onto is said before the yes, and all that stands on it is in the total',
        async run(w) {
            const { job } = await jobInRepair(w, 'V3', ['250', '60']);
            const known = new Set((await w.bills()).map(({ id }) => id));
            await drafted(w, JOB, 'Bill lines', job);
            const [bill] = (await w.bills(known)).filter(({ lines }) => lines.some(({ amount }) => Number(amount) === 60));
            // One line is taken off the draft by hand; the other one stays on it.
            const line = bill.lines.find(({ amount }) => Number(amount) === 60);
            await w.world.invoke(`${three_in_one_setup_js_1.TYPES.invoice}_lines_archive`, {
                recordId: line.id,
                expectedRevision: await w.revision(`${three_in_one_setup_js_1.TYPES.invoice}_lines`, line.id),
            });
            await (0, lost_unit_page_cases_js_1.pages)(w, async ({ p }) => {
                const told = await p.ask(JOB, job, 'finish_job');
                strict_1.default.equal(told.status, 200, told.said);
                strict_1.default.match(told.said, EXISTS);
                strict_1.default.match(told.said, /Total CAD 310\.00/u);
            });
        },
    },
];
/** On `LOST_TAXED_STEPS`, where the company's rules name the code of a line. */
exports.CODE_CASES = [
    {
        name: 'the review shows on each line the tax code that the company’s rule gives it, as the issued invoice then has it',
        async run(w) {
            const { rows: [scope], } = await w.admin.query('SELECT tenant_id::text AS t,environment_id::text AS e FROM platform.active_release_pointers LIMIT 1');
            // The case before it in the same company may have entered them.
            if (!(await w.admin.query('SELECT FROM platform.tax_places')).rowCount) {
                await (0, sales_tax_world_js_1.taxCatalog)(w.admin, [scope.t, scope.e, w.company]);
                const rules = (0, tax_rules_world_js_1.taxRules)({
                    app: w.world,
                    pool: w.admin,
                    world: w.world,
                });
                for (const [kind, code] of [
                    ['Rent', 'BOTH'],
                    ['Delivery', 'ONLY-A'],
                    ['Replacement', 'NONE'],
                ])
                    await rules.enter(kind, code);
            }
            const known = new Set((await w.bills()).map(({ id }) => id));
            const rental = await w.out('Codes', await w.unit('Loader W1'), 10, 5, 'CAD', undefined, '09:00', { used_at: 'Place 1' });
            const p = await (0, lost_unit_pages_js_1.lostPages)(w);
            try {
                const told = await p.ask(RENTAL, rental, 'report_lost', {
                    [`value:${agent_world_js_1.NS}:field.${RENTAL}_lost_on`]: w.day(-3),
                });
                strict_1.default.equal(told.status, 200, told.said);
                const codes = (html) => [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gu)]
                    .map(([, row]) => (0, lost_unit_pages_js_1.pageWords)(row).trim())
                    .flatMap((row) => /(11,?300\.00|(?<![\d,.])500\.00|(?<![\d,.])25\.00)[\s\S]*?\b(BOTH|ONLY-A|NONE)\b/u
                    .exec(row)
                    ?.slice(1, 3)
                    .join(' ') ?? [])
                    .sort();
                const expected = ['11300.00 NONE', '25.00 ONLY-A', '500.00 BOTH'];
                strict_1.default.deepEqual(codes(told.html).map((one) => one.replace(',', '')), expected, told.said);
                const done = await p.yes(RENTAL, rental, told);
                strict_1.default.equal(done.status, 200, done.said);
                // What Issue kept beside the invoice is what was read.
                const { rows: kept } = await w.admin.query('SELECT rule_code AS code FROM platform.document_tax_line_rules WHERE line_id=ANY($1::uuid[]) ORDER BY 1', [
                    (await w.bills(known)).flatMap(({ lines }) => lines.map((l) => l.id)),
                ]);
                strict_1.default.deepEqual(kept.map(({ code }) => code), ['BOTH', 'NONE', 'ONLY-A']);
                strict_1.default.doesNotMatch(told.said, /\d{4}-\d{2}-\d{2}T\d{2}|UTC/u);
            }
            finally {
                await p.close();
            }
        },
    },
];
exports.PLACE_CASES = [
    {
        name: 'the place of a lost machine is refused because it is lost, with the day, and opens again once the report is taken back',
        async run(w) {
            const unit = await w.unit('Loader Y1');
            const rental = await w.out('Place', unit, 10);
            await w.report(rental, w.day(-3));
            const yard = (0, node_crypto_1.randomUUID)();
            await w.world.invoke('location_create', {
                recordId: yard,
                relations: {},
                values: {
                    [`${agent_world_js_1.NS}:field.location_code`]: `YARD-${unit.slice(0, 6)}`,
                    [`${agent_world_js_1.NS}:field.location_name`]: 'Second yard',
                    [`${agent_world_js_1.NS}:field.location_type`]: `${agent_world_js_1.NS}:option.warehouse`,
                },
            });
            const p = await (0, lost_unit_pages_js_1.lostPages)(w);
            const place = async () => (await (0, engine_press_js_1.pressOnPage)((form) => p.send(UNIT, unit, form), (0, engine_press_js_1.placedButton)('changeLink', UNIT, 'detail'), { link: `${agent_world_js_1.NS}:relation.${UNIT}_kept_at`, to: yard })).done;
            const day = new Intl.DateTimeFormat('en-GB', {
                dateStyle: 'long',
                timeZone: 'UTC',
            }).format(new Date(w.day(-3)));
            try {
                const lost = await place();
                const words = `This was reported lost on ${day}, so it lies nowhere and its place cannot change. Nothing was changed. Take that report back where it was made; its place can then be changed again.`;
                strict_1.default.ok(lost.said.includes(words), lost.said);
                // The company's own calendar is far ahead of the booking's: it was
                // lost on the day the page of the booking says.
                const calendar = (0, node_crypto_1.randomUUID)();
                const { rows } = await w.admin.query(`INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id)
           SELECT $1,tenant_id,environment_id,$2 FROM platform.active_release_pointers LIMIT 1 RETURNING tenant_id::text AS t`, [calendar, w.company]);
                await w.admin.query(`INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary)
           VALUES ($1,$2,1,'2020-01-01','Pacific/Auckland','00:00')`, [rows[0].t, calendar]);
                const abroad = await place();
                strict_1.default.ok(abroad.said.includes(words), abroad.said);
                await w.undo(rental);
                // It is out again: the reason is another one, and a true one.
                const out = await place();
                strict_1.default.match(out.said, /This is out on a booking/u);
                strict_1.default.doesNotMatch(out.said, /reported lost/u);
            }
            finally {
                await p.close();
            }
        },
    },
];
