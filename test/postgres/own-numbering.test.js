"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-354 (estimate 330 s)
/**
 * NUMBER-OWN-1 on PostgreSQL: records an owner builds number themselves. The
 * types are set up and numbered by the drafts of Customize, saved, approved
 * and made live. Every number is written out: which record has which, in two
 * companies, with many people at once, the same press twice, records that were
 * there before and get theirs by "Give numbers", and numbering taken off and
 * put back.
 *
 * Jobs and visits are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const own_numbering_fixture_js_1 = require("../helpers/own-numbering-fixture.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const NUMBER = (0, proof_world_js_1.field)(`${own_numbering_fixture_js_1.JOBS}_job_number`);
const MANAGER = { cookie: 'northstar-demo-actor=manager' };
(0, node_test_1.default)('records an owner builds number themselves', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('own-numbering', own_numbering_fixture_js_1.NUMBER_SETUP, async (w) => {
    const other = (0, node_crypto_1.randomUUID)();
    await w.press('legal_entity_create', {
        recordId: other,
        values: {
            [(0, proof_world_js_1.field)('legal_entity_code')]: 'NO-B',
            [(0, proof_world_js_1.field)('legal_entity_name')]: 'Company B',
            [(0, proof_world_js_1.field)('legal_entity_is_default')]: false,
            [(0, proof_world_js_1.field)('legal_entity_status')]: `${proof_world_js_1.N}option.legal_entity_status_active`,
        },
    });
    const input = (title, company = agent_world_js_1.COMPANY, more = {}) => ({
        recordId: (0, node_crypto_1.randomUUID)(),
        legalEntityId: company,
        values: { [(0, proof_world_js_1.field)(`${own_numbering_fixture_js_1.JOBS}_title`)]: title, ...more },
        relations: {},
    });
    const job = async (title, company = agent_world_js_1.COMPANY, more = {}) => {
        const given = input(title, company, more);
        await w.press(`${own_numbering_fixture_js_1.JOBS}_create`, given);
        return given.recordId;
    };
    const numberOf = async (id) => (await w.world.read(own_numbering_fixture_js_1.JOBS, id)).values[NUMBER] ?? null;
    /** The table and column that hold a value: their names are digests. */
    const placeOf = async (id, holds) => {
        const { rows } = await w.pool.query(`SELECT c.table_name AS name, c.column_name AS column
             FROM information_schema.columns c
             JOIN information_schema.columns r
               ON r.table_schema = c.table_schema AND r.table_name = c.table_name
              AND r.column_name = 'record_id'
            WHERE c.table_schema = 'north_star_module'
              AND c.data_type IN ('text', 'character varying')`);
        for (const { name, column } of rows)
            if ((await w.pool.query(`SELECT 1 FROM north_star_module."${name}" WHERE record_id = $1 AND "${column}" = $2`, [id, holds])).rowCount)
                return { name, column };
        throw new Error(`no column holds ${holds}`);
    };
    let place;
    /** Every live job of a company by its number, as stored. */
    const numbers = async (company = agent_world_js_1.COMPANY) => {
        const { rows } = await w.pool.query(`SELECT record_id::text AS id, "${place.column}" AS number
             FROM north_star_module."${place.name}"
            WHERE legal_entity_id = $1 AND archived_at IS NULL
            ORDER BY 2 NULLS LAST`, [company]);
        return rows.map((row) => row.number);
    };
    const upTo = (last) => Array.from({ length: last - 100 }, (_, at) => `J-${String(101 + at).padStart(4, '0')}`);
    const mine = (0, engine_press_js_1.listPress)(w.app.baseUrl, MANAGER, own_numbering_fixture_js_1.JOBS, agent_world_js_1.COMPANY);
    const theirList = (0, engine_press_js_1.listPress)(w.app.baseUrl, MANAGER, own_numbering_fixture_js_1.JOBS, other);
    const listPage = mine.page;
    const offered = async () => (0, proof_world_js_1.words)((await mine.open()).html);
    const give = async (key = (0, node_crypto_1.randomUUID)(), of = mine) => (0, proof_world_js_1.words)((await of.yes({ stepKey: key })).html);
    const blank = (ids) => w.pool.query(`UPDATE north_star_module."${place.name}" SET "${place.column}" = NULL WHERE record_id = ANY($1::uuid[])`, [ids]);
    // Before: two companies, one job with a number somebody typed.
    const first = await job('Fence', agent_world_js_1.COMPANY, {
        [(0, proof_world_js_1.field)(`${own_numbering_fixture_js_1.JOBS}_old_number`)]: '2019/7',
    });
    const second = await job('Gate');
    const gone = await job('Never happened');
    await w.press(`${own_numbering_fixture_js_1.JOBS}_archive`, await w.onRecord(own_numbering_fixture_js_1.JOBS, gone));
    const third = await job('Stairs');
    const theirs = await job('Roof', other);
    const visit = await w.create(own_numbering_fixture_js_1.VISITS, { name: 'Monday' }, { job: second });
    await w.ship([own_numbering_fixture_js_1.NUMBERED.jobs]);
    await t.test('a new record is numbered from the first day, each company by itself; the old ones wait for the press', async () => {
        const fresh = await job('Shed');
        strict_1.default.equal(await numberOf(fresh), 'J-0101');
        place = await placeOf(fresh, 'J-0101');
        await job('Porch', other);
        strict_1.default.deepEqual(await numbers(), ['J-0101', null, null, null]);
        strict_1.default.deepEqual(await numbers(other), ['J-0101', null]);
        // Until then a record goes by the name it had, also where it is linked.
        strict_1.default.match(await w.page(own_numbering_fixture_js_1.VISITS, visit), /Job Gate/u);
        const list = await listPage();
        strict_1.default.match(list, /<a [^>]*>[^<]*Gate/u);
        strict_1.default.match(list, />Give numbers \(3\)<\/button>/u);
    });
    await t.test('the press says how many and which, then gives them, oldest first, each with a line in its history', async () => {
        strict_1.default.match(await offered(), /3 records of “Jobs”.*Number none J-0102 to J-0104, the oldest record first/u);
        strict_1.default.deepEqual(await numbers(), ['J-0101', null, null, null]);
        const before = await w.revision(own_numbering_fixture_js_1.JOBS, second);
        const key = (0, node_crypto_1.randomUUID)();
        strict_1.default.match(await give(key), /3 records got their number: J-0102 to J-0104\./u);
        strict_1.default.deepEqual([
            await numberOf(first),
            await numberOf(second),
            await numberOf(third),
        ], ['J-0102', 'J-0103', 'J-0104']);
        // The other company's record, and an archived one, are left alone.
        strict_1.default.deepEqual(await numbers(other), ['J-0101', null]);
        const { rows: archived } = await w.pool.query(`SELECT "${place.column}" AS number FROM north_star_module."${place.name}" WHERE record_id = $1`, [gone]);
        strict_1.default.deepEqual(archived, [{ number: null }]);
        // An ordinary save: one revision, one line, by the person.
        strict_1.default.equal(await w.revision(own_numbering_fixture_js_1.JOBS, second), before + 1);
        const { rows } = await w.pool.query(`SELECT changes::text AS changes FROM platform.trust_business_change_documents
              WHERE record_id = $1 AND revision = $2`, [second, before + 1]);
        strict_1.default.equal(rows.length, 1);
        strict_1.default.match(rows[0].changes, /J-0103/u);
        strict_1.default.equal((await w.world.read(own_numbering_fixture_js_1.JOBS, first)).values[(0, proof_world_js_1.field)(`${own_numbering_fixture_js_1.JOBS}_old_number`)], '2019/7');
        // The same press again, and another one: nobody gets a second number.
        for (const again of [key, (0, node_crypto_1.randomUUID)()])
            strict_1.default.match(await give(again), /Every record has its number\./u);
        strict_1.default.match(await offered(), /Every record has its number\./u);
        strict_1.default.doesNotMatch(await listPage(), />Give numbers/u);
        strict_1.default.deepEqual(await numbers(), upTo(104));
        strict_1.default.match(await give((0, node_crypto_1.randomUUID)(), theirList), /1 record got its number: J-0102\./u);
        strict_1.default.equal(await numberOf(second), 'J-0103');
        strict_1.default.deepEqual(await numbers(other), upTo(102));
        strict_1.default.ok(theirs);
    });
    await t.test('a number is never typed or changed', async () => {
        strict_1.default.notEqual(await w.tried(`${own_numbering_fixture_js_1.JOBS}_create`, input('Typed', agent_world_js_1.COMPANY, { [NUMBER]: 'J-0900' })), 'succeeded');
        strict_1.default.notEqual(await (0, proof_hire_stock_js_1.refusal)(w.edit(own_numbering_fixture_js_1.JOBS, third, { job_number: 'J-0900' })), 'succeeded');
        await w.edit(own_numbering_fixture_js_1.JOBS, third, { title: 'Wider stairs' });
        strict_1.default.equal(await numberOf(third), 'J-0104');
        strict_1.default.deepEqual(await numbers(), upTo(104));
    });
    await t.test('the same press twice makes one record', async () => {
        const given = input('Pressed twice');
        const key = (0, node_crypto_1.randomUUID)();
        for (let press = 0; press < 2; press += 1)
            strict_1.default.equal((await w.world.invoke(`${own_numbering_fixture_js_1.JOBS}_create`, given, {
                idempotencyKey: key,
            })).outcome, 'succeeded');
        strict_1.default.deepEqual(await numbers(), upTo(105));
    });
    await t.test('many people at once, two of them giving numbers: no two alike, none left out', async () => {
        const old = [await job('Old 1'), await job('Old 2')];
        await blank(old);
        strict_1.default.deepEqual(await numbers(), [...upTo(105), null, null]);
        await Promise.all([
            ...Array.from({ length: 16 }, (_, at) => job(`At once ${String(at)}`, at % 4 === 0 ? other : agent_world_js_1.COMPANY)),
            give(),
            give(),
        ]);
        await give();
        strict_1.default.deepEqual(await numbers(), upTo(105 + 2 + 12));
        strict_1.default.deepEqual(await numbers(other), upTo(102 + 4));
    });
    await t.test('a number is never used again', async () => {
        const last = await job('Cancelled');
        strict_1.default.equal(await numberOf(last), 'J-0120');
        await w.press(`${own_numbering_fixture_js_1.JOBS}_archive`, await w.onRecord(own_numbering_fixture_js_1.JOBS, last));
        strict_1.default.equal(await numberOf(await job('After it')), 'J-0121');
    });
    await t.test('the page, the list and a link call the record by its number', async () => {
        strict_1.default.match(await w.page(own_numbering_fixture_js_1.JOBS, second), /J-0103/u);
        const visitPage = await w.page(own_numbering_fixture_js_1.VISITS, visit);
        strict_1.default.match(visitPage, /Job J-0103/u);
        strict_1.default.doesNotMatch(visitPage, /Gate/u);
        const list = await listPage();
        strict_1.default.match(list, /<a [^>]*>[^<]*J-0103/u);
        strict_1.default.match(list, /Gate/u);
    });
    await t.test('taken off, every number stays and is typed again; put back, it goes on', async () => {
        const kept = await numbers();
        await w.ship([own_numbering_fixture_js_1.NUMBERED.jobsStop]);
        strict_1.default.deepEqual(await numbers(), kept);
        const typed = await job('Typed by hand', agent_world_js_1.COMPANY, {
            [NUMBER]: 'J-0200',
        });
        const bare = await job('Without one');
        strict_1.default.equal(await numberOf(typed), 'J-0200');
        strict_1.default.equal(await numberOf(bare), null);
        await w.ship([own_numbering_fixture_js_1.NUMBERED.jobsAgain]);
        strict_1.default.equal(await numberOf(await job('On again')), 'J-0201');
        strict_1.default.match(await give(), /1 record got its number: J-0202\./u);
        strict_1.default.equal(await numberOf(bare), 'J-0202');
        strict_1.default.equal(await numberOf(second), 'J-0103');
    });
}));
