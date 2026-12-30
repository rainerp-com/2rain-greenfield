"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-777 (estimate 180 s)
/**
 * ROLE-PDF-1: papers that were made before the design changed. A price that is
 * hidden from a role today closes the older papers that print it, to that role
 * alone; the paper as it is designed now is made and opened.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const catalog_definition_js_1 = require("../../packages/customization/src/catalog-definition.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const targets_js_1 = require("../../packages/customization/src/targets.js");
const document_attachments_js_1 = require("../../packages/postgres-provider/src/document-attachments.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const postgres_js_1 = require("../helpers/postgres.js");
const role_papers_js_1 = require("../helpers/role-papers.js");
const parsed = (patch) => {
    const result = (0, index_js_1.parseCustomizationPatch)(patch);
    strict_1.default.equal(result.status, 'parsed', JSON.stringify(result));
    return result.patch;
};
const TYPES = parsed({ kind: 'changeSet', patches: role_papers_js_1.PAPER_TYPES });
const offers = (authored) => (0, targets_js_1.documentOffers)((0, catalog_definition_js_1.catalogDefinition)(authored))
    .documentTemplateTargets ?? [];
const typed = (0, index_js_1.applyCustomizationPatches)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), [TYPES], undefined, true);
strict_1.default.ok(typed.status === 'applied', JSON.stringify(typed));
const quote = (0, role_papers_js_1.paperOf)(offers(typed.authored), 'hire', role_papers_js_1.QUOTE);
// It reads nothing through a link, so no older check asks about it.
const plain = (0, role_papers_js_1.paperOf)(offers(typed.authored), 'hire', {
    label: 'Price sheet',
    documentKind: 'quote',
    identityField: (0, role_papers_js_1.field)('hire_name'),
    fields: [(0, role_papers_js_1.field)('hire_name'), (0, role_papers_js_1.field)('hire_price')],
    format: { currency: 'CAD' },
});
const role = (roleKey, label) => ({
    kind: 'saveStaffRole',
    role: {
        roleKey,
        label,
        applicationPermissions: role_papers_js_1.HIRE.map((one) => `${role_papers_js_1.NS}permission.${one}_read`),
        choices: ['makePapers'],
    },
});
const papered = (0, index_js_1.applyCustomizationPatches)(typed.authored, [parsed(quote)], undefined, true);
strict_1.default.ok(papered.status === 'applied', JSON.stringify(papered));
const withoutPrice = (0, role_papers_js_1.paperOf)(offers(papered.authored), 'hire', {
    ...role_papers_js_1.QUOTE,
    fields: role_papers_js_1.QUOTE.fields.filter((id) => id !== (0, role_papers_js_1.field)('hire_price')),
}, quote.templateId);
(0, node_test_1.default)('a price hidden from the role closes the papers that were made before', { timeout: 900_000 }, async () => (0, postgres_js_1.withEphemeralPostgres)('role-papers-later', async ({ connection: c, pool }) => {
    await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
    const options = {
        compiledApplication: (0, combined_business_js_1.installableRelease)([
            TYPES,
            ...[quote, plain, role('clerk', 'Clerk')].map(parsed),
        ]),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'role-papers-later',
        documentDemoScanner: true,
    };
    const app = await (0, composition_root_js_1.startComposedApplication)(options);
    const customize = await (0, composition_root_js_1.openCustomizeService)(options);
    try {
        const live = async (change) => {
            const draft = await customize.service.draft(change, 'visualBuilder');
            strict_1.default.equal(draft.status, 'drafted', JSON.stringify(draft));
            await customize.service.approve(draft.patchId);
            await customize.service.activate(draft.patchId);
        };
        // Only the owner, or who holds what a tick brings, may write one.
        strict_1.default.match(JSON.stringify(await customize.service.draft(role('desk', 'Desk'), 'visualBuilder')), /CUSTOMIZE_ROLE_NOT_DELEGABLE/u);
        const shop = await (0, role_papers_js_1.rolePapers)({
            pool,
            runtime: app.runtime,
            world: (0, agent_world_js_1.worldOver)(app.runtime, String(c.database)),
        });
        const { files, hold, inOrder, make, open, refused, whole } = shop;
        const target = await shop.farm();
        await hold(role_papers_js_1.HIRE, ['makePapers']);
        const clerks = await make(target, quote);
        const managers = await make(target, quote, 'manager');
        const priced = await make(target, plain, 'manager');
        whole(await open(target, managers));
        // Hidden while the design still prints it: the paper is refused, not cut.
        await live({
            kind: 'declareRoleReads',
            roleKey: 'clerk',
            entity: (0, role_papers_js_1.entity)('hire'),
            hiddenFields: [(0, role_papers_js_1.field)('hire_price')],
        });
        await shop.design();
        await hold(role_papers_js_1.HIRE, ['makePapers']);
        const before = await shop.papers();
        await refused(make(target, quote), 403, document_attachments_js_1.PAPER_NOT_WHOLE);
        strict_1.default.equal(await shop.papers(), before);
        strict_1.default.deepEqual(await files(target), []);
        await refused(open(target, managers), 404, role_papers_js_1.NOT_SEEN);
        // The same role in every company, with files and the companies' own read:
        // it opens papers without the tick, and this one no more than with it.
        await hold([...role_papers_js_1.HIRE, 'legal_entity'], ['openFiles'], { at: null });
        await refused(open(target, managers), 404, role_papers_js_1.NOT_SEEN);
        await refused(open(target, priced), 404, role_papers_js_1.NOT_SEEN);
        await hold([...role_papers_js_1.HIRE, 'legal_entity'], ['openFiles'], {
            at: null,
            key: 'desk',
        });
        whole(await open(target, managers));
        strict_1.default.match(await open(target, priced), /451\.25/u);
        await live(withoutPrice);
        await shop.design();
        await hold(role_papers_js_1.HIRE, ['makePapers']);
        await refused(open(target, managers), 404, role_papers_js_1.NOT_SEEN);
        await refused(open(target, clerks), 404, role_papers_js_1.NOT_SEEN);
        strict_1.default.deepEqual(await files(target), []);
        const made = await make(target, quote);
        const now = await open(target, made);
        inOrder(now, ['Hire 7', 'Maple Farm', 'Digger']);
        strict_1.default.ok(!now.includes('451.25'));
        strict_1.default.deepEqual(await files(target), [made.versionId]);
        // A role that sees the price still opens the old one.
        await hold(role_papers_js_1.HIRE, ['makePapers'], { key: 'desk' });
        whole(await open(target, managers));
        whole(await open(target, clerks, 'manager'));
    }
    finally {
        await customize.close();
        await app.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
