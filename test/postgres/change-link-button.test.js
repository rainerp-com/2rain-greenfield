"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-211 (estimate 60 s)
/**
 * BUTTON-ACTS-2, door 1: a link of a saved record goes to another one behind a
 * company's own button, on record types no line of the program names: the
 * moulds of a pottery and the firings they go into. The company makes a second
 * button of its own, with the link filled in by its name and words of its own.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const declare_link_later_js_1 = require("../../packages/customization/src/change-kinds/declare-link-later.js");
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const postgres_js_1 = require("../helpers/postgres.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const N = 'northstar.app:';
const FIRINGS = 'custom_kiln_firings';
const MOULDS = 'custom_moulds';
const link = (name) => `${N}relation.${MOULDS}_${name}`;
const OWN = `${N}action.custom_`;
const type = (label) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
});
const linkTo = (label, required = false) => ({
    kind: 'addLink',
    entity: `${N}entity.${MOULDS}`,
    label,
    target: `${N}entity.${FIRINGS}`,
    ...(required && { required }),
});
const STEPS = [
    { name: 'firings', draft: () => type('Kiln firings') },
    { name: 'moulds', draft: () => type('Moulds') },
    { name: 'firing', draft: () => linkTo('Firing') },
    { name: 'spare', draft: () => linkTo('Spare firing') },
    {
        name: 'may change',
        draft: (authored) => {
            const offer = (0, declare_link_later_js_1.linkLaterOffers)(authored).find(({ entityId }) => entityId === `${N}entity.${MOULDS}`);
            return {
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'declareLinkLater',
                        entity: offer.entityId,
                        links: [link('firing')],
                        change: 'yes',
                    },
                    {
                        kind: 'declareLinkLater',
                        entity: offer.entityId,
                        links: [link('spare_firing')],
                        change: 'yes',
                    },
                ],
            };
        },
    },
    // The company's own: its words, and the link filled in by what it is called.
    {
        name: 'its own button',
        draft: (authored) => {
            const option = (0, popup_actions_js_1.allPopupOptions)(authored).find(({ engine }) => engine?.kind === 'changeLink');
            return (0, popup_revision_js_1.popupCommand)([option], {
                option: (0, popup_revision_js_1.popupOptionId)(option),
                label: 'Move to a firing',
                yes: 'Yes, move the mould',
                inputs: option.fields.map(({ id }) => id.endsWith(':ask.link')
                    ? { binding: id, source: 'constant', value: 'Firing' }
                    : { binding: id, source: 'entry' }),
            });
        },
    },
    ...[FIRINGS, MOULDS].map((of) => ({
        name: `one of two goes away: ${of}`,
        draft: (authored) => {
            const option = (0, popup_actions_js_1.allPopupOptions)(authored).find(({ engine, surface }) => engine?.kind === 'mergeDuplicate' &&
                surface === `${N}surface.${of}_detail`);
            return (0, popup_revision_js_1.popupCommand)([option], {
                option: (0, popup_revision_js_1.popupOptionId)(option),
                label: 'Noted twice',
                inputs: option.fields.map(({ id }) => ({
                    binding: id,
                    source: 'entry',
                })),
            });
        },
    })),
];
/** A role that may change the firing and not the spare one. */
const ONE_LINK = 'moulds-one-link';
const composed = (0, three_in_one_setup_js_1.composeSteps)(STEPS);
(0, node_test_1.default)('the firing of a mould, behind a button', { timeout: 600_000 }, async (t) => (0, postgres_js_1.withEphemeralPostgres)('change-link-button', async ({ connection: c, pool }) => {
    const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
    const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)({
        compiledApplication: (0, combined_business_js_1.installableRelease)(composed.changes.map(({ patch }) => patch), (authored) => {
            // As “Not for these roles” writes it for a role of the company.
            authored.operationRoleNarrowings = [
                {
                    operationId: `${N}operation.${MOULDS}_set_spare_firing`,
                    roleKey: ONE_LINK,
                },
            ];
        }),
        databaseUrl,
        tenantSlug: 'change-link',
    });
    try {
        const world = (0, agent_world_js_1.worldOver)(runtime, String(c.database), databaseUrl);
        const gateway = (0, engine_press_js_1.engineGateway)(runtime);
        const run = (actor, body) => runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, (view) => body(view));
        const make = async (kind, name, relations = {}) => (await world.create(kind, { name }, relations)).recordId;
        const north = await make(FIRINGS, 'North kiln');
        const south = await make(FIRINGS, 'South kiln');
        const mould = await make(MOULDS, 'Bowl mould', {
            firing: north,
        });
        const press = (actionId, company = agent_world_js_1.COMPANY) => ({
            surfaceId: `${N}surface.${MOULDS}_detail`,
            actionId,
            company,
            recordId: mould,
            rowId: null,
        });
        const offered = (actor) => run(actor, (view) => runtime.stepButtons.offered(view, {
            surfaceId: press('').surfaceId,
            company: agent_world_js_1.COMPANY,
            recordId: mould,
        }));
        const firing = async () => (await run('manager', (view) => runtime.linkChanges.offered(view, {
            entityId: `${N}entity.${MOULDS}`,
            recordId: mould,
            company: agent_world_js_1.COMPANY,
        })))?.find(({ relationId }) => relationId === link('firing'))?.now ??
            null;
        const own = (await offered('manager')).find(({ label }) => label === 'Move to a firing');
        await t.test('both buttons stand on the page', () => {
            strict_1.default.ok(own.actionId.startsWith(OWN));
            strict_1.default.equal(own.yes, 'Yes, move the mould');
        });
        await t.test('the link the company filled in is not asked, and the firings are offered by name', async () => {
            const seen = await run('manager', (view) => gateway.read(view, press(own.actionId), null));
            strict_1.default.ok(seen?.kind === 'ask', JSON.stringify(seen));
            strict_1.default.deepEqual(seen.asks.map(({ id }) => id), ['to', 'empty', 'others']);
            const [to] = seen.asks;
            strict_1.default.ok(to?.type === 'record');
            // The one it names now is not offered.
            strict_1.default.deepEqual(to.choices?.map(({ label }) => label), ['South kiln']);
        });
        await t.test('read, one yes, and a second one says it was done', async () => {
            const answers = { to: south };
            const seen = await run('manager', (view) => gateway.read(view, press(own.actionId), answers));
            strict_1.default.ok(seen?.kind === 'review', JSON.stringify(seen));
            strict_1.default.match(JSON.stringify(seen.parts), /North kiln.*South kiln/u);
            strict_1.default.equal(await firing(), north, 'reading it wrote it');
            const key = (0, node_crypto_1.randomUUID)();
            const yes = () => run('manager', (view) => gateway.agree(view, press(own.actionId), answers, seen, key));
            const done = await yes();
            strict_1.default.ok(done?.kind === 'done', JSON.stringify(done));
            strict_1.default.match(done.says[0], /Firing of Bowl mould is South kiln now/u);
            strict_1.default.equal(await firing(), south);
            const again = await yes();
            strict_1.default.ok(again?.kind === 'done', JSON.stringify(again));
            strict_1.default.match(again.says[0], /done already by this very form/u);
        });
        await t.test('what changed since it was read is read again', async () => {
            const answers = { to: north };
            const seen = await run('manager', (view) => gateway.read(view, press(own.actionId), answers));
            strict_1.default.ok(seen?.kind === 'review');
            const now = await world.read(MOULDS, mould);
            const edited = await world.invoke(`${MOULDS}_update`, {
                recordId: mould,
                expectedRevision: now.revision,
                patch: { [`${N}field.${MOULDS}_name`]: 'Plate mould' },
            });
            strict_1.default.equal(edited.outcome, 'succeeded');
            const late = await run('manager', (view) => gateway.agree(view, press(own.actionId), answers, seen));
            strict_1.default.ok(late?.kind === 'refused', JSON.stringify(late));
            strict_1.default.equal(late.reason, 'changed');
            strict_1.default.equal(await firing(), south);
        });
        await t.test('left empty, and never both', async () => {
            const read = (answers) => run('manager', (view) => gateway.read(view, press(own.actionId), answers));
            const both = await read({ to: north, empty: 'yes' });
            strict_1.default.ok(both?.kind === 'ask' && both.problem?.includes('not both'));
            const none = await read({});
            strict_1.default.ok(none?.kind === 'ask' && none.problem?.includes('left empty'));
            const seen = await read({ empty: 'yes' });
            strict_1.default.ok(seen?.kind === 'review', JSON.stringify(seen));
            const done = await run('manager', (view) => gateway.agree(view, press(own.actionId), { empty: 'yes' }, seen));
            strict_1.default.equal(done?.kind, 'done', JSON.stringify(done));
            strict_1.default.equal(await firing(), null);
        });
        await t.test('a record answer that could not have been offered is refused', async () => {
            const at = await run('buyer', (view) => Promise.resolve(view));
            const give = await (0, item_cost_people_js_1.rolesOf)(pool, { tenantId: at.tenantId, environmentId: at.environmentId }, at.principalId);
            const move = press(own.actionId);
            const twice = {
                ...press(''),
                surfaceId: `${N}surface.${FIRINGS}_detail`,
                recordId: north,
            };
            twice.actionId = (await run('manager', (view) => runtime.stepButtons.offered(view, {
                surfaceId: twice.surfaceId,
                company: agent_world_js_1.COMPANY,
                recordId: north,
            }))).find(({ label }) => label === 'Noted twice').actionId;
            const gone = await make(FIRINGS, 'Cold kiln');
            const { revision } = await world.read(FIRINGS, gone);
            const archived = await world.invoke(`${FIRINGS}_archive`, {
                recordId: gone,
                expectedRevision: revision,
            });
            strict_1.default.equal(archived.outcome, 'succeeded');
            for (const [where, answers] of [
                [move, (to) => ({ to })],
                [twice, (other) => ({ other, stays: 'other' })],
            ]) {
                const forged = async (actor, id) => {
                    // The review of somebody who may, taken by who may not.
                    const seen = await run('manager', (view) => gateway.read(view, where, answers(south)));
                    strict_1.default.ok(seen?.kind === 'review', JSON.stringify(seen));
                    for (const answer of [
                        await run(actor, (view) => gateway.read(view, where, answers(id))),
                        await run(actor, (view) => gateway.agree(view, where, answers(id), seen)),
                    ]) {
                        strict_1.default.equal(answer?.kind, 'refused', `an ID that was never offered went through: ${JSON.stringify(answer)}`);
                        strict_1.default.doesNotMatch(JSON.stringify(answer), /South kiln|Cold kiln/u);
                    }
                };
                // One that is not there, one of another type, an archived one.
                await forged('manager', (0, node_crypto_1.randomUUID)());
                await forged('manager', mould);
                await forged('manager', gone);
                // One that is there, for who may not read it.
                await give({ company: null, without: [`${FIRINGS}_read`] });
                await forged('buyer', south);
                await give({ company: null });
            }
            strict_1.default.equal(await firing(), null);
        });
        await t.test('two records side by side: a link by the name of what it leads to, or not shown', async () => {
            const [kept, other] = [
                await make(MOULDS, 'Plate mold', { firing: south }),
                await make(MOULDS, 'Bowl mold', { firing: north }),
            ];
            const surfaceId = `${N}surface.${MOULDS}_detail`;
            const at = { surfaceId, company: agent_world_js_1.COMPANY, recordId: other };
            const { actionId } = (await run('manager', (view) => runtime.stepButtons.offered(view, at))).find(({ label }) => label === 'Noted twice');
            const firingOf = async (actor) => {
                const seen = await run(actor, (view) => gateway.read(view, { ...at, actionId, rowId: null }, { other: kept, stays: 'other' }));
                strict_1.default.ok(seen?.kind === 'review', JSON.stringify(seen));
                const row = (0, engine_press_js_1.partOf)(seen, 'sides').fields.find(({ what }) => what.kind === 'value' && what.fieldId === link('firing'));
                strict_1.default.ok(row?.what.kind === 'value', JSON.stringify(seen));
                return {
                    told: [row.what.from, row.what.to],
                    all: JSON.stringify(seen.parts),
                };
            };
            strict_1.default.deepEqual((await firingOf('manager')).told, [
                { text: 'North kiln' },
                { text: 'South kiln' },
            ]);
            const who = await run('buyer', (view) => Promise.resolve(view));
            const give = await (0, item_cost_people_js_1.rolesOf)(pool, { tenantId: who.tenantId, environmentId: who.environmentId }, who.principalId);
            await give({ company: null, without: [`${FIRINGS}_read`] });
            const told = await firingOf('buyer');
            strict_1.default.deepEqual(told.told, [
                { text: 'not shown to you' },
                { text: 'not shown to you' },
            ]);
            strict_1.default.doesNotMatch(told.all, /kiln/u);
            await give({ company: null });
        });
        await t.test('a button gives nobody a right', async () => {
            const at = await run('buyer', (view) => Promise.resolve(view));
            const give = await (0, item_cost_people_js_1.rolesOf)(pool, { tenantId: at.tenantId, environmentId: at.environmentId }, at.principalId);
            const seen = await run('buyer', (view) => gateway.read(view, press(own.actionId), { to: south }));
            strict_1.default.ok(seen?.kind === 'review', JSON.stringify(seen));
            // Who may change one link reaches no other by a forged answer: not at
            // the review, and not at the yes.
            await give({ company: null });
            await pool.query(`UPDATE platform.current_policy_roles SET role_key=$1
            WHERE role_id IN (SELECT role_id FROM platform.current_policy_memberships
              WHERE principal_id=$2 AND revoked_at IS NULL)`, [ONE_LINK, at.principalId]);
            const brought = press((0, engine_press_js_1.placedButton)('changeLink', MOULDS, 'detail'));
            const asked = await run('buyer', (view) => gateway.read(view, brought, null));
            strict_1.default.ok(asked?.kind === 'ask', JSON.stringify(asked));
            const [which] = asked.asks;
            strict_1.default.deepEqual(which?.type === 'choice' &&
                which.choices?.map(({ label }) => label), ['Firing']);
            const forged = { link: link('spare_firing'), to: south };
            const allowed = await run('manager', (view) => gateway.read(view, brought, forged));
            strict_1.default.ok(allowed?.kind === 'review', JSON.stringify(allowed));
            for (const answer of [
                await run('buyer', (view) => gateway.read(view, brought, forged)),
                await run('buyer', (view) => gateway.agree(view, brought, forged, allowed)),
            ])
                strict_1.default.ok(answer?.kind === 'refused' && answer.reason === 'notAllowed', JSON.stringify(answer));
            // Who may not read firings is offered none by name.
            await give({ company: null, without: [`${FIRINGS}_read`] });
            const unnamed = await run('buyer', (view) => gateway.read(view, press(own.actionId), null));
            strict_1.default.doesNotMatch(JSON.stringify(unnamed), /(?:North|South) kiln/u);
            await give({ company: null, without: [`${MOULDS}_update`] });
            strict_1.default.deepEqual(await offered('buyer'), []);
            for (const answer of [
                await run('buyer', (view) => gateway.read(view, press(own.actionId), { to: south })),
                await run('buyer', (view) => gateway.agree(view, press(own.actionId), { to: south }, seen)),
                // The engine asks by itself, whatever the button rests on.
                await run('buyer', (view) => runtime.linkChanges.preview(view, {
                    entityId: `${N}entity.${MOULDS}`,
                    recordId: mould,
                    relationId: link('firing'),
                    company: agent_world_js_1.COMPANY,
                    to: south,
                })),
            ])
                strict_1.default.ok(answer?.kind === 'refused' && answer.reason === 'notAllowed', JSON.stringify(answer));
            strict_1.default.equal(await firing(), null);
        });
        await t.test('from another company there is nothing to change', async () => {
            const elsewhere = await run('manager', (view) => gateway.read(view, press(own.actionId, (0, node_crypto_1.randomUUID)()), {
                to: south,
            }));
            strict_1.default.ok(elsewhere?.kind === 'refused', JSON.stringify(elsewhere));
        });
    }
    finally {
        await runtime.close();
    }
}));
