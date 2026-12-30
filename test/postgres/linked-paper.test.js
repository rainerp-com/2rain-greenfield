"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-572 (estimate 240 s)
/**
 * PAPERS-LINKED-1 on PostgreSQL: a paper prints the records that link to its
 * record, what stands under each, their sum and the total the page works out,
 * by the page's own requests. What the maker may not see is named before the
 * paper is made and never printed as 0; a made paper keeps its bytes whatever
 * happens to those records; another company's records never count.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const document_template_draft_js_1 = require("../../packages/customization/src/document-template-draft.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const linked_paper_design_js_1 = require("../helpers/linked-paper-design.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const postgres_js_1 = require("../helpers/postgres.js");
const parsed = (patch) => {
    const result = (0, index_js_1.parseCustomizationPatch)(patch);
    strict_1.default.equal(result.status, 'parsed', JSON.stringify(result));
    return result.patch;
};
const VISIT = 'northstar.app:entity.custom_visit';
const TYPES = parsed({
    kind: 'changeSet',
    patches: [
        ...linked_paper_design_js_1.JOB.type,
        ...linked_paper_design_js_1.HIRE.type,
        // What was bought for the job, each in the currency it was paid in.
        {
            kind: 'addRecordType',
            label: 'Purchase',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency', required: true },
                {
                    label: 'Cost',
                    type: 'money',
                    currency: { kind: 'stored', fieldLabel: 'Currency' },
                    required: true,
                },
            ],
        },
        {
            kind: 'addLink',
            entity: 'northstar.app:entity.custom_purchase',
            target: linked_paper_design_js_1.JOB.entity,
            label: 'Job',
            required: false,
        },
        // Visits to the job, each by a person, and what they cost it.
        {
            kind: 'addRecordType',
            label: 'Visit',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Fee', type: 'decimal', scale: 2, required: true },
            ],
        },
        {
            kind: 'addLink',
            entity: VISIT,
            target: linked_paper_design_js_1.JOB.entity,
            label: 'Job',
            required: false,
        },
        {
            kind: 'addLink',
            entity: VISIT,
            target: 'northstar.app:entity.party',
            label: 'Fitter',
            required: false,
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: linked_paper_design_js_1.JOB.entity,
            value: {
                kind: 'total',
                label: 'Fees',
                relationId: 'northstar.app:relation.custom_visit_job',
                aggregandFieldId: 'northstar.app:field.custom_visit_fee',
            },
        },
        // Items kept on a shelf that every company shares.
        {
            kind: 'addRecordType',
            label: 'Shelf',
            companyOwnership: 'tenantShared',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'addLink',
            entity: 'northstar.app:entity.item',
            target: 'northstar.app:entity.custom_shelf',
            label: 'Shelf',
            required: false,
        },
    ],
});
/** Fitters see the visits that are their own, and no other. */
const FITTERS = [
    {
        kind: 'saveStaffRole',
        role: {
            roleKey: 'fitter',
            label: 'Fitter',
            applicationPermissions: ['northstar.app:permission.custom_visit_read'],
        },
    },
    {
        kind: 'declareRoleReads',
        roleKey: 'fitter',
        entity: VISIT,
        hiddenFields: [],
        ownBy: 'northstar.app:relation.custom_visit_fitter',
    },
].map(parsed);
const shipped = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
/** An item's cost is told where goods come in at one (COST-HOME-1). */
const SUPPLY = (0, part_for_record_designs_js_1.supplyChanges)(shipped).map(parsed);
const applied = (0, index_js_1.applyCustomizationPatches)(shipped, [...SUPPLY, TYPES], undefined, true);
strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
const papers = {
    job: linked_paper_design_js_1.JOB.paper(applied.authored),
    hire: linked_paper_design_js_1.HIRE.paper(applied.authored),
};
const bought = 'northstar.app:field.custom_purchase_';
/** Only a figure of the linked records, none of their rows. */
const figureOnly = linked_paper_design_js_1.JOB.paper(applied.authored, {
    label: 'Total sheet',
    documentKind: 'quote',
    identityField: linked_paper_design_js_1.JOB.field('name'),
    fields: [linked_paper_design_js_1.JOB.field('name')],
    under: [linked_paper_design_js_1.JOB.agreed],
    format: { currency: 'CAD' },
});
const costs = linked_paper_design_js_1.JOB.paper(applied.authored, {
    label: 'Cost sheet',
    documentKind: 'workOrder',
    identityField: linked_paper_design_js_1.JOB.field('name'),
    fields: [linked_paper_design_js_1.JOB.field('name')],
    linked: {
        relation: 'northstar.app:relation.custom_purchase_job',
        label: 'Bought',
        columns: [`${bought}name`, `${bought}cost`],
        sum: `${bought}cost`,
    },
    format: { currency: 'CAD' },
});
const fees = linked_paper_design_js_1.JOB.paper(applied.authored, {
    label: 'Fee sheet',
    documentKind: 'quote',
    identityField: linked_paper_design_js_1.JOB.field('name'),
    fields: [linked_paper_design_js_1.JOB.field('name')],
    under: ['northstar.app:field.custom_job_fees'],
    format: { currency: 'CAD' },
});
const shelf = (0, document_template_draft_js_1.draftDocumentTemplate)((0, linked_paper_design_js_1.paperTargets)(applied.authored), {
    kind: 'addDocumentTemplateRevision',
    entity: 'northstar.app:entity.custom_shelf',
    templateEdit: {
        label: 'Shelf sheet',
        documentKind: 'workOrder',
        identityField: 'northstar.app:field.custom_shelf_name',
        fields: ['northstar.app:field.custom_shelf_name'],
        linked: {
            relation: 'northstar.app:relation.custom_item_shelf',
            query: 'northstar.app:query.item_list',
            label: 'On it',
            columns: [
                'northstar.app:field.item_name',
                'northstar.app:field.item_standard_cost_cad',
            ],
            sum: 'northstar.app:field.item_standard_cost_cad',
        },
        format: { currency: 'CAD' },
    },
});
/** The hire's paper, with no stage named: every delivery with its stage. */
const everyStage = linked_paper_design_js_1.HIRE.paper(applied.authored, {
    ...linked_paper_design_js_1.HIRE.edit,
    label: 'Every delivery',
    linked: { ...linked_paper_design_js_1.HIRE.edit.linked, leaveOutStages: [] },
});
/** The same job without the new choice: only its own fields. */
const plain = linked_paper_design_js_1.JOB.paper(applied.authored, {
    label: 'Plain sheet',
    documentKind: 'quote',
    identityField: linked_paper_design_js_1.JOB.field('name'),
    fields: [linked_paper_design_js_1.JOB.field('name'), linked_paper_design_js_1.JOB.field('discount')],
    format: { currency: 'CAD' },
});
(0, node_test_1.default)('a paper shows what stands on linked records', { timeout: 900_000 }, async (t) => (0, postgres_js_1.withEphemeralPostgres)('linked-paper', async ({ connection: c, pool }) => {
    await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
    const app = await (0, composition_root_js_1.startComposedApplication)({
        compiledApplication: (0, combined_business_js_1.installableRelease)([
            ...SUPPLY,
            TYPES,
            ...FITTERS,
            parsed(papers.job),
            parsed(papers.hire),
            parsed(plain),
            parsed(figureOnly),
            parsed(costs),
            parsed(fees),
            parsed(shelf),
            parsed(everyStage),
        ]),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'linked-paper',
        documentDemoScanner: true,
    });
    try {
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
        const make = async (surface, record, template, { as = 'manager', ...more } = {}, company = agent_world_js_1.COMPANY) => {
            const url = new URL('/documents', app.baseUrl);
            url.search = new URLSearchParams({
                surface: `northstar.app:surface.${surface}_detail`,
                record,
                ...(company && { company }),
                template,
                ...more,
            }).toString();
            return fetch(url, {
                method: more.mode === 'generate' ? 'POST' : 'GET',
                headers: {
                    origin: app.baseUrl,
                    cookie: `northstar-demo-actor=${as}`,
                },
            });
        };
        const pdf = async (response) => {
            strict_1.default.equal(response.status, 200, await response.clone().text());
            return Buffer.from(await response.arrayBuffer());
        };
        const made = async (surface, record, template, more = {}, company = agent_world_js_1.COMPANY) => {
            const response = await make(surface, record, template, { mode: 'generate', retryKey: (0, node_crypto_1.randomUUID)(), ...more }, company);
            strict_1.default.equal(response.status, 201, await response.clone().text());
            const paper = (await response.json());
            const bytes = async () => pdf(await make(surface, record, template, {
                mode: 'download',
                version: paper.versionId,
                link: paper.linkId,
            }, company));
            return { ...paper, bytes };
        };
        const inOrder = (text, words) => {
            let from = 0;
            for (const word of words) {
                const at = text.indexOf(word, from);
                strict_1.default.ok(at >= 0, `${word} after ${String(from)} in:\n${text}`);
                from = at + word.length;
            }
        };
        const sectionsOf = async (design, names) => {
            const [type, part] = [design.entity, design.partEntity].map((one) => one.split(':entity.')[1]);
            const record = (await world.create(type, { name: 'Gate', discount: '-30' })).recordId;
            const parts = [];
            for (const [index, [name, price, note]] of names.entries()) {
                const { recordId } = await world.create(part, 
                // Entered last first: the paper's order is its own.
                { name, position: String(100 - index), price, note }, { [type.replace('custom_', '')]: record });
                parts.push(recordId);
                for (const n of [1, 2])
                    await world.create(`${part}_lines`, {
                        line_number: String(n),
                        what: `${name} part ${String(n)}`,
                        quantity: String(n),
                    }, { parent: recordId });
            }
            return { record, parts, part, type };
        };
        const change = async (type, record, values) => {
            const { revision } = await world.read(type, record);
            const done = await world.invoke(`${type}_update`, {
                recordId: record,
                expectedRevision: revision,
                patch: Object.fromEntries(Object.entries(values).map(([name, value]) => [
                    `northstar.app:field.${type}_${name}`,
                    value,
                ])),
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        const job = await sectionsOf(linked_paper_design_js_1.JOB, [
            ['Doors', '700', null],
            ['Frame', '1500', 'Painted'],
            ['Posts', '2400', 'Set in concrete'],
        ]);
        const job2 = await sectionsOf(linked_paper_design_js_1.JOB, [['Other', '99', null]]);
        let first;
        let original;
        await t.test('sections in their order, the lines under each, the sum, the discount and the total of the page', async () => {
            const page = await world.read(job.type, job.record);
            strict_1.default.equal(Number(page.values[linked_paper_design_js_1.JOB.agreed]), 4570);
            first = await made(job.type, job.record, papers.job.templateId);
            original = await first.bytes();
            const text = (0, document_pdf_text_js_1.documentPdfText)(original);
            inOrder(text, [
                'Name: Gate',
                'Section',
                'Posts',
                'Set in concrete',
                '2,400.00',
                'Posts part 1',
                'Posts part 2',
                'Frame',
                '1,500.00',
                'Frame part 1',
                'Doors',
                '-',
                '700.00',
                'Doors part 2',
                'Total',
                '4,600.00',
                'Discount: -30.00',
                'Agreed total: 4,570.00',
            ]);
            strict_1.default.ok(!text.includes('Other'), 'another job’s section');
        });
        await t.test('the same paper of another trade', async () => {
            const hire = await sectionsOf(linked_paper_design_js_1.HIRE, [
                ['Second drop', '40.5', null],
                ['First drop', '59.5', null],
            ]);
            const text = (0, document_pdf_text_js_1.documentPdfText)(await (await made(hire.type, hire.record, papers.hire.templateId)).bytes());
            inOrder(text, [
                'First drop',
                '59.50',
                'First drop part 1',
                'Second drop',
                '40.50',
                '100.00',
                'Agreed total: 70.00',
            ]);
        });
        await t.test('a section changed, taken off or added later leaves the made paper as it was', async () => {
            const [doors, , posts] = job.parts;
            await change(job.part, doors, { price: '900' });
            const second = (0, document_pdf_text_js_1.documentPdfText)(await (await made(job.type, job.record, papers.job.templateId)).bytes());
            inOrder(second, ['900.00', '4,800.00', 'Agreed total: 4,770.00']);
            const archive = async (type, record) => {
                const { revision } = await world.read(type, record);
                const gone = await world.invoke(`${type}_archive`, {
                    recordId: record,
                    expectedRevision: revision,
                });
                strict_1.default.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
            };
            const under = await world.list(linked_paper_design_js_1.JOB.lineList, {
                parentScope: { recordId: posts, relationId: linked_paper_design_js_1.JOB.lines },
            });
            const what = ({ values }) => Object.values(values)
                .map(String)
                .find((value) => value.startsWith('Posts part '));
            // BATCH-274: one line removed, the section and its other line stay.
            const [gone, kept] = under;
            await archive(`${job.part}_lines`, gone.recordId);
            const without = (0, document_pdf_text_js_1.documentPdfText)(await (await made(job.type, job.record, papers.job.templateId)).bytes());
            strict_1.default.ok(!without.includes(what(gone)), without);
            inOrder(without, ['Posts', '2,400.00', what(kept)]);
            await archive(`${job.part}_lines`, kept.recordId);
            await archive(job.part, posts);
            strict_1.default.ok((await first.bytes()).equals(original));
            const third = (0, document_pdf_text_js_1.documentPdfText)(await (await made(job.type, job.record, papers.job.templateId)).bytes());
            strict_1.default.ok(!third.includes('Posts'));
            inOrder(third, ['2,400.00', 'Agreed total: 2,370.00']);
        });
        await t.test('a cancelled delivery is left out where the owner says so, and says its stage where not', async () => {
            const hire = await sectionsOf(linked_paper_design_js_1.HIRE, [
                ['Gate opener', '900', null],
                ['Doors', '700', null],
                ['Frame', '1500', null],
                ['Posts', '2400', null],
            ]);
            const act = async (record, action) => {
                const { revision } = await world.read(hire.part, record);
                const done = await world.invoke(`${hire.part}_action_${action}`, {
                    recordId: record,
                    expectedRevision: revision,
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            await act(hire.parts[0], 'cancel');
            const page = await world.read(hire.type, hire.record);
            strict_1.default.equal(Number(page.values[linked_paper_design_js_1.HIRE.agreed]), 4570);
            const text = (0, document_pdf_text_js_1.documentPdfText)(await (await made(hire.type, hire.record, papers.hire.templateId)).bytes());
            strict_1.default.ok(!text.includes('Gate opener'), 'a cancelled delivery');
            strict_1.default.ok(!text.includes('Stage'), text);
            inOrder(text, ['4,600.00', 'Agreed total: 4,570.00']);
            const all = (0, document_pdf_text_js_1.documentPdfText)(await (await made(hire.type, hire.record, everyStage.templateId)).bytes());
            inOrder(all, [
                'Stage',
                'Posts',
                '2,400.00',
                'Planned',
                'Gate opener',
                '900.00',
                'Cancelled',
                '5,500.00',
                'Agreed total: 4,570.00',
            ]);
        });
        await t.test('amounts in two currencies are never added up', async () => {
            const buy = (name, currency, cost) => world.create('custom_purchase', { name, currency, cost }, { job: job.record });
            await buy('Steel', 'CAD', '100.1');
            await buy('Paint', 'CAD', '20.05');
            const text = (0, document_pdf_text_js_1.documentPdfText)(await (await made(job.type, job.record, costs.templateId)).bytes());
            inOrder(text, [
                'Paint',
                '20.05',
                'Steel',
                '100.10',
                'Total',
                '120.15',
            ]);
            await buy('Motor', 'USD', '5');
            const refused = await make(job.type, job.record, costs.templateId, {
                mode: 'generate',
                retryKey: (0, node_crypto_1.randomUUID)(),
            });
            strict_1.default.equal(refused.status, 422, 'an amount in dollars of another country');
            strict_1.default.match((await refused.json()).message, /“Cost” holds an amount in USD and this paper is in CAD/u);
        });
        const withdraw = async (permission) => {
            const taken = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL', [permission]);
            strict_1.default.ok(taken.rowCount, permission);
            return () => pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1', [permission]);
        };
        await t.test('lines the maker may not see are left out by name, the sections stay', async (one) => {
            const back = await withdraw(`northstar.app:permission.${job.part}_lines_read`);
            // Also when a claim below fails: the next case starts whole.
            one.after(back);
            const asked = await make(job.type, job.record, papers.job.templateId, { mode: 'generate', retryKey: (0, node_crypto_1.randomUUID)() });
            const question = (await asked.json());
            strict_1.default.equal(asked.status, 409, question.message);
            strict_1.default.match(question.message, /may not see: the lines under “Section”\. Nothing was made\./u);
            const paper = await made(job.type, job.record, papers.job.templateId, { without: question.without });
            const text = (0, document_pdf_text_js_1.documentPdfText)(await paper.bytes());
            inOrder(text, ['Frame', '1,500.00', 'Doors', '2,400.00']);
            strict_1.default.ok(!text.includes('part 1'), text);
            strict_1.default.ok(text.includes('Agreed total: 2,370.00'), text);
            await back();
        });
        await t.test('what the maker may not see is named, asked about and never printed as 0', async (one) => {
            const sheet = await made(job.type, job.record, figureOnly.templateId);
            strict_1.default.match((0, document_pdf_text_js_1.documentPdfText)(await sheet.bytes()), /Agreed total: 2,370\.00/u);
            // It names no section, and still keeps those it was added up from.
            const kept = await pool.query(`SELECT r->>'recordId' AS record FROM platform.document_versions v,
                 jsonb_array_elements(v.generated_source->'queries') q, jsonb_array_elements(q->'rows') r
               WHERE v.version_id=$1 AND q ? 'path'`, [sheet.versionId]);
            strict_1.default.deepEqual(kept.rows.map(({ record }) => record).sort(), job.parts.slice(0, 2).sort(), 'the sections behind a figure');
            const permission = `northstar.app:permission.${job.part}_read`;
            const back = await withdraw(permission);
            // Also when a claim below fails: the next case starts whole.
            one.after(back);
            const count = async () => Number((await pool.query('SELECT count(*) AS n FROM platform.document_versions')).rows[0].n);
            const before = await count();
            const asked = await make(job.type, job.record, papers.job.templateId, { mode: 'generate', retryKey: (0, node_crypto_1.randomUUID)() });
            const question = (await asked.json());
            strict_1.default.equal(asked.status, 409, question.message);
            strict_1.default.match(question.message, /^This paper leaves out what you may not see: “Section”, “Agreed total”\. Nothing was made\./u);
            strict_1.default.equal(await count(), before, 'nothing is made unasked');
            const preview = (0, document_pdf_text_js_1.documentPdfText)(await pdf(await make(job.type, job.record, papers.job.templateId, {
                mode: 'template-preview',
            })));
            strict_1.default.ok(preview.includes('may not see: “Section”') ||
                preview.includes('may not see: \u0093Section\u0094'), preview);
            const wrong = await make(job.type, job.record, papers.job.templateId, {
                mode: 'generate',
                retryKey: (0, node_crypto_1.randomUUID)(),
                without: (0, node_crypto_1.createHash)('sha256').update('yes').digest('hex'),
            });
            strict_1.default.equal(wrong.status, 409, 'a yes to another list');
            const text = (0, document_pdf_text_js_1.documentPdfText)(await (await made(job.type, job.record, papers.job.templateId, {
                without: question.without,
            })).bytes());
            strict_1.default.ok(text.includes('Discount: -30.00'), text);
            for (const word of ['Section', 'Frame', 'Agreed total', '0.00\n'])
                strict_1.default.ok(!text.replace('-30.00', '').includes(word), `${word} in\n${text}`);
            // A figure alone was added up from sections too.
            const figure = await make(job.type, job.record, figureOnly.templateId, {
                mode: 'download',
                version: sheet.versionId,
                link: sheet.linkId,
            });
            strict_1.default.equal(figure.status, 404, 'a figure of unseen records');
            // The earlier paper was made from sections: it is closed as well.
            const closed = await make(job.type, job.record, papers.job.templateId, {
                mode: 'download',
                version: first.versionId,
                link: first.linkId,
            });
            strict_1.default.equal(closed.status, 404, 'a paper of unseen records');
            await back();
            strict_1.default.ok((await first.bytes()).equals(original));
        });
        await t.test('a kept paper opens only for who may see all that is on it', async (one) => {
            const buyer = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (view) => view.principalId);
            const { tenantId, environmentId } = app.runtime.identity;
            const at = [tenantId, environmentId, buyer];
            const opened = (surface, record, paper, as, company = agent_world_js_1.COMPANY) => make(surface, record, '', {
                as,
                mode: 'download',
                version: paper.versionId,
                link: paper.linkId,
            }, company);
            const closed = async (response) => {
                strict_1.default.equal(response.status, 404, 'a paper that tells a figure');
                strict_1.default.equal((await response.json()).message, 'This paper shows something you may not see, so it does not open for you.');
            };
            /** A record of a type that all companies share. */
            const shared = async (type, values, links = {}) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const named = (kind, all) => Object.fromEntries(Object.entries(all).map(([name, value]) => [
                    `northstar.app:${kind}.${name}`,
                    value,
                ]));
                const done = await world.invoke(`${type}_create`, {
                    recordId,
                    values: named('field', values),
                    relations: named('relation', links),
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                return recordId;
            };
            const party = (name) => shared('party', {
                party_name: name,
                party_number: `P-${name}`,
                party_contact_summary: 'In person',
            });
            const [me, colleague] = [await party('Sam'), await party('Robin')];
            for (const [fitter, fee] of [
                [me, '40.5'],
                [colleague, '59.5'],
            ])
                await world.create('custom_visit', { name: 'Visit', fee }, { job: job.record, fitter });
            const paper = await made(job.type, job.record, fees.templateId);
            strict_1.default.match((0, document_pdf_text_js_1.documentPdfText)(await paper.bytes()), /Fees: 100\.00/u);
            // The buyer reads every list, and so the paper.
            strict_1.default.equal((await opened(job.type, job.record, paper, 'buyer')).status, 200);
            // Then only the visits that are their own: the page keeps the
            // figure from them, and so does the paper somebody else made.
            await pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
               VALUES($1,$2,$3,decode(repeat('07',32),'hex'),'Sam','attended','active') ON CONFLICT DO NOTHING`, at);
            await pool.query(`INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
               VALUES($1,$2,$3,'northstar.app:entity.party',$4,$3)`, [...at, me]);
            const roles = `UPDATE platform.current_policy_roles r SET role_key = $4 || r.role_id::text
              FROM platform.current_policy_memberships m
              WHERE (m.tenant_id,m.environment_id,m.role_id)=(r.tenant_id,r.environment_id,r.role_id)
                AND (r.tenant_id,r.environment_id,m.principal_id)=($1,$2,$3)`;
            await pool.query(roles, [...at, 'staff-business:fitter:']);
            one.after(() => pool.query(roles, [...at, 'demo-']));
            await closed(await opened(job.type, job.record, paper, 'buyer'));
            strict_1.default.equal((await opened(job.type, job.record, paper, 'manager')).status, 200);
            await pool.query(roles, [...at, 'demo-']);
            // What an item costs, on a shelf's paper.
            const kept = await shared('custom_shelf', {
                custom_shelf_name: 'A1',
            });
            await shared('item', {
                item_sku: 'BOLT-1',
                item_name: 'Bolt',
                item_base_unit: 'EA',
                item_standard_cost_cad: '20',
            }, { custom_item_shelf: kept });
            const sheet = await made('custom_shelf', kept, shelf.templateId, {}, '');
            strict_1.default.match((0, document_pdf_text_js_1.documentPdfText)(await sheet.bytes()), /Bolt\n20\nTotal\n20/u);
            strict_1.default.equal((await opened('custom_shelf', kept, sheet, 'buyer', '')).status, 200);
            const costs = (revoked) => pool.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at=${revoked}
                 FROM platform.current_policy_memberships m
                 WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                   AND (g.tenant_id,g.environment_id,m.principal_id)=($1,$2,$3)
                   AND g.permission_id='northstar.app:permission.inventory_movement_read'`, at);
            strict_1.default.ok((await costs('clock_timestamp()')).rowCount);
            one.after(() => costs('NULL'));
            await closed(await opened('custom_shelf', kept, sheet, 'buyer', ''));
        });
        await t.test('more sections than a paper holds are refused in words', async () => {
            for (let n = 0; n < 100; n++)
                await world.create(job2.part, { name: `S${String(n)}`, position: String(n), price: '1' }, { job: job2.record });
            const refused = await make(job2.type, job2.record, papers.job.templateId, { mode: 'generate', retryKey: (0, node_crypto_1.randomUUID)() });
            strict_1.default.equal(refused.status, 422);
            strict_1.default.match((await refused.json()).message, /“Section” takes in 101 records and a paper shows or adds up at most 100/u);
        });
        await t.test('a hundred sections with three hundred lines are made in time', async () => {
            const record = (await world.create(job.type, { name: 'Bridge', discount: '-30' })).recordId;
            await Promise.all([0, 1, 2, 3].map(async (part) => {
                for (let n = part; n < 100; n += 4) {
                    const { recordId } = await world.create(job.part, {
                        name: `Part ${String(n)}`,
                        position: String(n),
                        price: '1',
                    }, { job: record });
                    for (const line of ['1', '2', '3'])
                        await world.create(`${job.part}_lines`, {
                            line_number: line,
                            what: `Bolt ${line}`,
                            quantity: '2',
                        }, { parent: recordId });
                }
            }));
            const from = performance.now();
            const paper = await made(job.type, record, papers.job.templateId);
            const seconds = (performance.now() - from) / 1000;
            t.diagnostic(`100 sections, 300 lines: ${seconds.toFixed(1)} s`);
            const text = (0, document_pdf_text_js_1.documentPdfText)(await paper.bytes());
            inOrder(text, [
                'Part 0',
                'Part 99',
                '100.00',
                'Agreed total: 70.00',
            ]);
            strict_1.default.equal(text.split('Bolt 3').length - 1, 100);
            // A request has 30 seconds.
            strict_1.default.ok(seconds < 20, `${seconds.toFixed(1)} s`);
        });
        await t.test('a paper without the new choice says what it did', async () => {
            const sheet = await made(job.type, job.record, plain.templateId);
            const { rows } = await pool.query('SELECT generated_source AS source FROM platform.document_versions WHERE version_id=$1', [sheet.versionId]);
            const { source } = rows[0];
            strict_1.default.ok(!('leftOut' in source));
            strict_1.default.deepEqual(Object.keys(source.queries[0]).sort(), [
                'companyId',
                'entityId',
                'fields',
                'parentRelationId',
                'queryDigest',
                'queryId',
                'rows',
            ]);
        });
    }
    finally {
        await app.close();
    }
}));
