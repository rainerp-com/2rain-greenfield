"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-425 (estimate 180 s)
/**
 * OO-2a fix round 2 on PostgreSQL: a shop's Customize change declaring
 * "Carry in" on an invoice type with a posting rule is drafted, approved and
 * activated through the Customize service (the activation parity check
 * honours the release's declared withholding marker), while the assistant
 * still cannot see or plan the carry-in. Control oo-2a-withheld-marker (unit)
 * names the marker; open-item-carry-in.test.ts is the composed-runtime path.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const open_item_carry_in_live_js_1 = require("../helpers/open-item-carry-in-live.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('OO-2a: a Customize change declaring "Carry in" is approved and activated; the assistant is not offered it', { timeout: 1_200_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('open-item-carry-in-customize', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'open-item-carry-in-customize',
        };
        // The shop's invoice types, their open-item roles and the fee
        // note's posting rule are live (installed at boot); the change under
        // test is the Customize change that adds "Carry in".
        const installed = {
            ...options,
            compiledApplication: (0, open_item_fixture_js_1.openItemApplication)({ posting: true }),
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...installed, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(installed);
        try {
            const { service } = opened;
            const live = async (change) => {
                const draft = await service.draft(change, 'visualBuilder');
                strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
                await service.approve(draft.patchId);
                await service.activate(draft.patchId);
                strict_1.default.equal((await service.status()).activeReleaseRoot, draft.releaseRoot, 'activation refused the change');
            };
            // The change under test: the original gross and "Carry in" on the
            // fee note.
            await live({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addField',
                        entity: open_item_fixture_js_1.NOTE,
                        field: {
                            label: 'Original gross',
                            type: 'money',
                            currency: { kind: 'stored', fieldLabel: 'Currency' },
                        },
                    },
                    {
                        kind: 'declareOpenItemCarryIn',
                        entity: open_item_fixture_js_1.NOTE,
                        legacyGrossField: open_item_fixture_js_1.NOTE_ORIGINAL_GROSS,
                    },
                ],
            });
            await (0, open_item_carry_in_live_js_1.assertWithheldFromAssistant)(pool, options.tenantSlug);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
