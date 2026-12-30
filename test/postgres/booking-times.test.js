"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-201 (estimate 425 s)
/**
 * BOOKING-TIMES-1: a person says WHEN a hand-over or a return happened, on the
 * record page's own Task, driven here exactly as its form posts. What the
 * confirmation reads, what the booking keeps and what the stock movement keeps
 * are one instant; every refusal of a time is a sentence beside the field, and
 * nothing moves.
 *
 * The booking engine's clock is the database function booking_now(), so a
 * booking can be held yesterday. Stock keeps the real clock.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const test_1 = require("@playwright/test");
const pg_1 = __importDefault(require("pg"));
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const date_time_field_js_1 = require("../../packages/canonical-model/src/date-time-field.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const unit_stock_fixture_js_1 = require("../helpers/unit-stock-fixture.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
let world;
let admin;
let u;
let zone;
const release = (0, unit_stock_fixture_js_1.unitStockRelease)();
/** Runs one test in its own world (closed whatever happens). */
const inWorld = (name, run, of = release) => async () => {
    ({ world } = await (0, booking_slot_ui_world_js_1.visitWorld)(name, of));
    admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    try {
        u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin);
        zone = (await admin.query('SELECT time_zone FROM platform.inventory_tenant_calendars')).rows[0].time_zone;
        await admin.query('CREATE TABLE public.booking_test_clock(instant timestamptz)');
        await admin.query('INSERT INTO public.booking_test_clock VALUES (NULL)');
        await admin.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT coalesce(instant,clock_timestamp()) FROM public.booking_test_clock $$');
        await run();
    }
    finally {
        await admin.end();
        await world.close();
    }
};
/** The booking engine's clock; null is the real one. */
const clock = (at) => admin.query('UPDATE public.booking_test_clock SET instant=$1', [at]);
/** The calendar day `back` days before today, in the business zone. */
const dayBefore = (back) => {
    const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: zone,
        dateStyle: 'short',
    }).format(new Date());
    return new Date(Date.parse(today + 'T00:00:00Z') - back * 86_400_000)
        .toISOString()
        .slice(0, 10);
};
const instantOf = (civil) => {
    const read = (0, date_time_field_js_1.resolveTypedEntry)(civil, zone);
    strict_1.default.ok(read.status === 'resolved', civil);
    return read.instant;
};
const YESTERDAY = () => dayBefore(1);
/** A unit in stock since three days ago, booked and confirmed for all of
 * yesterday from 09:00 and today; nothing is handed over yet. */
