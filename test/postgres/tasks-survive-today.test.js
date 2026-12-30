"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-sales-tasks
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const node_child_process_1 = require("node:child_process");
const node_crypto_1 = require("node:crypto");
const node_util_1 = require("node:util");
const pg_1 = __importDefault(require("pg"));
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const erp_process_js_1 = require("../helpers/erp-process.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
// TASKS-SURVIVE-DESIGN-1 proved what a person met when a confirmation page or
// a Task outlived the server process that drew it; TASKS-SURVIVE-1 turned it
// into the test of the new behaviour. The in-process application of the
// order-entry fixture is process A; B is a second server process (its own
// Node process, `startErpProcess`) on the same database; a restart is SIGKILL
// and a fresh process. Every case asserts what the person sees and the
// stored rows, with amounts. A review still dies with its process (S2 stores
// grants) and an unconfirmed Task still does (S3); a confirmed Task's journal
// (0214) lets the person who started it finish it.
const ns = 'northstar.app';
const execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
async function post(base, path, form, cookie) {
    const response = await fetch(new URL(path, base), {
        method: 'POST',
        headers: {
            'content-type': 'application/x-www-form-urlencoded',
            ...(cookie ? { cookie } : {}),
        },
        body: new URLSearchParams(form).toString(),
        redirect: 'manual',
    });
    return {
        status: response.status,
        html: await response.text(),
        cookies: response.headers.getSetCookie(),
    };
}
async function get(base, path, cookie) {
    const response = await fetch(new URL(path, base), {
        headers: cookie ? { cookie } : {},
    });
    return { status: response.status, html: await response.text() };
}
/** The Task token cookie a review response set, as a Cookie header value. */
function taskCookie(response) {
    const set = response.cookies.find((cookie) => cookie.startsWith('northstar-task-'));
    strict_1.default.ok(set, 'the review set no Task cookie');
    strict_1.default.match(set, /; HttpOnly; SameSite=Strict/u);
    return set.split(';')[0];
}
const decode = (value) => value
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&amp;/gu, '&');
/** The hidden fields and action of the first POST form whose button says `button`. */
function form(html, button) {
    for (const match of html.matchAll(/<form[^>]*method="post"[^>]*action="([^"]*)"[^>]*>([\s\S]*?)<\/form>/gu)) {
        if (!new RegExp(`<button[^>]*>${button}</button>`, 'u').test(match[2]))
            continue;
        const fields = {};
        for (const input of match[2].matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu))
            fields[decode(input[1])] = decode(input[2]);
        return { action: decode(match[1]), fields };
    }
    strict_1.default.fail(`no form with a "${button}" button`);
}
function hidden(html, name) {
    const value = new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(html)?.[1];
    strict_1.default.ok(value, `no ${name}: ${html.slice(-1500)}`);
    return value;
}
/** What the page says to the person: its alert and status sentences, as text. */
function said(html) {
    const alerts = [
        ...html.matchAll(/<(?:p|div|section)[^>]*role="(?:alert|status)"[^>]*>([\s\S]*?)<\/(?:p|div|section)>/gu),
    ]
        .map((m) => m[1]
        .replace(/<[^>]+>/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim())
        .filter(Boolean)
        .join(' | ');
    if (alerts)
        return alerts;
    // A page with no alert: its visible words, without styles and scripts.
    return html
        .replace(/<(style|script|head)[\s\S]*?<\/\1>/gu, ' ')
        .replace(/<[^>]+>/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim()
        .slice(0, 300);
}
/** Exact decimals as units of 10^-18. */
function units(value) {
    const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(String(value));
    strict_1.default.ok(match, `not an exact decimal: ${String(value)}`);
    const magnitude = BigInt(`${match[2]}${(match[3] ?? '').padEnd(18, '0')}`);
    return match[1] ? -magnitude : magnitude;
}
async function stored(fixture, local, columns, scoped = true) {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const entity = target.entities.find((value) => value.entityId === `${ns}:entity.${local}`);
    const column = (name) => name.startsWith('relation.')
        ? target.relations.find((value) => value.relationId === `${ns}:${name}`)
            .relationColumn.physicalName
        : name === 'lifecycle'
            ? (0, fulfillment_js_1.fulfillmentColumn)(entity, `derived_state_field.machine.${local}_lifecycle`)
            : name === 'revision' || name === 'archived_at'
                ? name
                : (0, fulfillment_js_1.fulfillmentColumn)(entity, `${local}_${name}`);
    const selected = Object.entries(columns)
        .map(([alias, name]) => `"${column(name)}"::text AS "${alias}"`)
        .join(', ');
    return (await fixture.pool.query(`SELECT record_id::text AS record_id, ${selected}
         FROM ${(0, fulfillment_js_1.fulfillmentTable)(entity)}
        WHERE tenant_id = $1 AND environment_id = $2
          ${scoped ? `AND ${entity.legalEntity.column} = $3 AND archived_at IS NULL` : 'AND $3::text IS NOT NULL'}`, [
        fixture.app.runtime.identity.tenantId,
        fixture.app.runtime.identity.environmentId,
        fixture.scope,
    ])).rows;
}
function databaseUrl(pool) {
    const o = pool.options;
    return `postgresql://${o.user}@${o.host}:${String(o.port)}/${o.database}`;
}
(0, node_test_1.default)('TASKS-SURVIVE-1: a review from another or restarted server is refused as expired and keeps what was typed; a confirmed Task cut by a restart is finished from its record page by the person who started it, each write once', { timeout: 1_500_000 }, async (t) => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const url = databaseUrl(fixture.pool);
        const A = fixture.app.baseUrl;
        const processes = [];
        const start = async () => {
            const started = await (0, erp_process_js_1.startErpProcess)(url, 'order-entry');
            processes.push(started);
            return started;
        };
        try {
            let B = await start();
            const party = async (name) => (await fixture.create('party', { number: name.toUpperCase().replace(/\W/gu, '-'), name }, {}, false)).recordId;
            const partyPath = (recordId) => `/?surface=${encodeURIComponent(`${ns}:surface.party_detail`)}&record=${recordId}`;
            const partyRow = async (recordId) => (await stored(fixture, 'party', { revision: 'revision', archived: 'archived_at' }, false)).find((row) => row.record_id === recordId);
            /** Open the record on `base`, press Archive there: the confirmation page. */
            const reviewArchive = async (base, recordId) => {
                const page = await (await fetch(new URL(partyPath(recordId), base))).text();
                const archive = form(page, 'Archive');
                const review = await post(base, archive.action, archive.fields);
                strict_1.default.match(review.html, /<h1>Confirm Archive<\/h1>/u);
                return form(review.html, 'Confirm Archive');
            };
            /** The refusal a page from another process meets: it says so, keeps what was typed. */
            const expired = (answer, sent) => {
                strict_1.default.equal(answer.status, 409);
                strict_1.default.doesNotMatch(answer.html, /Archive complete/u);
                strict_1.default.match(answer.html, /This review has expired/u);
                // Not the false sentence: nothing changed after the preview.
                strict_1.default.doesNotMatch(answer.html, /Confirmation expired/u);
                const again = form(answer.html, 'Review again');
                const typed = Object.fromEntries(Object.entries(sent).filter(([key]) => key !== 'confirmationGrant'));
                strict_1.default.deepEqual(again.fields, typed, 'a typed value was dropped');
                return again;
            };
            await t.test('a. a confirmation page reviewed on A is refused on B, and after a restart, as an expired review; Review again keeps what was typed; nothing is written until it is confirmed again', async () => {
                const across = await party('Across processes');
                const confirm = await reviewArchive(A, across);
                strict_1.default.ok(confirm.fields.confirmationGrant);
                const onB = await post(B.baseUrl, confirm.action, confirm.fields);
                const again = expired(onB, confirm.fields);
                t.diagnostic(`a1 reviewed on A, confirmed on B: HTTP ${String(onB.status)} "${said(onB.html)}"`);
                strict_1.default.deepEqual(await partyRow(across), {
                    record_id: across,
                    revision: '1',
                    archived: null,
                });
                // Review again on B: a fresh review there, confirmed once.
                const review = await post(B.baseUrl, again.action, again.fields);
                strict_1.default.match(review.html, /<h1>Confirm Archive<\/h1>/u);
                const onBAgain = await post(B.baseUrl, again.action, form(review.html, 'Confirm Archive').fields);
                strict_1.default.match(onBAgain.html, /Archive complete/u);
                strict_1.default.equal((await partyRow(across)).revision, '2');
                // The first page, confirmed where it was drawn, is answered by
                // the receipt of the same request: no second write.
                const onA = await post(A, confirm.action, confirm.fields);
                t.diagnostic(`a1 the first page confirmed on A afterwards: HTTP ${String(onA.status)} "${said(onA.html)}"`);
                strict_1.default.equal((await partyRow(across)).revision, '2');
                const restart = await party('Across a restart');
                const before = await reviewArchive(B.baseUrl, restart);
                await B.kill();
                B = await start();
                const afterRestart = await post(B.baseUrl, before.action, before.fields);
                expired(afterRestart, before.fields);
                t.diagnostic(`a2 reviewed, restarted, confirmed: HTTP ${String(afterRestart.status)} "${said(afterRestart.html)}"`);
                strict_1.default.deepEqual(await partyRow(restart), {
                    record_id: restart,
                    revision: '1',
                    archived: null,
                });
            });
            await t.test('b. a confirm committed whose answer is lost: pressed again on the same process it replays; after a restart it is an expired review, and Review again writes nothing more; one write', async () => {
                const lost = await party('Answer lost');
                const confirm = await reviewArchive(B.baseUrl, lost);
                const first = await post(B.baseUrl, confirm.action, confirm.fields);
                strict_1.default.match(first.html, /Archive complete/u);
                const replay = await post(B.baseUrl, confirm.action, confirm.fields);
                strict_1.default.match(replay.html, /Archive complete/u);
                strict_1.default.equal((await partyRow(lost)).revision, '2');
                // The answer was lost: the process died after the commit.
                await B.kill();
                B = await start();
                const again = await post(B.baseUrl, confirm.action, confirm.fields);
                const reviewAgain = expired(again, confirm.fields);
                t.diagnostic(`b re-pressed after restart: HTTP ${String(again.status)} "${said(again.html)}"`);
                // Review again, and confirm whatever it offers: the request key
                // is the one that committed, so no second write can follow.
                const review = await post(B.baseUrl, reviewAgain.action, reviewAgain.fields);
                const offered = /<button[^>]*>Confirm Archive<\/button>/u.test(review.html)
                    ? await post(B.baseUrl, reviewAgain.action, form(review.html, 'Confirm Archive').fields)
                    : review;
                t.diagnostic(`b reviewed again and confirmed: HTTP ${String(offered.status)} "${said(offered.html)}"`);
                const page = await (await fetch(new URL(partyPath(lost), B.baseUrl))).text();
                strict_1.default.doesNotMatch(page, /<button[^>]*>Archive<\/button>/u);
                const row = await partyRow(lost);
                strict_1.default.equal(row.revision, '2');
                strict_1.default.ok(row.archived);
            });
            // ---- Tasks: the counter sale, five writes behind one Confirm ----
            const input = (local) => `${ns}:input.${local}`;
            const action = `${ns}:action.counter_sale_paid`;
            const shipTo = {
                ship_to_name: 'Picked up at the counter',
                ship_to_street: '100 Industrial Way',
                ship_to_city: 'Calgary',
                ship_to_region: 'AB',
                ship_to_postal_code: 'T2P 0A1',
                ship_to_country: 'Canada',
            };
            const draft = async (quantity) => {
                const order = await fixture.create('sales_order', {
                    customer_party_id: fixture.customer,
                    order_date: new Date().toISOString(),
                    requested_date: null,
                    currency: 'CAD',
                    notes: null,
                    ...shipTo,
                });
                await fixture.create('sales_order_line', {
                    item_id: fixture.item,
                    unit_id: 'EA',
                    line_number: '1',
                    ordered_quantity: quantity,
                    unit_price: '12.5',
                }, { order: order.recordId });
                return order.recordId;
            };
            const orderPath = (recordId) => {
                const target = new URL('http://x/');
                target.searchParams.set('surface', `${ns}:surface.sales_order_detail`);
                target.searchParams.set(`${ns}:parameter.commercial_order_get_legal_entity_scope`, fixture.scope);
                target.searchParams.set('record', recordId);
                return target.pathname + target.search;
            };
            const entries = {
                [input('counter_location')]: fixture.location,
                [input('counter_method')]: `${ns}:option.customer_payment_method_cheque`,
                [input('counter_reference')]: 'CHQ-7',
            };
            const open = async (base, order) => {
                const started = await post(base, orderPath(order), {
                    compositionAction: action,
                });
                return {
                    started,
                    token: /name="taskToken" value="([^"]+)"/u.exec(started.html)?.[1],
                };
            };
            const prepare = (base, order, token) => post(base, orderPath(order), {
                taskToken: token,
                compositionAction: action,
                taskStage: 'prepare',
                ...entries,
            });
            /** Every row the counter sale writes for one order, with amounts. */
            const books = async (order) => {
                const state = (await stored(fixture, 'sales_order', { state: 'lifecycle' })).find((row) => row.record_id === order)?.state;
                const lines = (await stored(fixture, 'sales_order_line', {
                    order: 'relation.sales_order_line_order',
                }))
                    .filter((row) => row.order === order)
                    .map((row) => row.record_id);
                const reserved = (await stored(fixture, 'reservation', {
                    line: 'relation.reservation_order_line',
                    quantity: 'quantity',
                })).filter((row) => lines.includes(row.line));
                const shipped = (await stored(fixture, 'shipment', {
                    order: 'relation.shipment_order',
                    state: 'state',
                })).filter((row) => row.order === order);
                const invoiced = (await stored(fixture, 'customer_invoice', {
                    order: 'relation.customer_invoice_order',
                    total: 'total',
                    balance: 'balance',
                })).filter((row) => row.order === order);
                const paid = (await stored(fixture, 'customer_payment', {
                    invoice: 'relation.customer_payment_invoice',
                    amount: 'amount',
                })).filter((row) => invoiced.some((invoice) => invoice.record_id === row.invoice));
                return {
                    state: state?.replace(`${ns}:state.`, ''),
                    reserved: reserved.map((row) => units(row.quantity)),
                    shipments: shipped.length,
                    invoices: invoiced.map((row) => [
                        units(row.total),
                        units(row.balance),
                    ]),
                    payments: paid.map((row) => units(row.amount)),
                };
            };
            const onHand = async () => (await stored(fixture, 'posted_stock_balance', {
                item: 'item_id',
                location: 'location_id',
                quantity: 'posted_quantity',
            }))
                .filter((row) => row.item === fixture.item && row.location === fixture.location)
                .reduce((total, row) => total + units(row.quantity), 0n);
            await t.test('a. a Task opened on A is unavailable on B, and after a restart; nothing is written', async () => {
                const order = await draft('1');
                const onA = await open(A, order);
                strict_1.default.ok(onA.token, onA.started.html.slice(-1500));
                const onB = await prepare(B.baseUrl, order, onA.token);
                strict_1.default.match(onB.html, /Task unavailable/u);
                t.diagnostic(`Task opened on A, continued on B: "${said(onB.html)}"`);
                const second = await open(B.baseUrl, order);
                strict_1.default.ok(second.token);
                await B.kill();
                B = await start();
                const restarted = await prepare(B.baseUrl, order, second.token);
                strict_1.default.match(restarted.html, /Task unavailable/u);
                t.diagnostic(`Task opened, restarted, continued: "${said(restarted.html)}"`);
                strict_1.default.deepEqual(await books(order), {
                    state: 'sales_order_draft',
                    reserved: [],
                    shipments: 0,
                    invoices: [],
                    payments: [],
                });
            });
            await t.test('b. a Task whose answer is lost after every write committed: pressed again after a restart it is unavailable; opened again it is not offered; one sale', async () => {
                const order = await draft('2');
                const stock = await onHand();
                const opened = await open(B.baseUrl, order);
                const review = await prepare(B.baseUrl, order, opened.token);
                const confirm = {
                    taskToken: opened.token,
                    compositionAction: action,
                    taskStage: 'confirm',
                    preparedId: hidden(review.html, 'preparedId'),
                };
                const done = await post(B.baseUrl, orderPath(order), confirm);
                strict_1.default.match(done.html, /Counter sale: take payment: done/u);
                await B.kill();
                B = await start();
                const again = await post(B.baseUrl, orderPath(order), confirm);
                strict_1.default.match(again.html, /Task unavailable/u);
                const reopened = await open(B.baseUrl, order);
                t.diagnostic(`sale committed, answer lost, pressed again: "${said(again.html)}"; opened again: HTTP ${String(reopened.started.status)} "${said(reopened.started.html)}"`);
                // If the sale were ever offered again, the person would press
                // through it: drive it, and judge the books, not the offer.
                if (reopened.token) {
                    const second = await prepare(B.baseUrl, order, reopened.token);
                    const preparedId = /name="preparedId" value="([^"]+)"/u.exec(second.html)?.[1];
                    if (preparedId)
                        await post(B.baseUrl, orderPath(order), {
                            taskToken: reopened.token,
                            compositionAction: action,
                            taskStage: 'confirm',
                            preparedId,
                        });
                }
                strict_1.default.deepEqual(await books(order), {
                    state: 'sales_order_released',
                    reserved: [units('2')],
                    shipments: 1,
                    invoices: [[units('25'), 0n]],
                    payments: [units('25')],
                }, 'a second counter sale was posted for one order');
                strict_1.default.equal(await onHand(), stock - units('2'), 'a second counter sale moved stock');
                strict_1.default.equal(reopened.token, undefined, 'a committed counter sale was offered again');
            });
            // ---- TASKS-SURVIVE-1 S1: the Task journal and "Finish <task>" ----
            // The kill points below sell more than the fixture's opening stock.
            {
                const recordId = (0, node_crypto_1.randomUUID)();
                const restock = await fixture.create('inventory_transaction', {
                    effective_at: new Date().toISOString(),
                    reason_code: 'SETUP',
                    reason_narrative: 'More stock for the kill points',
                    type: `${ns}:option.inventory_transaction_type_adjustment`,
                    actor_id: 'tasks-survive',
                    recorded_at: new Date().toISOString(),
                    source_id: recordId,
                    source_type: 'inventoryTransaction',
                    state: `${ns}:option.inventory_transaction_state_draft`,
                }, {}, true, recordId);
                await fixture.create('inventory_transaction_line', {
                    from_location_id: null,
                    to_location_id: fixture.location,
                    item_id: fixture.item,
                    line_number: '1',
                    quantity: '100',
                    unit_id: 'EA',
                }, { transaction: restock.recordId });
                await fixture.invoke('inventory_transaction_post', {
                    recordId: restock.recordId,
                    expectedRevision: restock.revision,
                });
            }
            const label = 'Counter sale: take payment';
            const manager = 'northstar-demo-actor=manager';
            const finishButton = new RegExp(`<button[^>]*>Finish ${label}</button>`, 'u');
            /**
             * Confirm a counter sale on B and kill B while one write waits on a
             * lock the test holds (`table`, `event`, `when`); start a fresh B.
             * Returns the Task token and the cookie the review set.
             */
            const killDuring = async (order, table, event, when, endHeldStatement = true) => {
                await fixture.pool.query(`
            CREATE FUNCTION public.tasks_survive_hold() RETURNS trigger
            LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
            BEGIN PERFORM pg_advisory_xact_lock_shared(774411); RETURN NEW; END $$;
            GRANT EXECUTE ON FUNCTION public.tasks_survive_hold() TO PUBLIC;
            CREATE TRIGGER tasks_survive_hold BEFORE ${event} ON ${table}
              FOR EACH ROW WHEN (${when}) EXECUTE FUNCTION public.tasks_survive_hold();`);
                const holder = await fixture.pool.connect();
                try {
                    await holder.query('SELECT pg_advisory_lock(774411)');
                    const opened = await open(B.baseUrl, order);
                    strict_1.default.ok(opened.token, opened.started.html.slice(-1500));
                    const review = await prepare(B.baseUrl, order, opened.token);
                    const cookie = taskCookie(review);
                    strict_1.default.equal(cookie.split('=')[1], opened.token);
                    const confirming = post(B.baseUrl, orderPath(order), {
                        taskToken: opened.token,
                        compositionAction: action,
                        taskStage: 'confirm',
                        preparedId: hidden(review.html, 'preparedId'),
                    }).catch((error) => ({
                        status: 0,
                        html: String(error),
                        cookies: [],
                    }));
                    let waiting = 0;
                    for (let i = 0; i < 600 && !waiting; i++) {
                        await new Promise((resolve) => setTimeout(resolve, 100));
                        waiting = (await fixture.pool.query(`SELECT count(*)::int AS n FROM pg_stat_activity
                    WHERE wait_event_type = 'Lock' AND wait_event = 'advisory'`)).rows[0].n;
                    }
                    strict_1.default.equal(waiting, 1, `the Task never reached the held ${event} on ${table} (${when})`);
                    await B.kill();
                    const lost = await confirming;
                    strict_1.default.equal(lost.status, 0, 'the killed process answered');
                    // BATCH-249D: a journal boundary is one statement sent outside a
                    // transaction of its own; a statement the database already holds
                    // would still commit after its process died. The held statement's
                    // backend is ended too, so the cut lands exactly where it says:
                    // before the journal recorded it (an explicit transaction rolled
                    // back on the dead connection the same way before).
                    if (endHeldStatement)
                        await holder.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity
                  WHERE wait_event_type = 'Lock' AND wait_event = 'advisory' AND pid <> pg_backend_pid()`);
                    return { token: opened.token, cookie };
                }
                finally {
                    await holder.query('SELECT pg_advisory_unlock(774411)');
                    holder.release();
                    await fixture.pool.query(`DROP TRIGGER tasks_survive_hold ON ${table};
               DROP FUNCTION public.tasks_survive_hold();`);
                    B = await start();
                }
            };
            /** The record page's Finish, pressed by the person holding `cookie`. */
            const finishFromRecord = async (order, cookie) => {
                const page = await get(B.baseUrl, orderPath(order), cookie);
                strict_1.default.match(page.html, /Unfinished task/u);
                strict_1.default.match(page.html, finishButton);
                const finish = form(page.html, `Finish ${label}`);
                const done = await post(B.baseUrl, finish.action, { ...finish.fields, taskStage: 'finish' }, cookie);
                strict_1.default.match(done.html, /Counter sale: take payment: done/u, `Finish did not finish: ${said(done.html)}`);
                // Done: the cookie is cleared and nothing is left on the record.
                strict_1.default.ok(done.cookies.some((set) => set.startsWith(`${cookie.split('=')[0]}=;`) &&
                    /Max-Age=0/u.test(set)), 'the finished Task kept its cookie');
                const after = await get(B.baseUrl, orderPath(order), cookie);
                strict_1.default.doesNotMatch(after.html, /Unfinished task/u);
                return done;
            };
            const sold = (quantity) => ({
                state: 'sales_order_released',
                reserved: [units(quantity)],
                shipments: 1,
                invoices: [[units(String(12.5 * Number(quantity))), 0n]],
                payments: [units(String(12.5 * Number(quantity)))],
            });
            const journalOf = async (order) => (await fixture.pool.query(`SELECT j.run_count, j.next_run, j.run_labels,
                      (SELECT count(*)::int FROM platform.task_journal_steps s WHERE s.token_digest = j.token_digest) AS steps,
                      octet_length(j.frame::text) + coalesce((SELECT sum(octet_length(s.input::text) + coalesce(octet_length(s.produced::text), 0))::int
                        FROM platform.task_journal_steps s WHERE s.token_digest = j.token_digest), 0) AS size
                 FROM platform.task_journals j WHERE j.record_id = $1`, [order])).rows[0];
            await t.test('c. a Task killed while its shipment write waits: the record page says who started it and which steps are done; another person cannot finish it; the person who started it finishes it with exactly the remaining steps, once', async () => {
                const order = await draft('3');
                const stock = await onHand();
                const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
                const shipment = target.entities.find((value) => value.entityId === `${ns}:entity.shipment`);
                const { cookie, token } = await killDuring(order, (0, fulfillment_js_1.fulfillmentTable)(shipment), 'INSERT', 'true');
                const half = await books(order);
                t.diagnostic(`killed before the shipment: ${JSON.stringify(half, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))}`);
                // Confirmed and reserved; never shipped, invoiced or paid.
                strict_1.default.deepEqual(half, {
                    state: 'sales_order_released',
                    reserved: [units('3')],
                    shipments: 0,
                    invoices: [],
                    payments: [],
                });
                strict_1.default.equal(await onHand(), stock);
                // Not offered as a new sale: the record page offers to finish it.
                const reopened = await open(B.baseUrl, order);
                strict_1.default.equal(reopened.token, undefined, 'the half-done counter sale was offered again');
                const mine = await get(B.baseUrl, orderPath(order), cookie);
                strict_1.default.match(mine.html, /was started by you/u);
                strict_1.default.match(mine.html, /Still to do: [^<]*\./u);
                strict_1.default.match(mine.html, finishButton);
                t.diagnostic(`the person who started it opens the order: "${said(mine.html)}"`);
                // Another person sees who started it and what is done, and cannot finish it.
                const theirs = await get(B.baseUrl, orderPath(order), manager);
                strict_1.default.match(theirs.html, /was started by another person/u);
                strict_1.default.match(theirs.html, /Done: [^<]+\./u);
                strict_1.default.match(theirs.html, /Only another person can finish it\./u);
                strict_1.default.doesNotMatch(theirs.html, finishButton, 'another person was offered Finish');
                strict_1.default.doesNotMatch(theirs.html, /CHQ-7/u, 'the record page showed a typed value');
                t.diagnostic(`another person opens the order: "${said(theirs.html)}"`);
                // BATCH-249B (P1): the cookie's name carries the person (M2), so
                // the manager's request would never find it; the token is posted
                // explicitly, so that the database's person check is what answers.
                const stolen = await post(B.baseUrl, orderPath(order), {
                    compositionAction: action,
                    taskStage: 'finish',
                    taskToken: token,
                }, `${manager}; ${cookie}`);
                strict_1.default.doesNotMatch(stolen.html, /: done/u, 'another person finished the task');
                strict_1.default.doesNotMatch(stolen.html, /CHQ-7/u);
                t.diagnostic(`another person presses Finish with the cookie: HTTP ${String(stolen.status)} "${said(stolen.html)}"`);
                strict_1.default.deepEqual(await books(order), half, 'another person finished the task');
                // The person who started it finishes it: exactly the rest, once.
                const done = await finishFromRecord(order, cookie);
                t.diagnostic(`Finish: "${said(done.html)}"`);
                strict_1.default.deepEqual(await books(order), sold('3'));
                strict_1.default.equal(await onHand(), stock - units('3'));
                // Pressed again: nothing more is written.
                await post(B.baseUrl, orderPath(order), { compositionAction: action, taskStage: 'finish' }, cookie);
                strict_1.default.deepEqual(await books(order), sold('3'), 'Finish wrote twice');
                strict_1.default.equal(await onHand(), stock - units('3'));
            });
            await t.test('d. a Task killed after each of its writes committed, before the journal recorded it: finished from the record page, every write happens once', async () => {
                let runs = Number.POSITIVE_INFINITY;
                let largest = 0;
                for (let k = 0; k < runs; k++) {
                    const order = await draft('1');
                    const stock = await onHand();
                    const { cookie } = await killDuring(order, 'platform.task_journal_steps', 'UPDATE', `NEW.run = ${String(k)} AND OLD.committed_at IS NULL`);
                    const journal = await journalOf(order);
                    strict_1.default.ok(journal, `no journal after write ${String(k)}`);
                    runs = journal.run_count;
                    largest = Math.max(largest, journal.size);
                    strict_1.default.equal(journal.next_run, k);
                    strict_1.default.equal(journal.steps, k + 1);
                    await finishFromRecord(order, cookie);
                    strict_1.default.deepEqual(await books(order), sold('1'), `killed after write ${String(k + 1)} (${journal.run_labels[k]})`);
                    strict_1.default.equal(await onHand(), stock - units('1'));
                    t.diagnostic(`killed after write ${String(k + 1)} of ${String(runs)} (${journal.run_labels[k]}): finished, one sale`);
                }
                t.diagnostic(`largest journal of a one-line counter sale: ${String(largest)} bytes of 262144`);
            });
            await t.test('e. the sweep erases a journal no step of which started, and never a half-done Task', async () => {
                // BATCH-249D: the opening and the first step's input are one
                // statement; cut before it committed, nothing is left.
                const cut = await draft('1');
                await killDuring(cut, 'platform.task_journal_steps', 'INSERT', 'NEW.run = 0');
                strict_1.default.equal(await journalOf(cut), undefined, 'a cut opening left a journal');
                // A journal no step of which started (written before BATCH-249D,
                // or by any later caller of the open function), made directly.
                const unstarted = await draft('1');
                {
                    const client = await fixture.pool.connect();
                    try {
                        // The person and release of this fixture's last confirmed write.
                        const seen = (await client.query(`SELECT tenant_id, environment_id, principal_id, release_id::text
                       FROM platform.semantic_operation_receipts ORDER BY recorded_at DESC LIMIT 1`)).rows[0];
                        strict_1.default.ok(seen, 'no receipt to take the identity from');
                        await client.query('BEGIN');
                        await client.query('SET LOCAL ROLE north_star_runtime');
                        await client.query(`SELECT set_config('north_star.tenant_id', $1, true),
                          set_config('north_star.environment_id', $2, true),
                          set_config('north_star.principal_id', $3, true)`, [seen.tenant_id, seen.environment_id, seen.principal_id]);
                        await client.query(`SELECT platform.task_journal_open($1, NULL, NULL, $2, 0, 'unstarted', $3, $4, 'Counter sale',
                     '["one","two"]'::jsonb, '{"keys":[]}'::jsonb)`, [
                            `${(0, node_crypto_1.randomUUID)()}${(0, node_crypto_1.randomUUID)()}`,
                            seen.release_id,
                            action,
                            unstarted,
                        ]);
                        await client.query('COMMIT');
                    }
                    catch (error) {
                        await client.query('ROLLBACK').catch(() => undefined);
                        throw error;
                    }
                    finally {
                        client.release();
                    }
                }
                const half = await draft('1');
                const stock = await onHand();
                // Its first write committed; the journal never recorded it.
                const { cookie } = await killDuring(half, 'platform.task_journal_steps', 'UPDATE', 'NEW.run = 0 AND OLD.committed_at IS NULL');
                strict_1.default.equal((await journalOf(unstarted))?.steps, 0);
                strict_1.default.equal((await journalOf(half))?.next_run, 0);
                strict_1.default.equal((await journalOf(half))?.steps, 1);
                // Two hours pass on the database clock the sweep reads.
                await fixture.pool.query(`UPDATE platform.task_journals SET touched_at = touched_at - interval '2 hours',
                      started_at = started_at - interval '2 hours'
                WHERE record_id = ANY($1)`, [[unstarted, half]]);
                const client = await fixture.pool.connect();
                try {
                    await client.query('SET ROLE north_star_runtime');
                    await strict_1.default.rejects(client.query('SELECT platform.task_journal_sweep(100)'), /permission denied/u);
                    await client.query('RESET ROLE');
                    await client.query('SET ROLE north_star_workflow_worker');
                    const swept = (await client.query('SELECT platform.task_journal_sweep(100) AS n')).rows[0].n;
                    t.diagnostic(`the sweep erased ${String(swept)} journal(s)`);
                    strict_1.default.ok(swept >= 1);
                }
                finally {
                    await client.query('RESET ROLE');
                    client.release();
                }
                strict_1.default.equal(await journalOf(unstarted), undefined, 'the sweep kept a journal no step of which started');
                strict_1.default.ok(await journalOf(half), 'the sweep erased a half-done Task');
                await finishFromRecord(half, cookie);
                strict_1.default.deepEqual(await books(half), sold('1'), 'the books do not hold exactly one sale');
                strict_1.default.equal(await onHand(), stock - units('1'));
            });
            await t.test("f. a half-done Task's typed values are returned only to the person who started it, presenting its token", async () => {
                const order = await draft('1');
                const { token, cookie } = await killDuring(order, 'platform.task_journal_steps', 'UPDATE', 'NEW.run = 3 AND OLD.committed_at IS NULL');
                const starter = (await fixture.pool.query('SELECT principal_id::text AS principal FROM platform.task_journals WHERE record_id = $1', [order])).rows[0].principal;
                const { tenantId, environmentId } = fixture.app.runtime.identity;
                const client = await fixture.pool.connect();
                const as = async (principal, sql, values) => {
                    await client.query('BEGIN');
                    try {
                        await client.query('SET LOCAL ROLE north_star_runtime');
                        await client.query(`SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
                          set_config('north_star.principal_id',$3,true)`, [tenantId, environmentId, principal]);
                        return (await client.query(sql, values)).rows;
                    }
                    finally {
                        await client.query('ROLLBACK');
                    }
                };
                try {
                    for (const table of ['task_journals', 'task_journal_steps'])
                        await strict_1.default.rejects(as(starter, `SELECT * FROM platform.${table}`, []), /permission denied/u);
                    const status = await as('00000000-0000-4000-8000-0000000000aa', 'SELECT * FROM platform.task_journal_on_record($1)', [order]);
                    strict_1.default.equal(status.length, 1);
                    strict_1.default.doesNotMatch(JSON.stringify(status), /CHQ-7/u, 'the record status returned a typed value');
                    const claim = (principal, presented) => as(principal, 'SELECT platform.task_journal_claim($1, NULL) AS v', [presented]).then((rows) => rows[0].v);
                    strict_1.default.equal(await claim(starter, 'x'.repeat(43)), null);
                    strict_1.default.equal(await claim('00000000-0000-4000-8000-0000000000aa', token), null, 'another person was given the typed values');
                    strict_1.default.match(JSON.stringify(await claim(starter, token)), /CHQ-7/u);
                }
                finally {
                    client.release();
                }
                await finishFromRecord(order, cookie);
                strict_1.default.deepEqual(await books(order), sold('1'), 'the books do not hold exactly one sale');
            });
            /** Run `sql` as `principal` on the runtime login, rolled back. */
            const asPerson = async (principal, sql, values) => {
                const { tenantId, environmentId } = fixture.app.runtime.identity;
                const client = await fixture.pool.connect();
                try {
                    await client.query('BEGIN');
                    await client.query('SET LOCAL ROLE north_star_runtime');
                    await client.query(`SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
                      set_config('north_star.principal_id',$3,true)`, [tenantId, environmentId, principal]);
                    return (await client.query(sql, values))
                        .rows;
                }
                finally {
                    await client.query('ROLLBACK').catch(() => undefined);
                    client.release();
                }
            };
            const journalRow = async (order) => (await fixture.pool.query(`SELECT j.journal_id::text, j.principal_id::text AS principal, j.next_run,
                      (SELECT count(*)::int FROM platform.task_journal_steps s WHERE s.token_digest = j.token_digest) AS steps
                 FROM platform.task_journals j WHERE j.record_id = $1`, [order])).rows[0];
            const dismissals = async (order) => (await fixture.pool.query(`SELECT dismissed_by::text AS by, steps_done AS done, steps_never AS never, steps_unknown AS unknown
                 FROM platform.task_journal_dismissals WHERE record_id = $1`, [order])).rows;
            const dismissButton = new RegExp(`<button[^>]*>Dismiss ${label}</button>`, 'u');
            await t.test('h. BATCH-249B (P2): a Dismiss while the Task is running changes nothing, the database refuses it too, and the Task then completes once', async () => {
                const order = await draft('2');
                const stock = await onHand();
                const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
                const shipment = target.entities.find((value) => value.entityId === `${ns}:entity.shipment`);
                await fixture.pool.query(`
              CREATE FUNCTION public.tasks_survive_hold() RETURNS trigger
              LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
              BEGIN PERFORM pg_advisory_xact_lock_shared(774413); RETURN NEW; END $$;
              GRANT EXECUTE ON FUNCTION public.tasks_survive_hold() TO PUBLIC;
              CREATE TRIGGER tasks_survive_hold BEFORE INSERT ON ${(0, fulfillment_js_1.fulfillmentTable)(shipment)}
                FOR EACH ROW EXECUTE FUNCTION public.tasks_survive_hold();`);
                const holder = await fixture.pool.connect();
                let confirming;
                try {
                    await holder.query('SELECT pg_advisory_lock(774413)');
                    // Session 1: the starter confirms; the Task waits at its shipment.
                    const opened = await open(B.baseUrl, order);
                    strict_1.default.ok(opened.token);
                    const review = await prepare(B.baseUrl, order, opened.token);
                    confirming = post(B.baseUrl, orderPath(order), {
                        taskToken: opened.token,
                        compositionAction: action,
                        taskStage: 'confirm',
                        preparedId: hidden(review.html, 'preparedId'),
                    });
                    let waiting = 0;
                    for (let i = 0; i < 600 && !waiting; i++) {
                        await new Promise((resolve) => setTimeout(resolve, 100));
                        waiting = (await fixture.pool.query(`SELECT count(*)::int AS n FROM pg_stat_activity
                      WHERE wait_event_type = 'Lock' AND wait_event = 'advisory'`)).rows[0].n;
                    }
                    strict_1.default.equal(waiting, 1, 'the Task never reached its shipment');
                    const before = await journalRow(order);
                    strict_1.default.ok(before, 'the running Task has no journal');
                    // Session 2: the same person in another tab, and an editor.
                    for (const [who, cookie] of [
                        ['the starter in another tab', undefined],
                        ['an editor', manager],
                    ]) {
                        const page = await get(B.baseUrl, orderPath(order), cookie);
                        strict_1.default.match(page.html, /is still running/u);
                        strict_1.default.doesNotMatch(page.html, dismissButton, `Dismiss was offered to ${who} while the Task was running`);
                        const pressed = await post(B.baseUrl, orderPath(order), {
                            compositionAction: action,
                            taskJournal: before.journal_id,
                            taskStage: 'dismissConfirm',
                        }, cookie);
                        strict_1.default.match(said(pressed.html), /is still running\. Nothing was dismissed/u, `a Dismiss by ${who} during the run: ${said(pressed.html)}`);
                        t.diagnostic(`${who} presses Dismiss during the run: "${said(pressed.html)}"`);
                    }
                    // The database is the guard, not the page.
                    await strict_1.default.rejects(asPerson(before.principal, 'SELECT platform.task_journal_dismiss($1::uuid, NULL, true, $2) AS v', [before.journal_id, 'Direct caller']), /taskJournal\.running/u, 'the database dismissed a running Task');
                    strict_1.default.deepEqual(await journalRow(order), before, 'a Dismiss during the run changed the journal');
                    strict_1.default.deepEqual(await dismissals(order), []);
                }
                finally {
                    await holder.query('SELECT pg_advisory_unlock(774413)');
                    holder.release();
                    await fixture.pool.query(`DROP TRIGGER tasks_survive_hold ON ${(0, fulfillment_js_1.fulfillmentTable)(shipment)};
                 DROP FUNCTION public.tasks_survive_hold();`);
                }
                const done = await confirming;
                strict_1.default.match(done.html, /Counter sale: take payment: done/u, `the Task did not complete after the refused Dismiss: ${said(done.html)}`);
                strict_1.default.deepEqual(await books(order), sold('2'));
                strict_1.default.equal(await onHand(), stock - units('2'));
                strict_1.default.equal(await journalRow(order), undefined);
                strict_1.default.deepEqual(await dismissals(order), []);
            });
            await t.test("i. BATCH-249B: a person who may not edit the record cannot dismiss another person's unfinished Task, on the page or in the database; once they may, the cut step is listed done from its receipt", async () => {
                const order = await draft('1');
                await killDuring(order, 'platform.task_journal_steps', 'UPDATE', 'NEW.run = 0 AND OLD.committed_at IS NULL');
                // Disclosed fixture state: the two-minute window passes on the
                // database clock the guard reads.
                await fixture.pool.query(`UPDATE platform.task_journals SET touched_at = touched_at - interval '3 minutes' WHERE record_id = $1`, [order]);
                const before = await journalRow(order);
                strict_1.default.ok(before);
                // Disclosed fixture state: the demo roles lose the sales order
                // edit for this check only.
                const narrowed = await fixture.pool.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at = clock_timestamp()
                 FROM platform.current_policy_roles r
                WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                  AND r.role_key LIKE 'local-demo-%' AND g.revoked_at IS NULL AND g.permission_id = $1
               RETURNING g.role_id::text`, [`${ns}:permission.sales_order_update`]);
                strict_1.default.ok((narrowed.rowCount ?? 0) >= 1);
                try {
                    const page = await get(B.baseUrl, orderPath(order), manager);
                    strict_1.default.match(page.html, /was started by another person/u);
                    strict_1.default.doesNotMatch(page.html, dismissButton, 'Dismiss was offered to a person who may not edit the record');
                    const pressed = await post(B.baseUrl, orderPath(order), {
                        compositionAction: action,
                        taskJournal: before.journal_id,
                        taskStage: 'dismissConfirm',
                    }, manager);
                    strict_1.default.match(said(pressed.html), /Only the person who started this task, or someone who may edit this record, can dismiss it\./u, said(pressed.html));
                    t.diagnostic(`a person who may not edit presses Dismiss: "${said(pressed.html)}"`);
                }
                finally {
                    await fixture.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
                  WHERE role_id = ANY($1::uuid[]) AND permission_id = $2`, [
                        narrowed.rows.map((row) => row.role_id),
                        `${ns}:permission.sales_order_update`,
                    ]);
                }
                // In the database: another person, not said to be an editor.
                strict_1.default.equal((await asPerson('00000000-0000-4000-8000-0000000000aa', 'SELECT platform.task_journal_dismiss($1::uuid, NULL, false, $2) AS v', [before.journal_id, 'Not an editor']))[0].v, null, 'a person who may not edit dismissed the Task in the database');
                strict_1.default.deepEqual(await journalRow(order), before, 'a person who may not edit dismissed the Task');
                strict_1.default.deepEqual(await dismissals(order), []);
                // Now an editor: the step cut before the journal recorded it is
                // listed done from its receipt; nothing is undone.
                const page = await get(B.baseUrl, orderPath(order), manager);
                const review = await post(B.baseUrl, form(page.html, `Dismiss ${label}`).action, {
                    ...form(page.html, `Dismiss ${label}`).fields,
                    taskStage: 'dismiss',
                }, manager);
                const confirmed = await post(B.baseUrl, form(review.html, 'Dismiss task').action, {
                    ...form(review.html, 'Dismiss task').fields,
                    taskStage: 'dismissConfirm',
                }, manager);
                strict_1.default.match(said(confirmed.html), /was dismissed/u, said(confirmed.html));
                const audit = await dismissals(order);
                strict_1.default.equal(audit.length, 1);
                strict_1.default.equal(audit[0].done.length, 1, JSON.stringify(audit));
                strict_1.default.deepEqual(audit[0].unknown, []);
                strict_1.default.equal(await journalRow(order), undefined);
            });
            await t.test('j. BATCH-249B: the journal frame of a counter sale measured against the 256 KB limit: 50 lines fit and finish once; the most lines the form admits (100) are over the limit and refused in plain words before anything is posted, never run without a journal', async () => {
                // Stock for 150 lines of one each.
                const recordId = (0, node_crypto_1.randomUUID)();
                const restock = await fixture.create('inventory_transaction', {
                    effective_at: new Date().toISOString(),
                    reason_code: 'SETUP',
                    reason_narrative: 'Stock for the frame measurement',
                    type: `${ns}:option.inventory_transaction_type_adjustment`,
                    actor_id: 'tasks-survive',
                    recorded_at: new Date().toISOString(),
                    source_id: recordId,
                    source_type: 'inventoryTransaction',
                    state: `${ns}:option.inventory_transaction_state_draft`,
                }, {}, true, recordId);
                await fixture.create('inventory_transaction_line', {
                    from_location_id: null,
                    to_location_id: fixture.location,
                    item_id: fixture.item,
                    line_number: '1',
                    quantity: '150',
                    unit_id: 'EA',
                }, { transaction: restock.recordId });
                await fixture.invoke('inventory_transaction_post', {
                    recordId: restock.recordId,
                    expectedRevision: restock.revision,
                });
                const linesOrder = async (lines) => {
                    const order = (await fixture.create('sales_order', {
                        customer_party_id: fixture.customer,
                        order_date: new Date().toISOString(),
                        requested_date: null,
                        currency: 'CAD',
                        // The longest note the form admits.
                        notes: 'N'.repeat(1000),
                        ...shipTo,
                    })).recordId;
                    for (let line = 1; line <= lines; line++)
                        await fixture.create('sales_order_line', {
                            item_id: fixture.item,
                            unit_id: 'EA',
                            line_number: String(line),
                            ordered_quantity: '1',
                            unit_price: '12.5',
                        }, { order });
                    return order;
                };
                const reviewed = async (order) => {
                    const opened = await open(B.baseUrl, order);
                    strict_1.default.ok(opened.token, said(opened.started.html));
                    const review = await prepare(B.baseUrl, order, opened.token);
                    strict_1.default.doesNotMatch(review.html, /Enter at most/u, 'the form refused the lines');
                    return {
                        taskToken: opened.token,
                        compositionAction: action,
                        taskStage: 'confirm',
                        preparedId: hidden(review.html, 'preparedId'),
                    };
                };
                // 50 lines: the first step is held so the journal is measured as
                // written; then the Task finishes, once.
                const fifty = await linesOrder(50);
                const stock = await onHand();
                const confirm = await reviewed(fifty);
                await fixture.pool.query(`
              CREATE FUNCTION public.tasks_survive_hold() RETURNS trigger
              LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
              BEGIN PERFORM pg_advisory_xact_lock_shared(774414); RETURN NEW; END $$;
              GRANT EXECUTE ON FUNCTION public.tasks_survive_hold() TO PUBLIC;
              CREATE TRIGGER tasks_survive_hold BEFORE UPDATE ON platform.task_journal_steps
                FOR EACH ROW WHEN (NEW.run = 0) EXECUTE FUNCTION public.tasks_survive_hold();`);
                // BATCH-249D: the opening and the first step's input commit in one
                // statement; the measurement waits at the next boundary, where
                // the first run is recorded done.
                const holder = await fixture.pool.connect();
                let confirming;
                let measured;
                try {
                    await holder.query('SELECT pg_advisory_lock(774414)');
                    let settled = false;
                    confirming = post(B.baseUrl, orderPath(fifty), confirm).finally(() => {
                        settled = true;
                    });
                    for (let i = 0; i < 1200 && !settled && !measured; i++) {
                        await new Promise((resolve) => setTimeout(resolve, 100));
                        measured = (await fixture.pool.query(`SELECT octet_length(frame::text) + octet_length(run_labels::text) AS frame, run_count AS runs
                       FROM platform.task_journals WHERE record_id = $1`, [fifty])).rows[0];
                    }
                }
                finally {
                    await holder.query('SELECT pg_advisory_unlock(774414)');
                    holder.release();
                    await fixture.pool.query(`DROP TRIGGER tasks_survive_hold ON platform.task_journal_steps;
                 DROP FUNCTION public.tasks_survive_hold();`);
                }
                const done = await confirming;
                strict_1.default.ok(measured, `no journal for 50 lines: ${said(done.html)}`);
                t.diagnostic(`a 50-line counter sale (1000-character note): frame and labels ${String(measured.frame)} bytes of 262144 (${String(Math.round(measured.frame / 50))} per line), ${String(measured.runs)} steps`);
                strict_1.default.ok(measured.frame <= 262144);
                strict_1.default.match(done.html, /Counter sale: take payment: done/u, said(done.html));
                const sale = await books(fifty);
                strict_1.default.equal(sale.state, 'sales_order_released');
                strict_1.default.equal(sale.reserved.length, 50);
                strict_1.default.equal(sale.shipments, 1);
                strict_1.default.deepEqual(sale.payments, [units('625')]);
                strict_1.default.equal(await onHand(), stock - units('50'));
                // 100 lines, the most the form admits: over the limit. Refused at
                // Confirm in plain words; nothing is posted and no journal stays.
                const hundred = await linesOrder(100);
                const before = await books(hundred);
                const hundredStock = await onHand();
                const refused = await post(B.baseUrl, orderPath(hundred), await reviewed(hundred));
                t.diagnostic(`a 100-line counter sale: "${said(refused.html)}"`);
                strict_1.default.deepEqual(await books(hundred), before, 'a Task over the journal limit posted a step');
                strict_1.default.match(said(refused.html), /This task is too large to keep its progress safe\. Confirm fewer lines at a time\. What you entered is kept\./u);
                strict_1.default.doesNotMatch(refused.html, /: done/u);
                strict_1.default.equal(before.reserved.length, 0);
                strict_1.default.equal(await onHand(), hundredStock);
                strict_1.default.equal((await fixture.pool.query('SELECT 1 FROM platform.task_journals WHERE record_id = $1', [hundred])).rowCount, 0, 'a refused Task left a journal');
            });
            await t.test("g. an oversized and a refused journal write leave no typed value in the PostgreSQL log or in the server processes' output", async () => {
                const marker = `TYPED-${String(Date.now())}-VALUE`;
                const { tenantId, environmentId, principalId } = fixture.app.runtime.identity;
                await fixture.pool.query(`ALTER SYSTEM SET log_statement = 'all'`);
                await fixture.pool.query('SELECT pg_reload_conf()');
                const o = fixture.pool.options;
                const runtime = new pg_1.default.Client({
                    host: o.host,
                    port: o.port,
                    database: o.database,
                    user: 'north_star_runtime',
                });
                await runtime.connect();
                try {
                    for (const setting of [
                        'log_parameter_max_length',
                        'log_parameter_max_length_on_error',
                    ])
                        strict_1.default.equal((await runtime.query(`SHOW ${setting}`)).rows[0][setting], '0', `the runtime login logs bind parameters (${setting})`);
                    const inContext = async (sql, values) => {
                        await runtime.query('BEGIN');
                        try {
                            await runtime.query(`SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
                            set_config('north_star.principal_id',$3,true)`, [tenantId, environmentId, principalId]);
                            return await runtime.query(sql, values);
                        }
                        finally {
                            await runtime.query('ROLLBACK');
                        }
                    };
                    await strict_1.default.rejects(inContext(`SELECT platform.task_journal_open($1,NULL,NULL,'release',1,'surface','action','record','label','["one"]'::jsonb,$2::jsonb)`, [
                        't'.repeat(43),
                        JSON.stringify({
                            typed: marker.repeat(Math.ceil(270000 / marker.length)),
                        }),
                    ]), (error) => error.message === 'taskJournal.tooLarge' &&
                        !`${error.detail ?? ''}`.includes(marker));
                    await strict_1.default.rejects(
                    // BATCH-249E: the step write names its attempt (a fifth
                    // argument), so a refusal is recorded only by that attempt.
                    inContext('SELECT platform.task_journal_step($1,NULL,0,$2::jsonb,$3::uuid)', [
                        'u'.repeat(43),
                        JSON.stringify({ typed: marker }),
                        '00000000-0000-4000-8000-000000000249',
                    ]), (error) => error.message === 'taskJournal.refused');
                }
                finally {
                    await runtime.end();
                    await fixture.pool.query('ALTER SYSTEM RESET log_statement');
                    await fixture.pool.query('SELECT pg_reload_conf()');
                }
                const logs = await execFileAsync('docker', ['logs', fixture.containerName], { maxBuffer: 1 << 28 });
                const log = `${logs.stdout}${logs.stderr}`;
                strict_1.default.match(log, /task_journal_open/u, 'the statements were not logged');
                strict_1.default.ok(!log.includes(marker), 'a typed value reached the PostgreSQL log');
                strict_1.default.ok(!log.includes('CHQ-7'), 'a typed value reached the PostgreSQL log');
                for (const running of processes) {
                    strict_1.default.ok(!running.output().includes(marker), 'a typed value reached a server process output');
                    strict_1.default.ok(!running.output().includes('CHQ-7'), 'a typed value reached a server process output');
                }
            });
            await t.test('l. BATCH-249D: a confirmed Task writes its journal in one statement per boundary (its runs plus one), and calls no other journal write', async () => {
                const order = await draft('1');
                const stock = await onHand();
                const opened = await open(B.baseUrl, order);
                strict_1.default.ok(opened.token);
                const review = await prepare(B.baseUrl, order, opened.token);
                await fixture.pool.query(`ALTER SYSTEM SET log_statement = 'all'`);
                await fixture.pool.query('SELECT pg_reload_conf()');
                // Every backend takes the reloaded setting before its next command.
                await new Promise((resolve) => setTimeout(resolve, 1000));
                const marker = `BATCH-249D-${String(Date.now())}`;
                await fixture.pool.query(`SELECT '${marker}-from'`);
                let done;
                try {
                    done = await post(B.baseUrl, orderPath(order), {
                        taskToken: opened.token,
                        compositionAction: action,
                        taskStage: 'confirm',
                        preparedId: hidden(review.html, 'preparedId'),
                    });
                }
                finally {
                    await fixture.pool.query(`SELECT '${marker}-to'`);
                    await fixture.pool.query('ALTER SYSTEM RESET log_statement');
                    await fixture.pool.query('SELECT pg_reload_conf()');
                }
                strict_1.default.match(done.html, /: done/u, said(done.html));
                strict_1.default.deepEqual(await books(order), sold('1'));
                strict_1.default.equal(await onHand(), stock - units('1'));
                const logs = await execFileAsync('docker', ['logs', fixture.containerName], { maxBuffer: 1 << 28 });
                const log = `${logs.stdout}${logs.stderr}`;
                const window = log.slice(log.indexOf(`${marker}-from`), log.indexOf(`${marker}-to`));
                strict_1.default.ok(window.length > 0, 'the window was not logged');
                const count = (pattern) => (window.match(pattern) ?? []).length;
                // One door write per run, each under its own request key.
                const runs = count(/INSERT INTO platform\.semantic_operation_receipts/gu);
                const boundaries = count(/SELECT platform\.task_journal_write\(/gu);
                t.diagnostic(`a counter sale of ${String(runs)} runs wrote its journal in ${String(boundaries)} statements`);
                strict_1.default.ok(runs > 1, 'the Task ran fewer than two receipted runs');
                strict_1.default.equal(boundaries, runs + 1, 'journal statements are not one per boundary');
                strict_1.default.equal(count(/SELECT platform\.task_journal_(?:open|step|done|close)\(/gu), 0, 'a separate journal write was sent');
            });
            await t.test('k. BATCH-249D: a journal boundary the database already holds when its process is killed may still commit; the journal says what it knows either way, and Finish does exactly the rest, once', async () => {
                const order = await draft('1');
                const stock = await onHand();
                // Held inside the statement that records run 1 done with run 2's
                // input; the process is killed and the statement let go.
                const { cookie } = await killDuring(order, 'platform.task_journal_steps', 'UPDATE', 'NEW.run = 1 AND OLD.committed_at IS NULL', false);
                const journal = await journalOf(order);
                strict_1.default.ok(journal, 'no journal after the kill');
                const committed = journal.next_run === 2 && journal.steps === 3;
                const rolledBack = journal.next_run === 1 && journal.steps === 2;
                strict_1.default.ok(committed || rolledBack, `the journal is neither before nor after the boundary: next ${String(journal.next_run)}, steps ${String(journal.steps)}`);
                await finishFromRecord(order, cookie);
                strict_1.default.deepEqual(await books(order), sold('1'), 'the books do not hold exactly one sale');
                strict_1.default.equal(await onHand(), stock - units('1'));
                strict_1.default.equal(await journalOf(order), undefined);
                t.diagnostic(`the held boundary ${committed ? 'committed after its process died' : 'rolled back with its process'}: finished, one sale`);
            });
            await t.test('m. BATCH-249G (F4): the statement that finishes a Task fails after every step committed: the page says it is done, with its receipt, never "moved on"; Finish on the record page closes it, nothing twice', async () => {
                const order = await draft('1');
                const stock = await onHand();
                const opened = await open(B.baseUrl, order);
                strict_1.default.ok(opened.token, said(opened.started.html));
                const review = await prepare(B.baseUrl, order, opened.token);
                const cookie = taskCookie(review);
                // The finishing statement erases the journal: refuse that erase.
                await fixture.pool.query(`
              CREATE FUNCTION public.tasks_survive_refuse_finish() RETURNS trigger
              LANGUAGE plpgsql SET search_path = pg_catalog AS $$
              BEGIN RAISE EXCEPTION 'tasks_survive: finish refused'; END $$;
              CREATE TRIGGER tasks_survive_refuse_finish BEFORE DELETE ON platform.task_journals
                FOR EACH ROW EXECUTE FUNCTION public.tasks_survive_refuse_finish();`);
                let done;
                try {
                    done = await post(B.baseUrl, orderPath(order), {
                        taskToken: opened.token,
                        compositionAction: action,
                        taskStage: 'confirm',
                        preparedId: hidden(review.html, 'preparedId'),
                    });
                }
                finally {
                    await fixture.pool.query(`
                DROP TRIGGER tasks_survive_refuse_finish ON platform.task_journals;
                DROP FUNCTION public.tasks_survive_refuse_finish();`);
                }
                t.diagnostic(`the page: "${said(done.html)}"`);
                strict_1.default.match(done.html, /Counter sale: take payment: done/u, `a Task whose last journal write failed was not shown done: ${said(done.html)}`);
                strict_1.default.doesNotMatch(done.html, /moved on/u);
                strict_1.default.match(done.html, /data-task-journal-left/u);
                // Checked by its receipts: every step committed once.
                strict_1.default.match(done.html, /<pre>[^<]*idempotencyKey|<pre>\{/u);
                strict_1.default.deepEqual(await books(order), sold('1'));
                strict_1.default.equal(await onHand(), stock - units('1'));
                // What is left is cleared from the record page, nothing redone.
                const left = await journalOf(order);
                strict_1.default.ok(left, 'no journal was left to clear');
                strict_1.default.equal(left.next_run, left.run_count - 1);
                await fixture.pool.query(`UPDATE platform.task_journals SET touched_at = touched_at - interval '3 minutes' WHERE record_id = $1`, [order]);
                await finishFromRecord(order, cookie);
                strict_1.default.deepEqual(await books(order), sold('1'));
                strict_1.default.equal(await onHand(), stock - units('1'));
                strict_1.default.equal(await journalOf(order), undefined);
            });
            await t.test('n. BATCH-249G (F2): a Task a later design cut to one step leaves its unfinished journal on a record page whose actions are all one step: the box is shown and Dismiss clears it; until then a new Task there is refused', async () => {
                const order = await draft('1');
                const { cookie } = await killDuring(order, 'platform.task_journal_steps', 'UPDATE', 'NEW.run = 3 AND OLD.committed_at IS NULL');
                strict_1.default.ok(await journalOf(order), 'no unfinished journal');
                // The design changed (a later release): the Task is now a
                // one-step action of a page with no multi-step action.
                const cut = `${ns}:action.party_set_defaults`;
                const partyId = await party('F2 Cut Task');
                await fixture.pool.query(`UPDATE platform.task_journals
                  SET surface_id = $2, action_id = $3, record_id = $4,
                      touched_at = touched_at - interval '3 minutes'
                WHERE record_id = $1`, [order, `${ns}:surface.party_detail`, cut, partyId]);
                const page = await get(B.baseUrl, partyPath(partyId), cookie);
                strict_1.default.equal(page.status, 200);
                strict_1.default.match(page.html, /Unfinished task/u, 'the record page hid the unfinished journal');
                strict_1.default.match(page.html, dismissButton);
                const blocked = await post(B.baseUrl, partyPath(partyId), { compositionAction: cut }, cookie);
                strict_1.default.match(said(blocked.html), /did not finish/u);
                const review = await post(B.baseUrl, form(page.html, `Dismiss ${label}`).action, {
                    ...form(page.html, `Dismiss ${label}`).fields,
                    taskStage: 'dismiss',
                }, cookie);
                const confirmed = await post(B.baseUrl, form(review.html, 'Dismiss task').action, {
                    ...form(review.html, 'Dismiss task').fields,
                    taskStage: 'dismissConfirm',
                }, cookie);
                strict_1.default.match(said(confirmed.html), /was dismissed/u);
                strict_1.default.equal((await fixture.pool.query('SELECT 1 FROM platform.task_journals WHERE record_id = $1', [partyId])).rows.length, 0);
                const after = await get(B.baseUrl, partyPath(partyId), cookie);
                strict_1.default.doesNotMatch(after.html, /Unfinished task/u);
                const started = await post(B.baseUrl, partyPath(partyId), { compositionAction: cut }, cookie);
                strict_1.default.doesNotMatch(said(started.html), /did not finish/u);
            });
        }
        finally {
            for (const running of processes)
                await running.kill();
        }
    });
});
