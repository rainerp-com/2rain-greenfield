"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-672 (estimate 180 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const posted_form_js_1 = require("../helpers/posted-form.js");
const postgres_js_1 = require("../helpers/postgres.js");
// SCREENS-JOIN-1: an edit that is refused comes back as the edit of the same
// record, on a record type the code never names, through the form's own address
// as a browser sends it. Counted afterwards: no second record was made.
const ns = 'northstar.app';
const TYPE = 'custom_kiln_load';
const field = (local) => `${ns}:field.${TYPE}_${local}`;
const surface = (role) => `${ns}:surface.${TYPE}_${role}`;
const V = 'v6';
const STEPS = [
    {
        kind: 'addRecordType',
        label: 'Kiln load',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Pieces', type: 'number', required: true },
            { label: 'Fired on', type: 'date', required: true },
            { label: 'Note', type: 'text' },
        ],
    },
    {
        kind: 'addAddressField',
        schemaVersion: V,
        entity: `${ns}:entity.${TYPE}`,
        fieldId: field('stands_at'),
        label: 'Stands at',
        required: false,
    },
    {
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: { kind: 'tenantRecordType', recordTypeId: `${ns}:entity.${TYPE}` },
        fieldId: field('opened'),
        label: 'Opened',
        required: false,
        zoneSource: { kind: 'perRecordIana', version: 'v1' },
    },
    {
        kind: 'addValidation',
        rule: {
            kind: 'validationRule',
            schemaVersion: V,
            ruleId: `${ns}:rule.${TYPE}_pieces`,
            targetId: `${ns}:entity.${TYPE}`,
            boundOperationIds: ['create', 'update'].map((one) => `${ns}:operation.${TYPE}_${one}`),
            trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: V },
            absence: { kind: 'validationThreeValued', schemaVersion: V },
            effect: 'refuse',
            existingRecords: 'grandfather',
            message: 'A load has at least one piece.',
            fieldAnchors: [field('pieces')],
            predicate: {
                kind: 'comparison',
                schemaVersion: V,
                operator: 'greaterThan',
                left: {
                    schemaVersion: V,
                    kind: 'field',
                    fieldId: field('pieces'),
                    select: 'value',
                },
                right: {
                    schemaVersion: V,
                    kind: 'literal',
                    scalar: { kind: 'integer', value: '0' },
                },
            },
        },
    },
];
(0, node_test_1.default)('a refused edit is still the edit of that record, from its form and from a typed row, and never overwrites a change made meanwhile', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('refused-edit-keeps-record', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'refused-edit',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            for (const step of STEPS) {
                const drafted = await opened.service.draft(step, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await opened.service.approve(drafted.patchId);
                await opened.service.activate(drafted.patchId);
            }
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const make = async (name) => {
                const made = await world.invoke(`${TYPE}_create`, {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [field('name')]: name,
                        [field('pieces')]: '12',
                        [field('fired_on')]: '2031-03-04',
                        [field('stands_at')]: {
                            schemaVersion: 'northstar.address-value/v1',
                            text: '7 Clay Lane, Potterton',
                            lines: ['7 Clay Lane'],
                            city: 'Potterton',
                        },
                    },
                });
                strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
                return made.readBack.recordId;
            };
            const stored = () => world.list(`${ns}:query.${TYPE}_list`);
            const one = async (recordId) => (await stored()).find((record) => record.recordId === recordId);
            const { open, send } = (0, posted_form_js_1.sender)(app.baseUrl);
            const scope = (query) => `${encodeURIComponent(`${ns}:parameter.${TYPE}_${query}_legal_entity_scope`)}=${agent_world_js_1.COMPANY}`;
            const edit = async (recordId) => (0, posted_form_js_1.formOf)(await open(`/?surface=${surface('form')}&record=${recordId}&${scope('get')}`), 'surface-record-form');
            const row = async (recordId) => (0, posted_form_js_1.formOf)(await open(`/?surface=${surface('list')}&typing=${recordId}&${scope('list')}`), `type-${recordId}`);
            const value = (local) => `value:${field(local)}`;
            const [first, second, third] = [
                await make('Blue bowls'),
                await make('Tall vases'),
                await make('Small cups'),
            ];
            // 1. Spaces in a required text, from the record's own form.
            let form = await edit(first);
            let again = (0, posted_form_js_1.stillThatEdit)(await send(form, { [value('name')]: '   ' }), form, /Enter a value for Name/u);
            let saved = await send(again, { [value('name')]: 'Blue bowls, big' });
            strict_1.default.ok([200, 303].includes(saved.status), saved.html.slice(0, 500));
            strict_1.default.equal((await one(first)).values[field('name')], 'Blue bowls, big');
            // 2. A rule of the company, from the same form.
            form = await edit(first);
            again = (0, posted_form_js_1.stillThatEdit)(await send(form, { [value('pieces')]: '0' }), form, /A load has at least one piece/u);
            strict_1.default.equal(again.values[value('pieces')], '0');
            saved = await send(again, { [value('pieces')]: '3' });
            strict_1.default.ok([200, 303].includes(saved.status), saved.html.slice(0, 500));
            strict_1.default.equal((await one(first)).values[field('pieces')], '3');
            // 3. A required number and a required day that were emptied are named.
            form = await edit(first);
            const both = await send(form, {
                [value('pieces')]: '',
                [value('fired_on')]: '',
            });
            (0, posted_form_js_1.stillThatEdit)(both, form, /Enter a value for Pieces/u);
            strict_1.default.match(both.html, /Enter a value for Fired on/u);
            // 4. A typed row: what it sends stands outside its form, and it goes
            // back to the list it was typed in.
            form = await row(second);
            strict_1.default.equal(new URLSearchParams(form.values.rowList).get('surface'), surface('list'));
            strict_1.default.ok(Object.hasOwn(form.values, value('pieces')));
            saved = await send(form, { [value('pieces')]: '14' });
            strict_1.default.equal(saved.status, 303, saved.html.slice(0, 500));
            strict_1.default.ok(saved.location?.includes(`saved=${second}`));
            strict_1.default.equal((await one(second)).values[field('pieces')], '14');
            // 5. The same two refusals from a typed row; its way back stays.
            for (const [typed, words, cured] of [
                [{ name: '  ' }, /Enter a value for Name/u, { name: 'Vases' }],
                [{ pieces: '0' }, /at least one piece/u, { pieces: '15' }],
            ]) {
                const named = (of) => Object.fromEntries(Object.entries(of).map(([local, text]) => [value(local), text]));
                form = await row(second);
                const refused = await send(form, named(typed));
                again = (0, posted_form_js_1.stillThatEdit)(refused, form, words);
                strict_1.default.equal(again.values.rowList, form.values.rowList);
                strict_1.default.match(refused.html, new RegExp(`data-form-cancel href="[^"]*#row-${second}"`, 'u'));
                saved = await send(again, named(cured));
                strict_1.default.equal(saved.status, 303, saved.html.slice(0, 500));
                strict_1.default.ok(saved.location?.includes(`saved=${second}`));
            }
            strict_1.default.equal((await one(second)).values[field('name')], 'Vases');
            strict_1.default.equal((await one(second)).values[field('pieces')], '15');
            // 6. Somebody else changes the record in between: the page says so,
            // and the next save is refused instead of writing over it.
            for (const opened of [edit, row]) {
                form = await opened(third);
                const now = await one(third);
                const note = (0, node_crypto_1.randomUUID)();
                const other = await world.invoke(`${TYPE}_update`, {
                    recordId: third,
                    expectedRevision: now.revision,
                    patch: { [field('note')]: note },
                });
                strict_1.default.equal(other.outcome, 'succeeded', JSON.stringify(other));
                const refused = await send(form, { [value('name')]: ' ' });
                again = (0, posted_form_js_1.stillThatEdit)(refused, form, /Enter a value for Name/u);
                strict_1.default.match(refused.html, /data-form-changed/u);
                const late = await send(again, { [value('name')]: 'Mine' });
                strict_1.default.ok([409, 422].includes(late.status), String(late.status));
                const after = await one(third);
                strict_1.default.equal(after.values[field('note')], note);
                strict_1.default.equal(after.values[field('name')], 'Small cups');
            }
            // A stale row is refused at its first save too.
            form = await row(third);
            const now = await one(third);
            await world.invoke(`${TYPE}_update`, {
                recordId: third,
                expectedRevision: now.revision,
                patch: { [field('note')]: 'later' },
            });
            const stale = await send(form, { [value('name')]: 'Mine' });
            strict_1.default.ok([409, 422].includes(stale.status), String(stale.status));
            strict_1.default.equal((await one(third)).values[field('name')], 'Small cups');
            // 7. The one line of an address is emptied while its street and city
            // are still filled: the address stays. All of it emptied: it goes.
            const address = value('stands_at');
            form = await edit(first);
            strict_1.default.equal(form.values[address], '7 Clay Lane, Potterton');
            saved = await send(form, { [address]: '' });
            strict_1.default.ok([200, 303].includes(saved.status), saved.html.slice(0, 500));
            strict_1.default.match(JSON.stringify((await one(first)).values[field('stands_at')]), /7 Clay Lane, Potterton/u);
            form = await edit(first);
            saved = await send(form, {
                [address]: '',
                [`${address}.lines`]: '',
                [`${address}.city`]: '',
            });
            strict_1.default.ok([200, 303].includes(saved.status), saved.html.slice(0, 500));
            strict_1.default.equal((await one(first)).values[field('stands_at')] ?? null, null);
            // 8. Spaces are no address: said at the field, and nothing is saved.
            form = await edit(first);
            const blank = await send(form, { [address]: '   ' });
            again = (0, posted_form_js_1.stillThatEdit)(blank, form, /This is no address yet/u);
            strict_1.default.match(blank.html, /data-field-error/u);
            saved = await send(again, { [address]: '9 Clay Lane' });
            strict_1.default.ok([200, 303].includes(saved.status), saved.html.slice(0, 500));
            // 9. An hour that the clocks skip, from the form of the record: it is
            // refused at once, and not asked about as a date far away.
            const hour = value('opened');
            form = await edit(first);
            again = (0, posted_form_js_1.stillThatEdit)(await send(form, {
                [hour]: '2031-03-09T02:30',
                [`${hour}:zone`]: 'America/New_York',
            }), form, /data-field-error/u);
            saved = await send(again, {
                [hour]: '2027-03-14T03:30',
                [`${hour}:zone`]: 'America/New_York',
            });
            strict_1.default.ok([200, 303].includes(saved.status), saved.html.slice(0, 500));
            strict_1.default.match(JSON.stringify((await one(first)).values[field('opened')]), /2027-03-14T03:30/u);
            strict_1.default.equal((await stored()).length, 3, 'no second record was made');
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