async function booked(stockSince = instantOf(dayBefore(3) + 'T08:00')) {
    const [from, out] = [await u.location('Yard'), await u.location('Out')];
    const unit = await u.unitOf(from, out);
    await (0, arrange_js_1.openingStock)(world, u.item, from, '1', stockSince);
    await clock(instantOf(YESTERDAY() + 'T08:00'));
    const visit = (await world.create('custom_visit', { name: 'Visit' }))
        .recordId;
    const invoke = async (verb, args) => (await world.invoke('custom_visit_rental_' + verb, {
        recordId: visit,
        expectedRevision: (await world.read('custom_visit', visit)).revision,
        arguments: args,
    })).capabilityResult;
    const held = await invoke('hold', {
        resourceId: unit,
        quantity: '1',
        interval: {
            kind: 'time',
            start: YESTERDAY() + 'T09:00',
            end: dayBefore(-2) + 'T09:00',
        },
    });
    await invoke('confirm', {
        bookingId: held.bookingId,
        bookingRevision: held.revision,
    });
    await clock(null);
    const page = (0, booking_slot_ui_world_js_1.taskDriver)(world, visit);
    const act = (verb) => {
        page.reset();
        const action = `${agent_world_js_1.NS}:action.custom_visit_rental_${verb}`;
        const note = `${agent_world_js_1.NS}:input.custom_visit_rental_${verb}_reason`;
        return {
            open: () => page.post({ compositionAction: action }),
            review: (when, why = 'Written down later') => page.post({
                compositionAction: action,
                taskStage: 'prepare',
                bookingWhen: when,
                [note]: why,
            }),
            confirm: (reviewed) => page.post({
                compositionAction: action,
                taskStage: 'confirm',
                preparedId: (0, booking_slot_ui_world_js_1.preparedId)(reviewed),
            }),
        };
    };
    return {
        from,
        out,
        visit,
        act,
        bookingId: held.bookingId,
        state: async () => (await u.booked(held.bookingId)).state,
        sides: async () => [await u.onHand(from), await u.onHand(out)],
    };
}
/** What the booking and its stock movements keep, by phase. */
const kept = async (bookingId) => (await admin.query(`SELECT g.reviewed#>>'{custody,phase}' AS phase, h.effective_at AS booking, m.effective_at AS stock, count(*)::int AS n
         FROM platform.inventory_document_grants g JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
         JOIN platform.booking_history h ON h.booking_id=$1::text::uuid
          AND h.after_fact->>'state'=CASE g.reviewed#>>'{custody,phase}' WHEN 'out' THEN 'inUse' ELSE 'returned' END
        WHERE g.reviewed#>>'{custody,bookingId}'=$1::text GROUP BY 1,2,3 ORDER BY 1 DESC`, [bookingId])).rows.map((r) => [
    r.phase,
    r.booking.toISOString(),
    r.stock.toISOString(),
    r.n,
]);
/** The sentence beside the time field, or null. */
const beside = (html) => /id="bookingWhen-error">([^<]*)</u.exec(html)?.[1] ?? null;
const words = (html) => /data-task-when>([^<]*)</u.exec(html)?.[1] ?? null;
const longDay = (day) => new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
})
    .format(new Date(day + 'T00:00:00Z'))
    .replace(',', '');
