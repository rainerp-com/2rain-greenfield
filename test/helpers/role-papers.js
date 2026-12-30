"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GONE = exports.NOT_SEEN = void 0;
exports.rolePapers = rolePapers;
/**
 * ROLE-PDF-1: what its database tests share. A hire with its lines and client
 * and a job with its lines, each with a paper, and one person who holds one
 * role with ticks in one company. The names and amounts are test data only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_gateway_js_1 = require("../../packages/runtime/src/document-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const document_pdf_text_js_1 = require("./document-pdf-text.js");
const role_papers_design_js_1 = require("./role-papers-design.js");
__exportStar(require("./role-papers-design.js"), exports);
exports.NOT_SEEN = 'This paper shows something you may not see, so it does not open for you.';
exports.GONE = 'This attachment or record is unavailable.';
async function rolePapers({ pool, runtime, world, }) {
    const { tenantId, environmentId } = runtime.identity;
    const documents = runtime.documents;
    const as = (work, actor = 'buyer') => runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, work);
    const person = await as((view) => Promise.resolve(view.principalId));
    let live = {};
    const design = async () => {
        live = (await pool.query('SELECT platform.document_app($1,$2) AS app', [tenantId, environmentId])).rows[0].app;
    };
    await design();
    const boundary = [
        ['semantic-query-boundary', 'gateway.semantic-query'],
        ['semantic-operation-boundary', 'gateway.semantic-operation'],
        ['legal-entity-read-scope', 'scope.legal-entity'],
    ].map(([permission, resource]) => [
        `northstar.runtime:permission.${permission}`,
        `northstar.runtime:${resource}`,
    ]);
    /** The person holds one role, in `at`, with these reads and ticks. */
    const hold = async (reads, choices, { at = agent_world_js_1.COMPANY, alone = true, key = 'clerk', 
    /** Other permissions of the application, beside the reads. */
    may = [], } = {}) => {
        if (alone)
            await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at = now()
                WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`, [tenantId, environmentId, person]);
        const role = (0, node_crypto_1.randomUUID)();
        await pool.query('INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, $4)', [tenantId, environmentId, role, `staff-business:${key}:${role}`]);
        const permissions = [
            ...reads.map((one) => `${role_papers_design_js_1.NS}permission.${one}_read`),
            ...may,
        ];
        const brought = (0, index_js_1.roleChoiceGrants)(live, {
            applicationPermissions: permissions,
            choices,
        });
        // The database works out the same rights from the same ticks.
        strict_1.default.deepEqual((await pool.query('SELECT north_star_internal.staff_choice_grants($1::jsonb, $2::jsonb) AS grants', [
            JSON.stringify(live),
            JSON.stringify({
                applicationPermissions: permissions,
                choices,
            }),
        ])).rows[0].grants, brought);
        const pairs = [
            ...boundary,
            ...live.permissions
                .filter((one) => permissions.includes(one.permissionId))
                .map((one) => [one.permissionId, one.resource.targetId]),
            ...brought,
        ];
        for (const [permission, resource] of pairs)
            await pool.query('INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1, $2, $3, $4, $5)', [tenantId, environmentId, role, permission, resource]);
        await pool.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
             VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`, [tenantId, environmentId, person, role, at]);
        return role;
    };
    const at = (of, recordId, companyId = agent_world_js_1.COMPANY) => ({
        surfaceId: `${role_papers_design_js_1.NS}surface.custom_${of}_detail`,
        recordId,
        companyId,
    });
    const make = (target, { templateId }, actor = 'buyer', without = null) => {
        const limit = (0, document_gateway_js_1.documentDeadline)();
        return as((view) => documents.generate(view, target, templateId, (0, node_crypto_1.randomUUID)(), limit.signal, limit, without), actor);
    };
    const open = async (target, file, actor = 'buyer') => {
        let body = Buffer.alloc(0);
        await as((view) => documents.read(view, target, file.linkId, file.versionId, (_, bytes) => {
            body = Buffer.from(bytes);
        }), actor);
        return (0, document_pdf_text_js_1.documentPdfText)(body);
    };
    const files = async (target, actor = 'buyer') => (await as((view) => documents.list(view, target), actor)).map(({ versionId }) => versionId);
    const add = (target, actor = 'buyer') => {
        const limit = (0, document_gateway_js_1.documentDeadline)();
        return as((view) => documents.upload(view, target, {
            retryKey: (0, node_crypto_1.randomUUID)(),
            fieldId: null,
            categoryId: null,
            fileName: 'photo.png',
            contentType: 'image/png',
        }, () => Promise.resolve(role_papers_design_js_1.PIXEL), limit.signal, limit), actor);
    };
    const refused = async (work, status, message) => {
        await strict_1.default.rejects(work, (error) => {
            strict_1.default.ok(error instanceof document_gateway_js_1.DocumentRequestError, String(error));
            strict_1.default.deepEqual([error.status, error.message], [status, message]);
            return true;
        });
    };
    const papers = async () => Number((await pool.query('SELECT count(*) AS n FROM platform.document_versions')).rows[0].n);
    const inOrder = (paperText, words) => {
        let from = 0;
        for (const word of words) {
            const found = paperText.indexOf(word, from);
            strict_1.default.ok(found >= 0, `${word} in:\n${paperText}`);
            from = found + word.length;
        }
    };
    /** All that the quote of the hire prints; the two lines in either order. */
    const whole = (paperText) => {
        inOrder(paperText, ['Hire 7', '451.25', 'Maple Farm', 'What you hire']);
        inOrder(paperText, ['What you hire', 'Digger', '120.75']);
        inOrder(paperText, ['What you hire', 'Trailer', '35.25']);
    };
    const farm = async () => {
        const farm = (await world.create('custom_client', {
            name: 'Maple Farm',
            address: '12 Hill Road',
        })).recordId;
        const hire = (await world.create('custom_hire', { name: 'Hire 7', price: '451.25' }, { client: farm })).recordId;
        for (const [n, what, rate] of [
            ['1', 'Digger', '120.75'],
            ['2', 'Trailer', '35.25'],
        ])
            await world.create('custom_hire_lines', { line_number: n, what, rate }, { parent: hire });
        return at('hire', hire);
    };
    /** Somebody a job may name; `own`: the person who signs in. */
    const party = async (name, own = false) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const done = await world.invoke('party_create', {
            recordId,
            values: {
                [`${role_papers_design_js_1.NS}field.party_name`]: name,
                [`${role_papers_design_js_1.NS}field.party_number`]: `P-${name.split(' ')[0]}`,
                [`${role_papers_design_js_1.NS}field.party_contact_summary`]: 'In person',
            },
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        const worker = await world.invoke('party_role_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: {
                [`${role_papers_design_js_1.NS}field.party_role_kind`]: `${role_papers_design_js_1.NS}option.worker`,
                [`${role_papers_design_js_1.NS}field.party_role_status`]: `${role_papers_design_js_1.NS}option.active`,
            },
            relations: { [`${role_papers_design_js_1.NS}relation.party_role_party`]: recordId },
        });
        strict_1.default.equal(worker.outcome, 'succeeded', JSON.stringify(worker));
        if (own) {
            await pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
             VALUES($1,$2,$3,$4,'Sam Own','attended','active') ON CONFLICT DO NOTHING`, [tenantId, environmentId, person, (0, node_crypto_1.randomBytes)(32)]);
            await pool.query(`INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
             VALUES($1,$2,$3,$4,$5,$3)`, [tenantId, environmentId, person, `${role_papers_design_js_1.NS}entity.party`, recordId]);
        }
        return recordId;
    };
    return {
        add,
        as,
        at,
        design,
        documents,
        environmentId,
        farm,
        files,
        hold,
        inOrder,
        make,
        open,
        papers,
        party,
        person,
        refused,
        tenantId,
        whole,
    };
}
