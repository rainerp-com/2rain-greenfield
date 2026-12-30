"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-540 (estimate 250 s)
/**
 * NUMBER-OWN-1 on PostgreSQL, the edges of a series. Old numbers come in from
 * a file with white space around them and in small letters, and count; values
 * in another form do not, and the approver reads how many they are. A file
 * that comes in after that gets the next numbers. A field that is unique over
 * all companies has one series, and "Give numbers" still lists and numbers one
 * company's records; a type all companies share is numbered by the same press.
 * A first number another company has is refused without telling that number.
 *
 * Agreements, repairs and zones are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const own_numbering_fixture_js_1 = require("../helpers/own-numbering-fixture.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const postgres_js_1 = require("../helpers/postgres.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const REPAIRS = 'custom_repairs';
const NUMBER = (0, proof_world_js_1.field)(`${own_numbering_fixture_js_1.AGREEMENTS}_agreement_number`);
const PLACE = (0, proof_world_js_1.field)(`${own_numbering_fixture_js_1.AGREEMENTS}_place`);
const REPAIR_NUMBER = (0, proof_world_js_1.field)(`${REPAIRS}_repair_number`);
const HEADERS = { cookie: 'northstar-demo-actor=manager' };
(0, node_test_1.default)('the edges of a series', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('own-numbering-edges', async ({ connection: c, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            tenantSlug: 'own-numbering-edges',
            compiledApplication: (0, combined_business_js_1.installableRelease)((0, three_in_one_setup_js_1.composeSteps)([
                ...own_numbering_fixture_js_1.NUMBER_SETUP,
                {
                    name: 'Repairs, numbered alike over all companies',
                    draft: () => ({
                        kind: 'addRecordType',
                        label: 'Repairs',
                        companyOwnership: 'entityOwned',
                        fields: [
                            { label: 'Title', type: 'text', required: true },
                            {
                                label: 'Repair number',
                                type: 'text',
                                unique: 'everywhere',
                            },
                        ],
                    }),
                },
            ]).changes.map(({ patch }) => patch), own_numbering_fixture_js_1.importsAgreements),
        };
        await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...options,
            port: 0,
            documentDemoScanner: true,
        });
        const { service, close } = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
            const draft = (member) => service.draft(member, 'visualBuilder');
            const publish = async (member) => {
                const change = await draft(member);
                strict_1.default.ok(change.status === 'drafted', JSON.stringify(change));
                await service.approve(change.patchId);
                strict_1.default.equal((await service.activate(change.patchId)).status, 'activated');
                return change.renderedDiff;
            };
            const make = async (type, values, company = agent_world_js_1.COMPANY) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const done = await world.invoke(`${type}_create`, {
                    recordId,
                    ...(company && { legalEntityId: company }),
                    values,
                    relations: {},
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                return { recordId, values: done.readBack.values };
            };
            /** Every agreement's place and number, as stored. */
            const agreements = async () => Object.fromEntries((await world.list(`${proof_world_js_1.N}query.${own_numbering_fixture_js_1.AGREEMENTS}_list`)).map((r) => [
                r.values[PLACE],
                r.values[NUMBER],
            ]));
            const bring = async (file, columns) => {
                const target = `${proof_world_js_1.N}surface.${own_numbering_fixture_js_1.AGREEMENTS}_import`;
                const at = (run) => app.runtime.entry.run({ headers: HEADERS }, run);
                const submit = (form) => at((view) => app.runtime.recordImports.submit(view, target, agent_world_js_1.COMPANY, form, app.runtime.operationMediation.issueInvocation(view, 'UI')));
                const job = await submit({
                    importAction: 'upload',
                    artifact: Buffer.from(file).toString('base64'),
                });
                const read = () => at((view) => app.runtime.recordImports.read(view, target, agent_world_js_1.COMPANY, job.jobId));
                await submit({
                    importAction: 'rehearse',
                    ...job,
                    revision: '1',
                    ...Object.fromEntries(columns.map((id, index) => [`column-${String(index + 1)}`, id])),
                });
                const review = await read();
                strict_1.default.ok(review.stage === 'review' && review.terms, JSON.stringify(review));
                await submit({
                    importAction: 'confirm',
                    ...Object.fromEntries(Object.entries(review.terms).map(([k, v]) => [k, String(v)])),
                });
                strict_1.default.equal((await read()).stage, 'committed');
            };
            await t.test('old numbers from a file count with white space and in small letters; other forms are said', async () => {
                await bring('Agreement number,Place\r\n"A-0101 ",One\r\n" a-0150",Two\r\nA0160,Three\r\nA 0170,Four\r\n', [NUMBER, PLACE]);
                const stored = await agreements();
                strict_1.default.deepEqual(stored, {
                    One: 'A-0101 ',
                    Two: ' a-0150',
                    Three: 'A0160',
                    Four: 'A 0170',
                });
                const low = await draft({
                    ...own_numbering_fixture_js_1.NUMBERED.agreements.draft(),
                    start: '0101',
                });
                strict_1.default.equal(low.status, 'refused');
                strict_1.default.match(low.message, /A-0150 is already in “Agreement number”.*Start at 0151 or higher/u);
                const text = await publish({
                    ...own_numbering_fixture_js_1.NUMBERED.agreements.draft(),
                    notCounted: 77,
                });
                strict_1.default.match(text, /2 records have something else in “Agreement number” than A-, then digits/u);
                strict_1.default.equal((await make(own_numbering_fixture_js_1.AGREEMENTS, { [PLACE]: 'Five' })).values[NUMBER], 'A-0151');
                strict_1.default.deepEqual(await agreements(), {
                    ...stored,
                    Five: 'A-0151',
                });
            });
            await t.test('a file that comes in afterwards gets the next numbers, not its own', async () => {
                await bring('Agreement number,Place\r\nA-9000,Six\r\nA-0151,Seven\r\n', ['ignore', PLACE]);
                const { Six, Seven } = await agreements();
                strict_1.default.deepEqual([Six, Seven], ['A-0152', 'A-0153']);
            });
            const other = (0, node_crypto_1.randomUUID)();
            let beforeZones = {};
            const press = (type, company) => (0, engine_press_js_1.listPress)(app.baseUrl, HEADERS, type, company);
            const offered = async (type, company) => (0, proof_world_js_1.words)((await press(type, company).open()).html);
            const give = async (type, company) => (0, proof_world_js_1.words)((await press(type, company).yes()).html);
            await t.test('a number unique over all companies: the press numbers one company’s records, in the one series', async () => {
                await world.invoke('legal_entity_create', {
                    recordId: other,
                    values: {
                        [(0, proof_world_js_1.field)('legal_entity_code')]: 'EDGE-B',
                        [(0, proof_world_js_1.field)('legal_entity_name')]: 'Company B',
                        [(0, proof_world_js_1.field)('legal_entity_is_default')]: false,
                        [(0, proof_world_js_1.field)('legal_entity_status')]: `${proof_world_js_1.N}option.legal_entity_status_active`,
                    },
                });
                const title = (0, proof_world_js_1.field)(`${REPAIRS}_title`);
                const blanks = new Map();
                for (const company of [agent_world_js_1.COMPANY, other]) {
                    const ids = [];
                    for (const name of ['Old 1', 'Old 2'])
                        ids.push((await make(REPAIRS, { [title]: name }, company)).recordId);
                    blanks.set(company, ids);
                }
                await make(REPAIRS, { [title]: 'Theirs', [REPAIR_NUMBER]: 'R-0009' }, other);
                const text = await publish({
                    kind: 'declareNumbering',
                    entity: `${proof_world_js_1.N}entity.${REPAIRS}`,
                    numberField: REPAIR_NUMBER,
                    prefix: 'R',
                    start: '0010',
                    earlier: 'inOrder',
                });
                strict_1.default.match(text, /All companies share one series/u);
                const list = await fetch(`${app.baseUrl}/?surface=${proof_world_js_1.N}surface.${REPAIRS}_list&${proof_world_js_1.N}parameter.${REPAIRS}_list_legal_entity_scope=${agent_world_js_1.COMPANY}`, { headers: HEADERS });
                strict_1.default.match(await list.text(), />Give numbers \(2\)<\/button>/u);
                strict_1.default.match(await offered(REPAIRS, agent_world_js_1.COMPANY), /2 records of “Repairs”.*Number none R-0010 to R-0011/u);
                strict_1.default.match(await give(REPAIRS, agent_world_js_1.COMPANY), /2 records got their number: R-0010 to R-0011\. Every record has its number/u);
                const { rows } = await pool.query(`SELECT d.record_id::text AS id, d.changes::text AS after
                 FROM platform.trust_business_change_documents d
                WHERE d.record_type = $1 AND d.changes::text LIKE '%R-00%'`, [`${proof_world_js_1.N}entity.${REPAIRS}`]);
                strict_1.default.equal(rows.filter(({ id }) => blanks.get(other).includes(id)).length, 0, 'the press numbered another company’s record');
                strict_1.default.match(await offered(REPAIRS, other), /2 records of “Repairs”.*Number none R-0012 to R-0013/u);
                beforeZones = await press(REPAIRS, other).form();
            });
            await t.test('a type every company shares is numbered by the press too', async () => {
                const name = (0, proof_world_js_1.field)(`${own_numbering_fixture_js_1.ZONES}_name`);
                for (const zone of ['North', 'East'])
                    await make(own_numbering_fixture_js_1.ZONES, { [name]: zone }, null);
                await publish(own_numbering_fixture_js_1.NUMBERED.zones.draft());
                // A yes given to the release before is no yes to this one.
                const late = async (more = {}) => (0, proof_world_js_1.words)((await press(REPAIRS, other).post({
                    ...beforeZones,
                    stepKey: (0, node_crypto_1.randomUUID)(),
                    ...more,
                })).html);
                const nothing = /Something changed since you looked, so nothing more was given\./u;
                strict_1.default.match(await late(), nothing);
                // Nor is the yes of a part before it; what that did is still told.
                const goesOn = await late({
                    stepCarry: JSON.stringify({
                        made: '2026-01-01T00:00:00.000000',
                        after: other,
                        given: '4',
                        first: 'R-0010',
                        last: 'R-0011',
                    }),
                });
                strict_1.default.match(goesOn, /4 records got their number: R-0010 to R-0011\./u);
                strict_1.default.match(goesOn, nothing);
                strict_1.default.match(await offered(REPAIRS, other), /Number none R-0012 to R-0013/u);
                strict_1.default.match(await give(REPAIRS, other), /2 records got their number: R-0012 to R-0013\. Every record has its number/u);
                const list = await fetch(`${app.baseUrl}/?surface=${proof_world_js_1.N}surface.${own_numbering_fixture_js_1.ZONES}_list`, { headers: HEADERS });
                strict_1.default.match(await list.text(), />Give numbers \(2\)<\/button>/u);
                strict_1.default.match(await give(own_numbering_fixture_js_1.ZONES, null), /2 records got their number: Z-1 to Z-2/u);
            });
            await t.test('a first number another company has is refused without telling it', async () => {
                const low = await draft({
                    ...own_numbering_fixture_js_1.NUMBERED.agreements.draft(),
                    start: '0002',
                });
                strict_1.default.equal(low.status, 'refused');
                const { message } = low;
                strict_1.default.match(message, /A number from A-0002 on is already in “Agreement number” in one of your companies/u);
                strict_1.default.doesNotMatch(message, /015\d/u);
            });
        }
        finally {
            await close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