(0, node_test_1.test)('a hand-over and a return stated for yesterday: the confirmation, the booking, the stock and the time in use say one thing', inWorld('booking-times-1', async () => {
    const b = await booked();
    const start = b.act('start');
    const opened = await start.open();
    strict_1.default.match(opened, /When it was handed over<input type="datetime-local"/u);
    strict_1.default.ok(opened.includes(`Times are in ${zone}`), 'the zone is not named');
    // A past time needs its note, said beside the note before anything is sent.
    const bare = await start.review(YESTERDAY() + 'T12:00', '');
    strict_1.default.equal((0, booking_slot_ui_world_js_1.preparedId)(bare), '');
    strict_1.default.match(bare, /Recording this late needs a note saying why\./u);
    const reviewed = await start.review(YESTERDAY() + 'T12:00');
    strict_1.default.equal(words(reviewed), `Handed over on ${longDay(YESTERDAY())} at 12:00 (${zone}).`, 'the confirmation reads another time than the one typed');
    strict_1.default.deepEqual(await b.sides(), [1, 0], 'the review moved stock');
    strict_1.default.match(await start.confirm(reviewed), /data-task-result/u);
    const noon = instantOf(YESTERDAY() + 'T12:00');
    strict_1.default.deepEqual(await kept(b.bookingId), [['out', noon, noon, 2]], 'the booking or its stock is at another instant than the one confirmed');
    strict_1.default.deepEqual(await b.sides(), [0, 1]);
    const back = b.act('return');
    strict_1.default.match(await back.open(), /When it came back<input/u);
    const home = await back.review(YESTERDAY() + 'T15:30');
    strict_1.default.equal(words(home), `Came back on ${longDay(YESTERDAY())} at 15:30 (${zone}).`);
    strict_1.default.match(await back.confirm(home), /data-task-result/u);
    const later = instantOf(YESTERDAY() + 'T15:30');
    strict_1.default.deepEqual(await kept(b.bookingId), [
        ['out', noon, noon, 2],
        ['back', later, later, 2],
    ]);
    strict_1.default.deepEqual(await b.sides(), [1, 0]);
    // The time in use, which billing by possession reads.
    const legs = await admin.query(`SELECT DISTINCT ON (evidence_id) effective_start AS from, effective_end AS until FROM platform.booking_use_revisions
      WHERE booking_id=$1 AND evidence_kind='use' ORDER BY evidence_id, revision DESC`, [b.bookingId]);
    strict_1.default.deepEqual(legs.rows.map((r) => [r.from.toISOString(), r.until.toISOString()]), [[noon, later]]);
}));
(0, node_test_1.test)('with no time stated the confirmation says so, and the move is recorded as it is confirmed', inWorld('booking-times-2', async () => {
    const b = await booked();
    const start = b.act('start');
    await start.open();
    const reviewed = await start.review('', '');
    strict_1.default.equal(words(reviewed), 'Handed over at the moment this is confirmed.');
    const before = Date.now();
    strict_1.default.match(await start.confirm(reviewed), /data-task-result/u);
    const [[, booking, stock] = []] = await kept(b.bookingId);
    strict_1.default.equal(Math.abs(Date.parse(String(booking)) - before) < 60_000, true);
    strict_1.default.ok(String(booking).startsWith(String(stock).slice(0, 19)));
}));
(0, node_test_1.test)('every refusal of a stated time is a sentence beside the field, keeps what was typed and moves nothing', inWorld('booking-times-3', async () => {
    const b = await booked();
    const start = b.act('start');
    await start.open();
    const refused = async (of, when, sentence) => {
        const before = [await b.state(), await b.sides()];
        const html = await of.confirm(await of.review(when));
        strict_1.default.match(beside(html) ?? html, sentence, `was not refused beside the field: ${sentence.source}`);
        strict_1.default.ok(html.includes(`value="${when}"`), 'the typed time was lost');
        strict_1.default.ok(html.includes('Written down later'), 'the note was lost');
        strict_1.default.deepEqual([await b.state(), await b.sides()], before, 'a refused time moved something');
    };
    const bound = /too far back for this role, or in the future/u;
    // Later today or tomorrow, whichever engine is asked first.
    await refused(start, u.local(1).slice(0, 16), bound);
    await refused(start, dayBefore(-1) + 'T12:00', bound);
    // This role takes one day late.
    await refused(start, dayBefore(2) + 'T12:00', bound);
    // Before its booked hours.
    await refused(start, YESTERDAY() + 'T08:30', /only during its booked hours/u);
    // A closed stock period.
    const lock = u.storage.entities.find((e) => e.entityId.endsWith(':entity.inventory_period_lock'));
    const through = lock.periodLock.closedThroughColumn;
    const close = (at) => admin.query(`UPDATE ${u.table('inventory_period_lock')} SET ${pg_1.default.escapeIdentifier(through)}=$1 WHERE legal_entity_id=$2`, [at, agent_world_js_1.COMPANY]);
    strict_1.default.equal((await close(instantOf(YESTERDAY() + 'T13:00'))).rowCount, 1);
    try {
        await refused(start, YESTERDAY() + 'T12:00', /Stock is closed for that time/u);
    }
    finally {
        await close(null);
    }
    // Corrected in the same Task, it is recorded once.
    strict_1.default.match(await start.confirm(await start.review(YESTERDAY() + 'T12:00')), /data-task-result/u);
    // A return before the hand-over.
    const back = b.act('return');
    await back.open();
    await refused(back, YESTERDAY() + 'T11:00', /went out after that time/u);
    strict_1.default.equal((await kept(b.bookingId)).length, 1);
}));
(0, node_test_1.test)('a time before the stock was there is refused beside the field', inWorld('booking-times-4', async () => {
    // Counted in an hour after the time the person states.
    const b = await booked(instantOf(YESTERDAY() + 'T13:00'));
    const start = b.act('start');
    await start.open();
    const html = await start.confirm(await start.review(YESTERDAY() + 'T12:00'));
    strict_1.default.match(beside(html) ?? html, /would leave less than nothing/u);
    strict_1.default.deepEqual([await b.state(), await b.sides()], ['confirmed', [1, 0]]);
}));
/** The same application with the hand-over as a button the owner placed on the
 * record page: the page's script posts that Task and reviews it by itself. */
