"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-774 (estimate 200 s)
/**
 * BATCH-279: FACTS-OF-DATES-1 with LINK-SET-LATER-S3. A link that is changed on
 * a saved record is held to "When ..., then ..." as a save is: a quote for
 * ourselves gets no customer later, one for a customer never loses its own, and
 * a repair goes to no job in the wrong stage. Test cases only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const link_later_change_js_1 = require("../helpers/link-later-change.js");
const link_later_world_js_1 = require("../helpers/link-later-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const when_then_steps_js_1 = require("../helpers/when-then-steps.js");
const NEEDS = 'When “For” is “Customer”, “Customer” must be filled in.';
const NONE = 'When “For” is “Ourselves”, “Customer” must be empty.';
const STAGE = 'When “Kind” is “Repair” or “Test”, the record behind “Work” must be in “Open”.';
const STEPS = [
    ...when_then_steps_js_1.WHEN_THEN_STEPS,
    ...[
        [when_then_steps_js_1.QUOTE, 'customer'],
        [when_then_steps_js_1.VISIT, 'work'],
    ].map(([type, link]) => ({
        name: `The ${link} of ${type} may be changed later`,
        draft: () => (0, link_later_change_js_1.mayChange)(type, [link]),
    })),
];
(0, node_test_1.default)('BATCH-279: a link changed later answers to when …, then …', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('batch-279-when-later', async ({ connection: c }) => {
        const made = (0, three_in_one_setup_js_1.composeSteps)(STEPS);
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            tenantSlug: 'batch-279-when-later',
            compiledApplication: (0, three_in_one_setup_js_1.initialOf)(made).compiled,
            port: 0,
        });
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
        const option = (type, choice, label) => {
            const found = made.authored.fields
                .find(({ fieldId }) => fieldId === (0, proof_names_js_1.field)(`${type}_${choice}`))
                .fieldType.options.find((one) => one.label === label);
            return found.optionId;
        };
        /** One save of a new record: its ID, or the sentence it is refused with. */
        const save = async (type, values, links = {}) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const said = await (0, billing_drafts_world_js_1.outcome)(world.invoke(`${type}_create`, {
                recordId,
                ...(type !== 'party' && { legalEntityId: agent_world_js_1.COMPANY }),
                values: Object.fromEntries(Object.entries(values).map(([k, v]) => [
                    (0, proof_names_js_1.field)(`${type}_${k}`),
                    v,
                ])),
                relations: Object.fromEntries(Object.entries(links).map(([k, v]) => [
                    (0, proof_names_js_1.relation)(`${type}_${k}`),
                    v,
                ])),
            }));
            return said === 'succeeded' ? { recordId } : said;
        };
        const saved = async (...args) => {
            const done = await save(...args);
            strict_1.default.ok(typeof done === 'object', String(done));
            return done.recordId;
        };
        const refused = async (sentence, promise) => {
            const said = await promise;
            strict_1.default.ok(typeof said === 'string' && said.includes(sentence), `${JSON.stringify(said)}\nnot: ${sentence}`);
        };
        const on = async (type, id, more) => ({
            recordId: id,
            expectedRevision: (await world.read(type, id)).revision,
            ...more,
        });
        const edit = async (type, id, patch) => (0, billing_drafts_world_js_1.outcome)(world.invoke(`${type}_update`, await on(type, id, { patch })));
        const pages = (0, link_later_world_js_1.linkLaterPages)({
            run: (actor, body) => app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, body),
            gateway: app.runtime.linkChanges,
        });
        /** “Change ...” on the page: read, then yes; else what it says. */
        const set = async (type, id, link, target) => {
            const answer = await pages.change(pages.ask(type, link, id, target));
            return answer.kind === 'changed'
                ? 'succeeded'
                : JSON.stringify(answer).replaceAll('\\"', '"');
        };
        const move = async (type, id, action) => (0, billing_drafts_world_js_1.outcome)(world.invoke(`${type}_action_${action}`, await on(type, id, {})));
        /** What it names now, as the page of the change says it. */
        const linked = async (type, id, link) => JSON.stringify(await pages.look(pages.ask(type, link, id, undefined)));
        try {
            const alder = await saved('party', { number: 'C-1', name: 'Alder' });
            const birk = await saved('party', { number: 'C-2', name: 'Birk' });
            await t.test('for ourselves: no customer later; for a customer: another one, never none', async () => {
                const ours = await saved(when_then_steps_js_1.QUOTE, {
                    name: 'Ours',
                    for: option(when_then_steps_js_1.QUOTE, 'for', 'Ourselves'),
                    reason: 'Stock',
                });
                await refused(NONE, set(when_then_steps_js_1.QUOTE, ours, 'customer', alder));
                strict_1.default.doesNotMatch(await linked(when_then_steps_js_1.QUOTE, ours, 'customer'), /Alder/u);
                const theirs = await saved(when_then_steps_js_1.QUOTE, { name: 'Theirs', for: option(when_then_steps_js_1.QUOTE, 'for', 'Customer') }, { customer: alder });
                await refused(NEEDS, set(when_then_steps_js_1.QUOTE, theirs, 'customer', null));
                strict_1.default.match(await linked(when_then_steps_js_1.QUOTE, theirs, 'customer'), /Alder/u);
                strict_1.default.equal(await set(when_then_steps_js_1.QUOTE, theirs, 'customer', birk), 'succeeded');
                strict_1.default.match(await linked(when_then_steps_js_1.QUOTE, theirs, 'customer'), /Birk/u);
                // Nothing chosen yet: its customer may come first, the choice after.
                const open = await saved(when_then_steps_js_1.QUOTE, { name: 'Open' });
                strict_1.default.equal(await set(when_then_steps_js_1.QUOTE, open, 'customer', alder), 'succeeded');
                strict_1.default.equal(await edit(when_then_steps_js_1.QUOTE, open, {
                    [(0, proof_names_js_1.field)(`${when_then_steps_js_1.QUOTE}_for`)]: option(when_then_steps_js_1.QUOTE, 'for', 'Customer'),
                }), 'succeeded');
            });
            await t.test('a repair goes to a job in the right stage only', async () => {
                const [open, draft] = [
                    await saved(when_then_steps_js_1.JOB, { name: 'Pump house' }),
                    await saved(when_then_steps_js_1.JOB, { name: 'Not agreed' }),
                ];
                strict_1.default.equal(await move(when_then_steps_js_1.JOB, open, 'agree'), 'succeeded');
                const visit = await saved(when_then_steps_js_1.VISIT, { name: 'V1', kind: option(when_then_steps_js_1.VISIT, 'kind', 'Repair') }, { work: open });
                await refused(STAGE, set(when_then_steps_js_1.VISIT, visit, 'work', draft));
                await refused(STAGE, set(when_then_steps_js_1.VISIT, visit, 'work', null));
                const advice = await saved(when_then_steps_js_1.VISIT, {
                    name: 'V2',
                    kind: option(when_then_steps_js_1.VISIT, 'kind', 'Advice'),
                });
                strict_1.default.equal(await set(when_then_steps_js_1.VISIT, advice, 'work', draft), 'succeeded');
            });
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
