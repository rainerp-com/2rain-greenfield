"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-836 (estimate 433 s)
/**
 * GREEN-TAG-1 (review round 3, the GENERAL RULE): a company that recorded its
 * approvals and its locked stage with batch 259 goes on changing its
 * application through the Customize service, and is upgraded. What this packet
 * refuses is asked only of the change that opens a stage for editing, in
 * words that name what stands against it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const customization_upgrade_suite_js_1 = require("../helpers/customization-upgrade-suite.js");
const older_designs_js_1 = require("../helpers/older-designs.js");
const older_settled_js_1 = require("../helpers/older-settled.js");
const postgres_js_1 = require("../helpers/postgres.js");
const field = (label) => ({
    kind: 'addField',
    entity: older_settled_js_1.CONTRACTS,
    field: { label, type: 'text' },
});
const open = (stage) => ({
    kind: 'extendLifecycle',
    entity: older_settled_js_1.CONTRACTS,
    states: [],
    transitions: [],
    editableIn: [stage],
});
async function live(service, change) {
    const drafted = await service.draft(change, 'visualBuilder');
    strict_1.default.ok(drafted.status === 'drafted', `the company is locked out of Customize: ${JSON.stringify(drafted)}`);
    await service.reviewChange(drafted.patchId);
    await service.approve(drafted.patchId);
    strict_1.default.equal((await service.activate(drafted.patchId)).status, 'activated');
    return drafted.releaseRoot;
}
/** A change that opens a stage is refused, by hand and by the assistant. */
async function refused(service, stage, said) {
    for (const channel of ['visualBuilder', 'conversationalAi']) {
        const outcome = await service.draft(open(stage), channel);
        strict_1.default.notEqual(outcome.status, 'drafted', `${stage} was opened`);
        strict_1.default.ok(JSON.stringify(outcome).includes(said), `${stage}: ${JSON.stringify(outcome)}`);
    }
}
(0, node_test_1.default)('a company with older approvals and a locked stage goes on changing its application; only opening a stage is refused', { timeout: 900_000 }, async (t) => {
    const recorded = (0, older_settled_js_1.olderSettled)();
    await (0, postgres_js_1.withEphemeralPostgres)('returned-unit-recorded', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'returned-unit-recorded',
        };
        const old = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
        const first = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            for (const [index, { change, releaseRoot },] of recorded.changes.entries()) {
                const root = await live(first.service, change);
                if (recorded.shipped === (0, older_designs_js_1.shippedNow)())
                    strict_1.default.equal(root, releaseRoot, `change ${String(index)}`);
                else
                    t.diagnostic('the shipped application changed: no roots');
            }
            await live(first.service, field('Remark'));
            await refused(first.service, 'Agreed', 'Contracts is set to be never edited while it is “Agreed”, so it cannot also be opened for editing there: take one of the two away.');
            await refused(first.service, 'Offered', 'Contracts cannot have both editing while it is “Offered” and the approval of “Agree”: take one of the two away.');
        }
        finally {
            await first.close();
            await old.close();
        }
        const next = {
            ...options,
            compiledApplication: (0, customization_upgrade_suite_js_1.platformLabelVariant)('New catalog code').envelope,
        };
        const boot = await (0, composition_root_js_1.openComposedApplicationRuntime)(next);
        const second = await (0, composition_root_js_1.openCustomizeService)(next);
        try {
            const upgrade = boot.customizationUpgrade;
            strict_1.default.ok(upgrade?.status === 'drafted', `the platform upgrade is refused: ${JSON.stringify(upgrade)}`);
            await second.service.approve(upgrade.upgradeId);
            strict_1.default.equal((await second.service.activate(upgrade.upgradeId)).status, 'activated');
            const saved = await second.service.draft(field('Colour'), 'visualBuilder');
            strict_1.default.equal(saved.status, 'drafted', JSON.stringify(saved));
        }
        finally {
            await second.close();
            await boot.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