function placedButtonRelease() {
    const app = (0, unit_stock_fixture_js_1.unitStockDefinition)();
    const option = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(app)).popupActions?.find((o) => o.label === 'Hand over Rental unit');
    strict_1.default.ok(option, 'Customize does not offer the Task as a button');
    const placed = (0, index_js_2.applyCustomizationPatches)(app, [
        (0, popup_revision_js_1.popupCommand)([option], {
            option: (0, popup_revision_js_1.popupOptionId)(option),
            label: 'Send it out',
            inputs: option.fields.map((f) => ({ binding: f.id, source: 'entry' })),
        }),
    ]);
    strict_1.default.ok(placed.status === 'applied', JSON.stringify(placed).slice(0, 600));
    const authored = placed.authored;
    authored.package = app.package;
    return (0, unit_stock_fixture_js_1.unitStockRelease)(authored);
}
(0, node_test_1.test)('on a placed hand-over button the refusal stays until the time is changed, and the refused time is not offered again by itself', inWorld('booking-times-5', async () => {
    const b = await booked();
    const { runtime } = world;
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(runtime.entry, {
        operationGateway: runtime.operationGateway,
        operationMediation: runtime.operationMediation,
        queryGateway: runtime.queryGateway,
    }, runtime.localDemoActors);
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const installed = [
        test_1.chromium.executablePath(),
        '/usr/bin/google-chrome',
    ].find(node_fs_1.existsSync);
    const browser = await test_1.chromium.launch({
        ...(installed ? { executablePath: installed } : {}),
        args: ['--no-proxy-server'],
    });
    try {
        const origin = `http://127.0.0.1:${String(server.address().port)}`;
        const context = await browser.newContext();
        await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: origin },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(15_000);
        let posts = 0;
        page.on('request', (r) => {
            if (r.method() === 'POST')
                posts++;
        });
        await page.goto(`${origin}/?surface=${encodeURIComponent(booking_slot_ui_world_js_1.PAGE)}&record=${b.visit}&${encodeURIComponent(booking_slot_ui_world_js_1.SCOPE)}=${agent_world_js_1.COMPANY}`);
        await page.locator('summary', { hasText: 'More' }).last().click();
        await page.locator('summary', { hasText: 'Custom actions' }).click();
        await page.getByRole('button', { name: 'Send it out' }).click();
        const task = page.locator('[data-composition-task]');
        const when = task.locator('input[name="bookingWhen"]');
        const sentence = task.locator('#bookingWhen-error');
        const confirm = task.locator('button[value="confirm"]');
        await when.waitFor();
        await task.locator('textarea').fill('Written down later');
        // Before its booked hours: a good preview, then the engine refuses.
        const refused = YESTERDAY() + 'T08:30';
        await when.fill(refused);
        await confirm.click();
        await sentence.waitFor();
        const answered = posts;
        // Longer than the script waits before it reviews a form by itself, and
        // an edit elsewhere on the form does not bring the time back either.
        await page.waitForTimeout(1_500);
        await task.locator('textarea').fill('Written down later, by hand');
        await page.waitForTimeout(1_500);
        strict_1.default.match((await sentence.count()) ? await sentence.innerText() : 'wiped', /only during its booked hours/u, 'the page wiped the refusal of the stated time');
        strict_1.default.equal(await confirm.count(), 0, 'the refused time is offered');
        strict_1.default.equal(posts, answered, 'the refused time was reviewed again');
        strict_1.default.equal(await when.inputValue(), refused);
        strict_1.default.deepEqual([await b.state(), await b.sides()], ['confirmed', [1, 0]]);
        // Another time is reviewed by itself again, and is recorded once.
        await when.fill(YESTERDAY() + 'T12:00');
        await confirm.waitFor();
        strict_1.default.equal(await sentence.count(), 0);
        await confirm.click();
        await page.locator('[data-task-result]').first().waitFor();
        const noon = instantOf(YESTERDAY() + 'T12:00');
        strict_1.default.deepEqual(await kept(b.bookingId), [['out', noon, noon, 2]]);
    }
    finally {
        await browser.close();
        server.closeAllConnections();
        await new Promise((done) => server.close(done));
    }
}, placedButtonRelease()));
