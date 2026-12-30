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
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-421 (estimate 302 s)
/**
 * LINK-SET-LATER S1 (docs/design-notes/LINK-SET-LATER.md §2, §3, §6; ADR-0052
 * §4 amended 2026-12-06; confirm2 B1-B4): a link is set, changed or cleared
 * on a record that already exists, by a hand-authored `setRelationEffect`
 * operation, always confirmed by a person. C-numbers are the note's controls.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const link_set_fixture_js_1 = require("../helpers/link-set-fixture.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const key = (n) => `75000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let worlds;
let release;
let running;
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        running = (0, agent_world_js_1.withAgentWorlds)('link-set-later', async (w) => {
            worlds = w;
            ready();
            await new Promise((done) => (release = done));
        }).catch(failed);
    });
});
(0, node_test_1.after)(async () => {
    release?.();
    await running;
});
async function openWorld(name) {
    const world = (await worlds.fresh(name, (0, link_set_fixture_js_1.linkSetRelease)()));
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    admin.on('error', () => undefined);
    const physical = (0, link_set_fixture_js_1.linkSetStorage)();
    /** The stored row(s) for a record id: link values, revision, company. */
    const row = async (recordId) => (await admin.query(`SELECT "${physical.billing}"::text AS billing,
                "${physical.parent}"::text AS parent,
                revision::text AS revision, legal_entity_id::text AS company
           FROM north_star_module."${physical.table}"
          WHERE record_id = $1 ORDER BY legal_entity_id`, [recordId])).rows;
    const audits = async (recordId, operationId) => (await admin.query(`SELECT changes, execution_principal_id::text, revision::text
           FROM platform.trust_business_change_documents
          WHERE record_id = $1 AND action_id = $2 ORDER BY revision`, [recordId, operationId])).rows;
    const account = async (limit, company = agent_world_js_1.COMPANY) => (await (0, agent_world_js_1.worldOver)(world.runtime, world.databaseName, world.databaseUrl, world.tenantSlug, company).create('custom_account', {
        name: `Account ${String(limit)}`,
        credit_limit: String(limit),
    })).recordId;
    const site = async (amount, relations = {}, recordId, company = agent_world_js_1.COMPANY) => (await (0, agent_world_js_1.worldOver)(world.runtime, world.databaseName, world.databaseUrl, world.tenantSlug, company).create('custom_site', { name: `Site ${String(amount)}`, amount: String(amount) }, relations, recordId)).recordId;
    const revision = async (recordId) => Number((await row(recordId))[0].revision);
    /**
     * One set call. By default it is a person's confirmed call on the page
     * (UI, a grant minted for this exact input); each option takes one part of
     * that away.
     */
    const set = async (operationId, recordId, target, options = {}) => {
        const input = {
            recordId,
            expectedRevision: options.expectedRevision ?? (await revision(recordId)),
            ...(target === undefined ? {} : { target }),
        };
        return world.runtime.entry.run(MANAGER, (view) => world.runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: options.idempotencyKey ?? (0, node_crypto_1.randomUUID)(),
            confirmationGrant: options.grant === false
                ? null
                : world.runtime.operationMediation.issueConfirmationGrant(view, operationId, input),
        }, world.runtime.operationMediation.issueInvocation(view, options.channel ?? 'UI', options.company === null ? undefined : (options.company ?? agent_world_js_1.COMPANY))));
    };
    /**
     * The call must be refused; the whole refusal comes back serialized. A
     * call that succeeds fails here with node's "Missing expected rejection",
     * naming the claim that was broken.
     */
    const refuses = async (call, claim) => {
        let serialized = '';
        await strict_1.default.rejects(call, (error) => {
            serialized = JSON.stringify([
                error.code ?? null,
                error.subjectId ?? null,
                error.message ?? null,
                error.details ?? null,
            ]);
            return true;
        }, claim);
        return serialized;
    };
    const move = async (recordId, action) => {
        const moved = await world.invoke(`custom_site_action_${action}`, {
            recordId,
            expectedRevision: await revision(recordId),
        });
        strict_1.default.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
    };
    const archive = async (local, recordId) => {
        const archived = await world.invoke(`${local}_archive`, {
            recordId,
            expectedRevision: Number((await world.read(local, recordId)).revision),
        });
        strict_1.default.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
    };
    const otherCompany = async () => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const created = await world.invoke('legal_entity_create', {
            recordId,
            values: {
                [`${agent_world_js_1.NS}:field.legal_entity_code`]: `LSL-${recordId.slice(0, 4)}`,
                [`${agent_world_js_1.NS}:field.legal_entity_name`]: 'Second company',
                [`${agent_world_js_1.NS}:field.legal_entity_is_default`]: false,
                [`${agent_world_js_1.NS}:field.legal_entity_status`]: `${agent_world_js_1.NS}:option.legal_entity_status_active`,
            },
        });
        strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
        return recordId;
    };
    return {
        world,
        admin,
        row,
        audits,
        account,
        site,
        set,
        refuses,
        move,
        archive,
        otherCompany,
        revision,
        close: async () => {
            await admin.end();
            await world.close();
        },
    };
}
let shared;
const world = () => (shared ??= openWorld('link-set-later'));
(0, node_test_1.after)(async () => {
    if (shared)
        await (await shared).close().catch(() => undefined);
});
const UNAVAILABLE = JSON.stringify([
    'MODULE_LINK_SET_TARGET_UNAVAILABLE',
    link_set_fixture_js_1.billingLink,
    "That record isn't available for this link.",
    {},
]);
const codeOf = (serialized) => JSON.parse(serialized)[0];
(0, node_test_1.default)('set, change and clear a link on an old record; one audit row each; a replay adds none (C3, C7)', async () => {
    const w = await world();
    const small = await w.account(100);
    const large = await w.account(1000);
    const site = await w.site(50);
    strict_1.default.equal((await w.row(site))[0].billing, null);
    const first = await w.set(link_set_fixture_js_1.setBilling, site, small, {
        idempotencyKey: key(1),
    });
    strict_1.default.equal(first.outcome, 'succeeded', JSON.stringify(first));
    strict_1.default.deepEqual((await w.row(site)).map((r) => [r.billing, r.revision]), [[small, '2']]);
    // C7: the same request again returns the first result and writes nothing.
    const replay = await w.set(link_set_fixture_js_1.setBilling, site, small, {
        idempotencyKey: key(1),
        expectedRevision: 1,
    });
    strict_1.default.equal(replay.outcome, 'succeeded', JSON.stringify(replay));
    strict_1.default.equal(await w.revision(site), 2);
    strict_1.default.equal((await w.set(link_set_fixture_js_1.setBilling, site, large)).outcome, 'succeeded');
    strict_1.default.equal((await w.set(link_set_fixture_js_1.setBilling, site, null)).outcome, 'succeeded');
    strict_1.default.deepEqual((await w.row(site)).map((r) => [r.billing, r.revision]), [[null, '4']]);
    // C3: one stored row per change, with the old and the new target.
    const rows = await w.audits(site, link_set_fixture_js_1.setBilling);
    strict_1.default.equal(rows.length, 3, 'C3/C7: a link change wrote no audit row, or a replay wrote a second one');
    const states = rows.map((r) => {
        const change = r.changes.find((c) => c.fieldId === (0, module_runtime_interpreter_js_1.auditFieldId)(link_set_fixture_js_1.billingLink));
        strict_1.default.ok(change, 'C3: the audit row does not name the link');
        return [r.revision, change.oldState, change.newState];
    });
    strict_1.default.deepEqual(states, [
        [
            '2',
            { state: 'CLEARED' },
            { representation: 'VALUE', state: 'VALUE', value: small },
        ],
        [
            '3',
            { representation: 'VALUE', state: 'VALUE', value: small },
            { representation: 'VALUE', state: 'VALUE', value: large },
        ],
        [
            '4',
            { representation: 'VALUE', state: 'VALUE', value: large },
            { state: 'CLEARED' },
        ],
    ]);
    strict_1.default.ok(rows.every((r) => r.execution_principal_id.length > 0));
});
(0, node_test_1.default)('a stale revision is refused and writes nothing (C4)', async () => {
    const w = await world();
    const account = await w.account(100);
    const site = await w.site(10);
    const parent = await w.site(5);
    strict_1.default.equal((await w.set(link_set_fixture_js_1.setParent, site, parent)).outcome, 'succeeded');
    const stale = await w.refuses(w.set(link_set_fixture_js_1.setBilling, site, account, { expectedRevision: 1 }), 'C4: a set on a stale revision was written');
    strict_1.default.equal(codeOf(stale), 'MODULE_REVISION_CONFLICT', `C4: a set on a stale revision was not refused as a conflict: ${stale}`);
    strict_1.default.deepEqual((await w.row(site)).map((r) => [r.billing, r.revision]), [[null, '2']]);
});
(0, node_test_1.default)('an unknown, another company’s or an archived target is one refusal (C1, C2, A5, B4)', async () => {
    const w = await world();
    const site = await w.site(10);
    const second = await w.otherCompany();
    const foreign = await w.account(100, second);
    const archived = await w.account(100);
    await w.archive('custom_account', archived);
    strict_1.default.equal(await w.refuses(w.set(link_set_fixture_js_1.setBilling, site, (0, node_crypto_1.randomUUID)()), 'C1: an unknown target was set'), UNAVAILABLE, 'C1: an unknown target is not the one plain refusal');
    strict_1.default.equal(await w.refuses(w.set(link_set_fixture_js_1.setBilling, site, foreign), 'C2 crossed company: another company account was set'), UNAVAILABLE, 'C1/C2 existence oracle: another company account is told apart from an unknown id');
    strict_1.default.equal(await w.refuses(w.set(link_set_fixture_js_1.setBilling, site, archived), 'A5: an archived target was set'), UNAVAILABLE, 'A5: an archived target is told apart from an unknown id');
    // B4 (i): a link that keeps its reference on archive (create would take an
    // archived target there) still refuses an archived one on set.
    const parent = await w.site(5);
    await w.archive('custom_site', parent);
    strict_1.default.equal(await w.refuses(w.set(link_set_fixture_js_1.setParent, site, parent), 'B4: an archived target was set on a retainReference link'), UNAVAILABLE.replace(link_set_fixture_js_1.billingLink, link_set_fixture_js_1.parentLink));
    strict_1.default.deepEqual((await w.row(site)).map((r) => [r.billing, r.parent, r.revision]), [[null, null, '1']]);
});
(0, node_test_1.default)('a record cannot be linked to itself (C16)', async () => {
    const w = await world();
    const site = await w.site(10);
    const self = await w.refuses(w.set(link_set_fixture_js_1.setParent, site, site), 'C16: a Site was linked to itself');
    strict_1.default.deepEqual(JSON.parse(self).slice(0, 3), ['MODULE_LINK_SET_SELF', link_set_fixture_js_1.parentLink, "A record can't be linked to itself."], self);
});
(0, node_test_1.default)('the validation rule added after the operation checks the new target (C12)', async () => {
    const w = await world();
    const small = await w.account(100);
    const large = await w.account(1000);
    const site = await w.site(500, { billing_account: large });
    const over = await w.refuses(w.set(link_set_fixture_js_1.setBilling, site, small), 'C12: a link to an account under the site amount passed the rule');
    strict_1.default.deepEqual([codeOf(over), JSON.parse(over)[2]], ['MODULE_VALIDATION_REFUSED', link_set_fixture_js_1.ruleMessage], `C12: the rule did not decide on the new target: ${over}`);
    strict_1.default.deepEqual((await w.row(site)).map((r) => [r.billing, r.revision]), [[large, '1']]);
});
(0, node_test_1.default)('an approval rule in force refuses, read from the update operation at run time (C8)', async () => {
    const w = await world();
    const account = await w.account(1000);
    const site = await w.site(10);
    await w.move(site, 'approve');
    const refused = await w.refuses(w.set(link_set_fixture_js_1.setBilling, site, account), 'C8: a link was set on an Approved Site under "edits need approval"');
    strict_1.default.equal(codeOf(refused), 'MODULE_LINK_SET_APPROVAL', `C8: the approval rule did not refuse: ${refused}`);
    strict_1.default.equal((await w.row(site))[0].billing, null);
});
(0, node_test_1.default)('a posted record refuses: the update operation precondition added later applies (C21, B1)', async () => {
    const w = await world();
    const account = await w.account(1000);
    const site = await w.site(10);
    await w.move(site, 'approve');
    await w.move(site, 'post');
    const refused = await w.refuses(w.set(link_set_fixture_js_1.setBilling, site, account), 'B1: a link was set on a Posted Site');
    strict_1.default.equal(refused, JSON.stringify([
        'MODULE_LINK_SET_STATE',
        link_set_fixture_js_1.billingLink,
        "This record can't be changed in its current state.",
        {},
    ]));
    strict_1.default.equal((await w.row(site))[0].billing, null);
});
(0, node_test_1.default)('the same record id in two companies: only the named company row changes (C17)', async () => {
    const w = await world();
    const second = await w.otherCompany();
    const home = await w.account(1000);
    const foreign = await w.account(1000, second);
    const recordId = (0, node_crypto_1.randomUUID)();
    await w.site(10, { billing_account: home }, recordId, agent_world_js_1.COMPANY);
    await w.site(10, { billing_account: foreign }, recordId, second);
    strict_1.default.equal((await w.row(recordId)).length, 2);
    // A clear meets no foreign key, so only the company predicate (and the
    // one-row check behind it) keeps the other company's row out.
    const result = await w.set(link_set_fixture_js_1.setBilling, recordId, null, {
        expectedRevision: 1,
    });
    strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
    const rows = await w.row(recordId);
    const mine = rows.find((r) => r.company === agent_world_js_1.COMPANY);
    const other = rows.find((r) => r.company === second);
    strict_1.default.deepEqual([mine.billing, mine.revision], [null, '2']);
    strict_1.default.deepEqual([other.billing, other.revision], [foreign, '1'], 'C17 crossed company: the other company row with the same id changed');
});
(0, node_test_1.default)('no grant, no set: every channel needs a person’s confirmation (C18, C24)', async () => {
    const w = await world();
    const account = await w.account(1000);
    const site = await w.site(10);
    for (const channel of ['UI', 'AGENT', 'WORKFLOW', 'IMPORT', 'API']) {
        const refused = await w.refuses(w.set(link_set_fixture_js_1.setBilling, site, account, { grant: false, channel }), `C18: a set without a confirmation ran on ${channel}`);
        strict_1.default.equal(codeOf(refused), 'SEMANTIC_OPERATION_CONFIRMATION_REQUIRED', refused);
    }
    strict_1.default.equal(await w.revision(site), 1);
});
(0, node_test_1.default)('a call without a target is refused at the gateway, never read as a clear (B3)', async () => {
    const w = await world();
    const account = await w.account(1000);
    const site = await w.site(10, { billing_account: account });
    const missing = await w.refuses(w.set(link_set_fixture_js_1.setBilling, site, undefined), 'B3: a set without a target was written');
    strict_1.default.deepEqual(JSON.parse(missing).slice(2, 3), ['a link change names its target, or null to clear it'], `B3: a set without a target passed the gateway: ${missing}`);
    strict_1.default.notEqual(codeOf(missing), 'MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', 'B3: the gateway let a set without a target through to the writer');
    strict_1.default.deepEqual((await w.row(site)).map((r) => [r.billing, r.revision]), [[account, '1']]);
});
(0, node_test_1.default)('a person who cannot read Accounts gets the same refusal as for an unknown id (C11, A5)', async () => {
    // Revoking a grant changes the whole world, so this scene takes its own.
    const own = await openWorld('link-set-later-grant');
    try {
        const account = await own.account(1000);
        const site = await own.site(10);
        const [tenantId, environmentId, principalId] = await own.world.runtime.entry.run(MANAGER, async (view) => [
            view.tenantId,
            view.environmentId,
            view.principalId,
        ]);
        const revoked = await own.admin.query(`UPDATE platform.current_policy_permission_grants AS g
          SET revoked_at = transaction_timestamp()
         FROM platform.current_policy_memberships AS m
        WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
          AND m.revoked_at IS NULL
          AND (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
          AND g.resource_id = $4 AND g.revoked_at IS NULL`, [tenantId, environmentId, principalId, link_set_fixture_js_1.accountId]);
        strict_1.default.ok((revoked.rowCount ?? 0) > 0, 'no Account grant was revoked');
        strict_1.default.equal(await own.refuses(own.set(link_set_fixture_js_1.setOwner, site, account), 'C11: a person who cannot read Accounts set one'), UNAVAILABLE.replace(link_set_fixture_js_1.billingLink, link_set_fixture_js_1.ownerLink), 'C11 existence oracle: an unreadable account is told apart from an unknown id');
        strict_1.default.equal(await own.refuses(own.set(link_set_fixture_js_1.setOwner, site, (0, node_crypto_1.randomUUID)()), 'C11: an unknown account was set'), UNAVAILABLE.replace(link_set_fixture_js_1.billingLink, link_set_fixture_js_1.ownerLink));
        strict_1.default.equal(await own.revision(site), 1);
    }
    finally {
        await own.close();
    }
});
(0, node_test_1.default)('a set to the value the link already has writes nothing and keeps the revision (N1)', async () => {
    const w = await world();
    const account = await w.account(1000);
    const site = await w.site(10);
    strict_1.default.equal((await w.set(link_set_fixture_js_1.setBilling, site, account)).outcome, 'succeeded');
    const unchanged = JSON.stringify([
        'MODULE_LINK_SET_UNCHANGED',
        link_set_fixture_js_1.billingLink,
        'This link already points there, so nothing was changed.',
        {},
    ]);
    strict_1.default.equal(await w.refuses(w.set(link_set_fixture_js_1.setBilling, site, account.toUpperCase()), 'N1: a set to the same target was written and bumped the revision'), unchanged);
    strict_1.default.equal(await w.revision(site), 2, 'N1: the revision moved');
    strict_1.default.equal((await w.set(link_set_fixture_js_1.setBilling, site, null)).outcome, 'succeeded');
    strict_1.default.equal(await w.refuses(w.set(link_set_fixture_js_1.setBilling, site, null), 'N1: clearing an empty link was written'), unchanged);
    strict_1.default.deepEqual((await w.row(site)).map((r) => [r.billing, r.revision]), [[null, '3']]);
    strict_1.default.equal((await w.audits(site, link_set_fixture_js_1.setBilling)).length, 2);
});
(0, node_test_1.default)('a set whose entry names no company is refused on a company-owned type (N3, G7)', async () => {
    const w = await world();
    const account = await w.account(1000);
    const site = await w.site(10);
    const refused = await w.refuses(w.set(link_set_fixture_js_1.setBilling, site, account, { company: null }), 'N3: a set addressed its record without the entry naming a company');
    strict_1.default.deepEqual(JSON.parse(refused).slice(0, 2), ['MODULE_LINK_SET_COMPANY_REQUIRED', link_set_fixture_js_1.billingLink], refused);
    strict_1.default.equal(await w.revision(site), 1);
});
(0, node_test_1.default)('an archived record refuses a link change at run time (G5)', async () => {
    const w = await world();
    const account = await w.account(1000);
    const site = await w.site(10);
    await w.archive('custom_site', site);
    const refused = await w.refuses(w.set(link_set_fixture_js_1.setBilling, site, account, {
        expectedRevision: await w.revision(site),
    }), 'G5: a link was set on an archived record');
    strict_1.default.equal(codeOf(refused), 'MODULE_LINK_SET_RECORD_ARCHIVED', `G5: an archived record was not refused by name: ${refused}`);
    strict_1.default.equal((await w.row(site))[0].billing, null);
});
(0, node_test_1.default)('the set disclosure needs the set operation and is empty without a customer link (S2)', async () => {
    const w = await world();
    const site = await w.site(10);
    const documents = w.world.runtime.documents;
    strict_1.default.ok(documents?.linkSetDisclosure, 'the document gateway offers it');
    const target = {
        surfaceId: 'northstar.app:surface.custom_site_detail',
        recordId: site,
        companyId: agent_world_js_1.COMPANY,
    };
    const disclosed = await w.world.runtime.entry.run(MANAGER, (view) => documents.linkSetDisclosure(view, target, link_set_fixture_js_1.setBilling));
    strict_1.default.deepEqual(disclosed, { openCustomerLinks: 0, sentence: null });
    await strict_1.default.rejects(w.world.runtime.entry.run(MANAGER, (view) => documents.linkSetDisclosure(view, target, 'northstar.app:operation.custom_site_update')), { status: 404 });
});
(0, node_test_1.default)('a precondition that cannot run on the record keeps its own name (S2 review G1, N2)', async () => {
    const w = await world();
    const account = await w.account(1000);
    const site = (await (0, agent_world_js_1.worldOver)(w.world.runtime, w.world.databaseName, w.world.databaseUrl, w.world.tenantSlug, agent_world_js_1.COMPANY).create('custom_site', {
        name: 'Site with a due date',
        amount: '10',
        due: '2026-12-01',
    })).recordId;
    const refused = await w.refuses(w.set(link_set_fixture_js_1.setOwnerGuarded, site, account), 'G1: a set ran past a precondition it could not evaluate');
    strict_1.default.equal(codeOf(refused), 'MODULE_OPERATION_PRECONDITION_UNSUPPORTED', `G1 (N2): an unexecutable precondition was reported as the record's state: ${refused}`);
    strict_1.default.equal(await w.revision(site), 1);
});
(0, node_test_1.default)('only the record get of the target decides; a report get under another permission does not (S2 review P1, G2)', async () => {
    // Revoking grants changes the whole world, so this scene takes its own.
    const own = await openWorld('link-set-later-report');
    try {
        const site = await own.site(10);
        const [tenantId, environmentId, principalId] = await own.world.runtime.entry.run(MANAGER, async (view) => [
            view.tenantId,
            view.environmentId,
            view.principalId,
        ]);
        const revoke = (permissionId) => own.admin.query(`UPDATE platform.current_policy_permission_grants AS g
            SET revoked_at = transaction_timestamp()
           FROM platform.current_policy_memberships AS m
          WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
            AND m.revoked_at IS NULL
            AND (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
            AND g.permission_id = $4 AND g.revoked_at IS NULL`, [tenantId, environmentId, principalId, permissionId]);
        // Company has its record get (legal_entity_read) and two report gets
        // (trial balance, GL detail) under bookkeeping_report_read.
        await revoke('northstar.app:permission.bookkeeping_report_read');
        const allowed = await own
            .set(link_set_fixture_js_1.setCompany, site, agent_world_js_1.COMPANY)
            .catch((error) => ({ outcome: error.code }));
        strict_1.default.equal(allowed.outcome, 'succeeded', 'P1: a report get decided whether the Company may be read');
        strict_1.default.equal((await own.set(link_set_fixture_js_1.setCompany, site, null)).outcome, 'succeeded');
        // N4: the record get still decides, and says no without its grant.
        const revoked = await revoke('northstar.app:permission.legal_entity_read');
        strict_1.default.ok((revoked.rowCount ?? 0) > 0, 'the Company read was held');
        strict_1.default.equal(await own.refuses(own.set(link_set_fixture_js_1.setCompany, site, agent_world_js_1.COMPANY), 'N4: a person who cannot read Companies set one'), UNAVAILABLE.replace(link_set_fixture_js_1.billingLink, link_set_fixture_js_1.companyLink));
        strict_1.default.equal(await own.revision(site), 3);
    }
    finally {
        await own.close();
    }
});
