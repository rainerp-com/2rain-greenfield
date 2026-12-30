"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-commercial
/**
 * OPEN-ITEM-1 slice 3, fix round F1 on PostgreSQL: a declared open-item role
 * is one-way. A receipt type built by one change and declared an open item
 * by the next is live; the one-click rollback of the declaring change is
 * refused, typed, and the live release stays the declaring one (its issued
 * numbers count per company and series in a table no release owns, so a
 * dropped role would leave issued documents editable and the series behind).
 * test/evidence/OPEN-ITEM-1-s3.expected-red.json names the control.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
/** The account and the receipt type, its lifecycle and its account link. */
const receiptType = open_item_fixture_js_1.patches.filter((patch) => (patch.kind === 'addRecordType' &&
    (patch.label === 'Account' || patch.label === 'Receipt')) ||
    ((patch.kind === 'declareLifecycle' || patch.kind === 'addLink') &&
        patch.entity === open_item_fixture_js_1.RECEIPT));
(0, node_test_1.default)('OPEN-ITEM-1-s3 F1: the rollback of the change that declared an open item is refused', { timeout: 1_200_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('open-item-role-kept', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'open-item-role-kept',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const { service } = opened;
            const live = async (change) => {
                const draft = await service.draft(change, 'visualBuilder');
                strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
                await service.approve(draft.patchId);
                await service.activate(draft.patchId);
                strict_1.default.equal((await service.status()).activeReleaseRoot, draft.releaseRoot);
                return draft.releaseRoot;
            };
            strict_1.default.equal(receiptType.length, 4);
            await live({ kind: 'changeSet', patches: receiptType });
            const declared = await live((0, open_item_fixture_js_1.declareItem)('receipt', 'credit', {
                amountField: (0, open_item_fixture_js_1.receipt)('amount'),
            }));
            await strict_1.default.rejects(() => service.rollback(), (error) => {
                strict_1.default.equal(error.code, 'CUSTOMIZE_OPEN_ITEM_ROLE_KEPT', `a rollback that drops a declared open-item role was not refused: ${String(error.message)}`);
                strict_1.default.match(error.message ?? '', /remove an open-item role from a record type/u, 'a rollback that drops a declared open-item role was accepted');
                return true;
            }, 'a rollback that drops a declared open-item role was accepted');
            strict_1.default.equal((await service.status()).activeReleaseRoot, declared, 'the refused rollback moved the live release');
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
