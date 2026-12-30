"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SHARED-RECORD-TYPE-1: "use an existing record type". Two business setups
 * that each bring an Invoice share one: the owner's choice is resolved into
 * ordinary additive members before drafting; anything incompatible is named;
 * every incoming part is listed; references follow the mapping.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const canonicalize_js_1 = require("../../packages/canonical-model/src/canonicalize.js");
const rental_discovery_steps_js_1 = require("../helpers/rental-discovery-steps.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const NS = 'northstar.app';
const ent = (l) => `${NS}:entity.custom_${l}`;
const fld = (l) => `${NS}:field.custom_${l}`;
const rel = (l) => `${NS}:relation.custom_${l}`;
const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const invoiceFields = [
    { label: 'Name', type: 'text', required: true },
    { label: 'Currency', type: 'currency', required: true },
    { label: 'Total', ...money },
    { label: 'Weight', type: 'quantity', scale: 2, unit: 'kg' },
];
const invoice = (label = 'Invoice', fields = invoiceFields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields,
});
const lifecycle = (entity, states = ['Draft', 'Open']) => ({
    kind: 'declareLifecycle',
    entity,
    initial: states[0],
    states: states.map((label) => ({ label })),
    transitions: [{ label: 'Issue', from: states[0], to: states[1] }],
});
const parse = (input) => {
    const parsed = (0, index_js_2.parseCustomizationPatch)(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
};
const job = (label = 'Job') => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
});
/** Business A: an Invoice with a lifecycle and a Rental order linking to it. */
const chain = [
    parse({
        kind: 'changeSet',
        patches: [
            invoice(),
            lifecycle(ent('invoice')),
            {
                kind: 'addLineTable',
                entity: ent('invoice'),
                label: 'Lines',
                fields: [{ label: 'Item', type: 'text' }],
            },
            {
                kind: 'addLink',
                entity: ent('invoice'),
                label: 'Customer',
                target: `${NS}:entity.party`,
                required: true,
            },
            job('Rental order'),
            {
                kind: 'addLink',
                entity: ent('rental_order'),
                label: 'Invoice',
                target: ent('invoice'),
            },
        ],
    }),
];
const resolveOf = (patches, reuse) => (0, index_js_2.resolveRecordTypeReuse)({
    namespace: NS,
    chain,
    change: parse({ kind: 'changeSet', patches, ...(reuse && { reuse }) }),
});
const useInvoice = (parts, incoming = 'Invoice') => ({
    incoming,
    use: { kind: 'existing', entity: ent('invoice'), ...(parts && { parts }) },
});
/** Business B: its own Invoice (one more field, a Job link) and a Job. */
const businessB = (invoiceLabel = 'Invoice', extra = []) => {
    const local = invoiceLabel.toLowerCase().replaceAll(' ', '_');
    return [
        job(),
        invoice(invoiceLabel, [
            ...invoiceFields,
            { label: 'Notes', type: 'longText' },
        ]),
        lifecycle(ent(local)),
        {
            kind: 'addLineTable',
            entity: ent(local),
            label: 'Lines',
            fields: [{ label: 'Item', type: 'text' }],
        },
        {
            kind: 'addLink',
            entity: ent(local),
            label: 'Customer',
            target: `${NS}:entity.party`,
            required: true,
        },
        { kind: 'addLink', entity: ent(local), label: 'Job', target: ent('job') },
        {
            kind: 'addLink',
            entity: ent('job'),
            label: 'Invoice',
            target: ent(local),
        },
        ...extra,
    ];
};
(0, node_test_1.default)('without a choice the colliding Invoice is refused by name, and the proposal shows the mapping', () => {
    const refused = resolveOf(businessB(), [
        { incoming: 'Job', use: { kind: 'keepBoth', label: 'Service job' } },
    ]);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.equal(refused.code, 'CUSTOMIZE_REUSE_CHOICE_NEEDED');
    strict_1.default.deepEqual(refused.questions.map((q) => q.name), ['Invoice']);
    const [proposal, ...rest] = (0, index_js_2.proposeRecordTypeReuse)({
        namespace: NS,
        chain,
        change: parse({ kind: 'changeSet', patches: businessB() }),
    });
    strict_1.default.equal(rest.length, 0);
    strict_1.default.equal(proposal.entity, ent('invoice'));
    strict_1.default.deepEqual(proposal.reuse, useInvoice());
    strict_1.default.deepEqual(proposal.parts.map((p) => `${p.part}:${p.name}:${'outcome' in p ? p.outcome : '?'}`), [
        'field:Name:same',
        'field:Currency:same',
        'field:Total:same',
        'field:Weight:same',
        'field:Notes:added',
        'link:Customer:same',
        'link:Job:added',
        'lineTable:Lines:same',
        'rule:declareLifecycle:same',
    ]);
});
(0, node_test_1.default)('use existing: only the missing field and link are added, references follow, and the change applies', () => {
    const resolved = resolveOf(businessB(), [useInvoice()]);
    strict_1.default.equal(resolved.status, 'resolved', JSON.stringify(resolved));
    const { change, report } = resolved;
    strict_1.default.equal(change.kind, 'changeSet');
    strict_1.default.deepEqual(change.patches.map((m) => `${m.kind}:${m.label ?? m.field?.label ?? ''}`), ['addRecordType:Job', 'addField:Notes', 'addLink:Job', 'addLink:Invoice']);
    strict_1.default.equal(report.length, 1);
    strict_1.default.equal(report[0].entity, ent('invoice'));
    // Nothing of the existing type is changed: no lifecycle, no field rewrite.
    // (The members, not the recorded report, which names every part.)
    const emitted = JSON.stringify(change.patches);
    strict_1.default.ok(!emitted.includes('declareLifecycle') && !emitted.includes('addLineTable'));
    const applied = (0, index_js_2.applyCustomizationPatches)(rental_discovery_steps_js_1.base, [...chain, change]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied).slice(0, 800));
    // The recorded bytes: the resolved change (with its report) encodes.
    strict_1.default.doesNotThrow(() => (0, canonicalize_js_1.canonicalize)((0, index_js_2.preparePatchForRecording)(change)));
    // The unresolved choice itself is never applied.
    const raw = (0, index_js_2.applyCustomizationPatches)(rental_discovery_steps_js_1.base, [
        ...chain,
        parse({ kind: 'changeSet', patches: businessB(), reuse: [useInvoice()] }),
    ]);
    strict_1.default.equal(raw.code, 'CUSTOMIZE_REUSE_CHOICE_NEEDED');
});
(0, node_test_1.default)('a conflicting lifecycle is refused by name; leaving it out is listed', () => {
    const different = businessB().map((m) => m.kind === 'declareLifecycle'
        ? lifecycle(ent('invoice'), ['Draft', 'Sent'])
        : m);
    const refused = resolveOf(different, [useInvoice()]);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.match(refused.message, /rule declareLifecycle/u);
    const left = resolveOf(different, [
        useInvoice([
            { part: 'rule', name: 'declareLifecycle', choice: { kind: 'leaveOut' } },
        ]),
    ]);
    strict_1.default.equal(left.status, 'resolved', JSON.stringify(left));
    strict_1.default.ok(left.report[0].parts.some((p) => p.name === 'declareLifecycle' && p.outcome === 'leftOut'));
});
(0, node_test_1.default)('a conflicting unit is refused by name; an incompatible field is never mapped silently', () => {
    const lb = businessB().map((m) => m.kind === 'addRecordType' &&
        m.label === 'Invoice'
        ? invoice('Invoice', [
            ...invoiceFields.slice(0, 3),
            { label: 'Weight', type: 'quantity', scale: 2, unit: 'lb' },
        ])
        : m);
    const refused = resolveOf(lb, [useInvoice()]);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.match(refused.message, /field Weight \(unit differ/u);
    // Mapping it onto an incompatible field is refused, naming the settings.
    const mapped = resolveOf(lb, [
        useInvoice([
            {
                part: 'field',
                name: 'Weight',
                choice: { kind: 'map', to: fld('invoice_weight') },
            },
        ]),
    ]);
    strict_1.default.equal(mapped.status, 'refused', 'an incompatible field was mapped silently');
    strict_1.default.match(mapped.message, /cannot map onto Weight: unit differ/u);
    const total = resolveOf(lb, [
        useInvoice([
            {
                part: 'field',
                name: 'Weight',
                choice: { kind: 'map', to: fld('invoice_total') },
            },
        ]),
    ]);
    strict_1.default.match(total.message, /kind, unit, currency, scale differ/u);
    // Added as new under another label: listed, with its own identity.
    const added = resolveOf(lb, [
        useInvoice([
            {
                part: 'field',
                name: 'Weight',
                choice: { kind: 'add', label: 'Weight lb' },
            },
        ]),
    ]);
    strict_1.default.equal(added.status, 'resolved', JSON.stringify(added));
    strict_1.default.ok(JSON.stringify(added).includes(fld('invoice_weight_lb')));
});
(0, node_test_1.default)('every incoming part is listed, including the rules that are already there', () => {
    const resolved = resolveOf(businessB(), [useInvoice()]);
    strict_1.default.equal(resolved.status, 'resolved');
    const names = resolved.report[0].parts.map((p) => `${p.part}:${p.name}`);
    strict_1.default.ok(names.includes('rule:declareLifecycle'), 'an incoming rule was dropped without being listed');
    strict_1.default.equal(names.length, 9);
});
(0, node_test_1.default)('a differently named type maps onto the existing one and every reference follows', () => {
    const resolved = resolveOf(businessB('Sales invoice', [
        {
            kind: 'addLink',
            entity: ent('job'),
            label: 'Billed on',
            target: ent('sales_invoice'),
        },
    ]), [useInvoice(undefined, 'Sales invoice')]);
    strict_1.default.equal(resolved.status, 'resolved', JSON.stringify(resolved));
    const text = JSON.stringify(resolved.change);
    strict_1.default.ok(!text.includes('custom_sales_invoice'), 'a reference was left pointing at the unmapped type');
    strict_1.default.ok(text.includes(`"target":"${ent('invoice')}"`));
    strict_1.default.ok(text.includes(`"entity":"${ent('invoice')}"`));
});
(0, node_test_1.default)('a reference to a part the owner left out is refused, not pointed at the existing part', () => {
    const lb = [
        ...businessB().map((m) => m.kind === 'addRecordType' &&
            m.label === 'Invoice'
            ? invoice('Invoice', [
                ...invoiceFields.slice(0, 3),
                { label: 'Weight', type: 'quantity', scale: 2, unit: 'lb' },
            ])
            : m),
        {
            kind: 'saveListView',
            entity: ent('invoice'),
            label: 'Heavy',
            columns: [fld('invoice_weight')],
        },
    ];
    const refused = (0, index_js_2.resolveRecordTypeReuse)({
        namespace: NS,
        chain,
        change: {
            kind: 'changeSet',
            patches: lb,
            reuse: [
                useInvoice([
                    { part: 'field', name: 'Weight', choice: { kind: 'leaveOut' } },
                ]),
            ],
        },
    });
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.match(refused.message, /refers to .*custom_invoice_weight, which was left out/u);
});
(0, node_test_1.default)('keep both renames the incoming type and every reference to it', () => {
    const resolved = resolveOf(businessB(), [
        { incoming: 'Invoice', use: { kind: 'keepBoth', label: 'Repair invoice' } },
    ]);
    strict_1.default.equal(resolved.status, 'resolved', JSON.stringify(resolved));
    const change = resolved.change;
    const text = JSON.stringify(change);
    strict_1.default.ok(text.includes('"label":"Repair invoice"'));
    strict_1.default.ok(!text.includes(`${ent('invoice')}"`));
    strict_1.default.ok(text.includes(rel('repair_invoice_customer')) ||
        text.includes(ent('repair_invoice')));
    const applied = (0, index_js_2.applyCustomizationPatches)(rental_discovery_steps_js_1.base, [...chain, change]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied).slice(0, 800));
});
(0, node_test_1.default)('the AI drafter proposes the same reuse choice through the same change set, which resolves the same way', async () => {
    const application = (0, index_js_1.normalizeApplicationPackage)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')));
    const targets = (0, index_js_2.customizationTargets)(application);
    const seen = [];
    const answers = [
        {
            tool: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['addRecordType', 'addLink', 'changeSet'] },
        },
        {
            tool: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
            input: {
                kind: 'changeSet',
                patches: [
                    job(),
                    invoice('Invoice', [
                        ...invoiceFields,
                        { label: 'Notes', type: 'longText' },
                    ]),
                    {
                        kind: 'addLink',
                        entity: ent('invoice'),
                        label: 'Job',
                        target: ent('job'),
                    },
                ],
                reuse: [useInvoice()],
            },
        },
    ];
    let index = 0;
    const model = {
        modelId: 'scripted',
        next(request) {
            seen.push(request);
            const answer = answers[index++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer
                    ? [
                        {
                            id: `c${String(index)}`,
                            input: answer.input,
                            name: answer.tool,
                        },
                    ]
                    : [],
            });
        },
    };
    const drafted = await (0, index_js_2.draftPatchFromRequest)(model, 'Add the repair business: a Job and its Invoice, using our Invoice', targets);
    strict_1.default.equal(drafted.status, 'parsed', JSON.stringify(drafted));
    const patch = drafted.patch;
    strict_1.default.deepEqual(patch.reuse, [useInvoice()]);
    strict_1.default.ok('reuse' in
        seen[1].tools[0].inputSchema.properties, 'the drafting tool offers the reuse choice');
    const resolved = (0, index_js_2.resolveRecordTypeReuse)({
        namespace: NS,
        chain,
        change: patch,
    });
    strict_1.default.equal(resolved.status, 'resolved', JSON.stringify(resolved));
    strict_1.default.deepEqual(resolved.change.patches.map((m) => m.kind), ['addRecordType', 'addField', 'addLink']);
});
// ---------------------------------------------------------------------------
// Review fixes (VERDICT REVISE bf645ee5f): H1-H4, M1-M6.
// ---------------------------------------------------------------------------
const chainOf = (...patches) => [
    parse(patches.length === 1 ? patches[0] : { kind: 'changeSet', patches }),
];
const listView = (label, columns) => ({
    kind: 'saveListView',
    surface: `${NS}:surface.custom_invoice_list`,
    label,
    columns,
    sort: [],
    filters: [],
});
const resolveOn = (on, patches, reuse) => (0, index_js_2.resolveRecordTypeReuse)({
    namespace: NS,
    chain: on,
    change: parse({ kind: 'changeSet', patches, ...(reuse && { reuse }) }),
});
const lines = (label) => ({
    kind: 'addLineTable',
    entity: ent('invoice'),
    label,
    fields: [
        { label: 'Item', type: 'text' },
        { label: 'Quantity', type: 'decimal', scale: 2 },
    ],
});
const reportOf = (r) => r.report[0].parts;
const membersOf = (r) => r.change.patches;
const messageOf = (r) => r.message ?? '';
const plainInvoice = () => invoice('Invoice', invoiceFields.slice(0, 2));
/** A new incoming type whose link points at a line table by its identity. */
const pointAt = (lineEntity) => [
    job('Work card'),
    {
        kind: 'addLink',
        entity: ent('work_card'),
        label: 'Invoice line',
        target: lineEntity,
    },
];
(0, node_test_1.default)('H1: a first line table is <type>_lines whatever its label; an added table and every reference land on the right lines', () => {
    // A's Invoice: first table "Charges" (custom_invoice_lines).
    const on = chainOf(plainInvoice(), lines('Charges'));
    // B's Invoice: first table "Items" (its own custom_invoice_lines).
    const resolved = resolveOn(on, [plainInvoice(), lines('Items'), ...pointAt(ent('invoice_lines'))], [useInvoice()]);
    strict_1.default.equal(resolved.status, 'resolved', JSON.stringify(resolved));
    strict_1.default.deepEqual(reportOf(resolved).find((p) => p.part === 'lineTable'), {
        part: 'lineTable',
        name: 'Items',
        outcome: 'added',
        to: ent('invoice_items'),
        toLabel: 'Items',
    });
    const link = membersOf(resolved).find((m) => m.label === 'Invoice line');
    strict_1.default.equal(link.target, ent('invoice_items'), "a reference landed on the existing first table's lines");
    const applied = (0, index_js_2.applyCustomizationPatches)(rental_discovery_steps_js_1.base, [
        ...on,
        resolved.change,
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied).slice(0, 600));
});
(0, node_test_1.default)('H1: leaving out a first line table refuses a reference to it by name', () => {
    const on = chainOf(plainInvoice(), lines('Charges'));
    const refused = resolveOn(on, [plainInvoice(), lines('Items'), ...pointAt(ent('invoice_lines'))], [
        useInvoice([
            { part: 'lineTable', name: 'Items', choice: { kind: 'leaveOut' } },
        ]),
    ]);
    strict_1.default.equal(refused.status, 'refused', 'a reference to left-out lines was bound to the existing lines');
    strict_1.default.match(messageOf(refused), /refers to .*entity\.custom_invoice_lines, which was left out/u);
});
(0, node_test_1.default)('H1: the same lines at another position map to the existing table, not to the existing first one', () => {
    // A's Invoice: "Charges" first, "Items" second (custom_invoice_items).
    const on = chainOf(plainInvoice(), lines('Charges'), lines('Items'));
    const resolved = resolveOn(on, [plainInvoice(), lines('Items'), ...pointAt(ent('invoice_lines'))], [useInvoice()]);
    strict_1.default.equal(resolved.status, 'resolved', JSON.stringify(resolved));
    strict_1.default.equal(reportOf(resolved).find((p) => p.part === 'lineTable')?.to, ent('invoice_items'));
    strict_1.default.equal(membersOf(resolved).find((m) => m.label === 'Invoice line').target, ent('invoice_items'));
});
/** A: Job and Invoice, the Invoice links to A's Job. */
const jobAndInvoice = () => chainOf(job(), plainInvoice(), {
    kind: 'addLink',
    entity: ent('invoice'),
    label: 'Job',
    target: ent('job'),
});
(0, node_test_1.default)('H2: share the Invoice and keep both Jobs: the link to Job is compared with the Job it will really point at', () => {
    const incoming = [
        job(),
        plainInvoice(),
        {
            kind: 'addLink',
            entity: ent('invoice'),
            label: 'Job',
            target: ent('job'),
        },
    ];
    const choice = (parts) => [
        {
            incoming: 'Job',
            use: { kind: 'keepBoth', label: 'Service job' },
        },
        useInvoice(parts),
    ];
    const refused = resolveOn(jobAndInvoice(), incoming, choice());
    strict_1.default.equal(refused.status, 'refused', "a link to the kept Job was judged the same as the existing link to A's Job");
    strict_1.default.match(messageOf(refused), /link Job \(target differs/u);
    const added = resolveOn(jobAndInvoice(), incoming, choice([
        {
            part: 'link',
            name: 'Job',
            choice: { kind: 'add', label: 'Service job' },
        },
    ]));
    strict_1.default.equal(added.status, 'resolved', JSON.stringify(added));
    const link = membersOf(added).find((m) => m.kind === 'addLink');
    strict_1.default.equal(link.target, ent('service_job'));
    strict_1.default.equal(link.entity, ent('invoice'));
});
(0, node_test_1.default)('H2: two types both shared: a link renamed through the other choice is the same link', () => {
    const resolved = resolveOn(jobAndInvoice(), [
        job('Work order'),
        invoice('Invoice', [
            ...invoiceFields.slice(0, 2),
            { label: 'Notes', type: 'longText' },
        ]),
        {
            kind: 'addLink',
            entity: ent('invoice'),
            label: 'Job',
            target: ent('work_order'),
        },
    ], [
        { incoming: 'Work order', use: { kind: 'existing', entity: ent('job') } },
        useInvoice(),
    ]);
    strict_1.default.equal(resolved.status, 'resolved', JSON.stringify(resolved));
    const invoiceReport = resolved.report.find((r) => r.incoming === 'Invoice');
    strict_1.default.equal(invoiceReport.parts.find((p) => p.part === 'link')?.outcome, 'same');
});
const approvalLifecycle = () => ({
    kind: 'declareLifecycle',
    entity: ent('invoice'),
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Open' }, { label: 'Void' }],
    transitions: [
        { label: 'Issue', from: 'Draft', to: 'Open' },
        { label: 'Cancel', from: 'Open', to: 'Void' },
    ],
});
const approval = (action, extra = {}) => ({
    kind: 'requireApproval',
    entity: ent('invoice'),
    action,
    ...extra,
});
(0, node_test_1.default)('H3: two approvals on one type are two rules; one that takes an approval off is never applied unlisted', () => {
    const on = chainOf(plainInvoice(), approvalLifecycle(), approval('Issue'), approval('Cancel'));
    const refused = resolveOn(on, [
        plainInvoice(),
        approvalLifecycle(),
        approval('Issue', { required: false }),
        approval('Cancel'),
    ], [useInvoice()]);
    strict_1.default.equal(refused.status, 'refused', 'the approval on Issue was taken off unlisted');
    strict_1.default.match(messageOf(refused), /rule requireApproval "Issue" \(differs from Invoice's requireApproval "Issue"/u);
    // Leaving it out: both are listed, the same one as already there.
    const left = resolveOn(on, [
        plainInvoice(),
        approvalLifecycle(),
        approval('Issue', { required: false }),
        approval('Cancel'),
    ], [
        useInvoice([
            {
                part: 'rule',
                name: 'requireApproval "Issue"',
                choice: { kind: 'leaveOut' },
            },
        ]),
    ]);
    strict_1.default.equal(left.status, 'refused'); // nothing left to add
    strict_1.default.match(messageOf(left), /nothing to add/u);
});
(0, node_test_1.default)('H3: a rule the existing type lacks is an explicit question naming the change; taking an approval off is never defaulted', () => {
    const on = chainOf(plainInvoice(), approvalLifecycle(), approval('Cancel'));
    const incoming = [
        invoice('Invoice', [
            ...invoiceFields.slice(0, 2),
            { label: 'Notes', type: 'longText' },
        ]),
        approvalLifecycle(),
        approval('Issue', { required: false }),
    ];
    const asked = resolveOn(on, incoming, [useInvoice()]);
    strict_1.default.equal(asked.status, 'refused', 'a rule changing the existing Invoice was applied by default');
    strict_1.default.match(messageOf(asked), /takes the approval on "Issue" off on the existing Invoice, for everyone using it/u);
    const applied = resolveOn(on, incoming, [
        useInvoice([
            {
                part: 'rule',
                name: 'requireApproval "Issue"',
                choice: { kind: 'add' },
            },
        ]),
    ]);
    strict_1.default.equal(applied.status, 'resolved', JSON.stringify(applied));
    strict_1.default.deepEqual(reportOf(applied).find((p) => p.name === 'requireApproval "Issue"'), {
        part: 'rule',
        name: 'requireApproval "Issue"',
        outcome: 'added',
        reasons: [
            // BATCH-247A (review F2): the report says who chose; with no
            // chooser given, only that it was chosen in this draft.
            'takes the approval on "Issue" off on the existing Invoice (chosen in this draft)',
        ],
    });
});
(0, node_test_1.default)('F2 (BATCH-247A): the report says who chose a rule it applies', () => {
    const on = chainOf(plainInvoice(), approvalLifecycle(), approval('Cancel'));
    const reasonFor = (chosenBy) => {
        const applied = (0, index_js_2.resolveRecordTypeReuse)({
            namespace: NS,
            chain: on,
            chosenBy,
            change: parse({
                kind: 'changeSet',
                patches: [
                    plainInvoice(),
                    approvalLifecycle(),
                    approval('Issue', { required: false }),
                ],
                reuse: [
                    useInvoice([
                        {
                            part: 'rule',
                            name: 'requireApproval "Issue"',
                            choice: { kind: 'add' },
                        },
                    ]),
                ],
            }),
        });
        strict_1.default.equal(applied.status, 'resolved', JSON.stringify(applied));
        return reportOf(applied).find((p) => p.name === 'requireApproval "Issue"')
            ?.reasons;
    };
    strict_1.default.deepEqual(reasonFor('assistant'), [
        'takes the approval on "Issue" off on the existing Invoice (chosen in this draft by the AI assistant)',
    ]);
    strict_1.default.deepEqual(reasonFor('person'), [
        'takes the approval on "Issue" off on the existing Invoice (chosen in this draft by the person who drafted it)',
    ]);
});
(0, node_test_1.default)('F1 (BATCH-247A): a rule later taken off the existing type is not reported as already there', () => {
    // Business A put an approval on Issue and later took it off: two
    // requireApproval "Issue" members, the last one in force.
    const reversed = chainOf(plainInvoice(), approvalLifecycle(), approval('Issue'), approval('Issue', { required: false }));
    // One more field, so without the check the resolution goes through with
    // the approval reported "same" (nothing else stops it).
    const withNotes = () => invoice('Invoice', [
        ...invoiceFields.slice(0, 2),
        { label: 'Notes', type: 'longText' },
    ]);
    const asked = resolveOn(reversed, [withNotes(), approvalLifecycle(), approval('Issue')], [useInvoice()]);
    strict_1.default.equal(asked.status, 'refused', 'an approval that was taken off was reported as already there and dropped');
    strict_1.default.match(messageOf(asked), /rule requireApproval "Issue" \(matches an earlier Invoice rule requireApproval "Issue", but a later change to it is in force/u);
    // Still in force (the last of its name): already there, as before.
    const kept = resolveOn(chainOf(plainInvoice(), approvalLifecycle(), approval('Issue')), [withNotes(), approvalLifecycle(), approval('Issue')], [useInvoice()]);
    strict_1.default.equal(kept.status === 'resolved' &&
        reportOf(kept).find((p) => p.name === 'requireApproval "Issue"')?.outcome, 'same', 'a rule still in force on the existing type is not reported as already there');
});
(0, node_test_1.default)('H4: the report names what each part became, is recorded with the change, and is shown with targets', async () => {
    const on = chainOf(invoice('Invoice', [
        ...invoiceFields.slice(0, 2),
        { label: 'Gross weight', type: 'quantity', scale: 2, unit: 'kg' },
    ]));
    const resolved = resolveOn(on, [
        invoice('Invoice', [
            ...invoiceFields.slice(0, 2),
            { label: 'Net weight', type: 'quantity', scale: 2, unit: 'kg' },
            { label: 'Notes', type: 'longText' },
        ]),
        job(),
    ], [
        useInvoice([
            {
                part: 'field',
                name: 'Net weight',
                choice: { kind: 'map', to: fld('invoice_gross_weight') },
            },
        ]),
    ]);
    strict_1.default.equal(resolved.status, 'resolved', JSON.stringify(resolved));
    const change = resolved.change;
    // Recorded with the change: it parses, and apply ignores it.
    const again = parse(change);
    strict_1.default.deepEqual(again.reuseReport, resolved.report);
    // A sent-in report alongside a choice is refused by the parser.
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)({
        ...change,
        reuse: [useInvoice()],
    }).status, 'invalid');
    const lines = (0, index_js_2.describeReuseReport)(resolved.report);
    strict_1.default.equal(lines[0].heading, `Incoming Invoice uses the existing record type Invoice (${ent('invoice')})`);
    strict_1.default.ok(lines[0].lines.includes(`field Net weight: mapped onto Gross weight (${fld('invoice_gross_weight')})`), `the report does not say what Net weight became: ${lines[0].lines.join(' | ')}`);
    // The review page reached from the status list shows the stored report.
    const service = {
        reviewChange: () => Promise.resolve({
            status: 'drafted',
            patchId: 'p1',
            renderedDiff: 'diff',
            reuse: resolved.report,
        }),
        targets: () => Promise.resolve({}),
    };
    const page = await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'reviewChange',
        patchId: 'p1',
    });
    strict_1.default.match(page.html, /mapped onto Gross weight/u);
    strict_1.default.match(page.html, /uses the existing record type Invoice/u);
});
(0, node_test_1.default)('H4/ruling 1: the owner makes the choice by hand: the sharing form offers per type and per part, and its answers are the reuse choice', async () => {
    const proposals = (0, index_js_2.proposeRecordTypeReuse)({
        namespace: NS,
        chain,
        change: parse({ kind: 'changeSet', patches: businessB() }),
    });
    let drafted;
    const service = {
        proposeRecordTypeReuse: () => Promise.resolve(proposals),
        draft: (input) => {
            drafted = input;
            return Promise.resolve({ status: 'refused', code: 'X', message: 'stop' });
        },
        targets: () => Promise.resolve({}),
    };
    const form = await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'shareImport',
        change: JSON.stringify({ kind: 'changeSet', patches: businessB() }),
    });
    strict_1.default.match(form.html, /data-customize-form="shareDraft"/u);
    strict_1.default.match(form.html, /Use the existing Invoice/u);
    strict_1.default.match(form.html, /Keep both/u);
    strict_1.default.match(form.html, /Map onto Weight/u);
    const answers = (0, customize_screen_js_1.reuseFromForm)({
        'incoming:0': 'Invoice',
        'entity:0': ent('invoice'),
        'use:0': 'existing',
        'part:0:0': JSON.stringify({ part: 'field', name: 'Notes' }),
        'choice:0:0': 'leaveOut',
    });
    strict_1.default.deepEqual(answers, [
        useInvoice([
            { part: 'field', name: 'Notes', choice: { kind: 'leaveOut' } },
        ]),
    ]);
    await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'shareDraft',
        change: JSON.stringify({ kind: 'changeSet', patches: businessB() }),
        'incoming:0': 'Invoice',
        'entity:0': ent('invoice'),
        'use:0': 'keepBoth',
        'keep:0': 'Repair invoice',
    });
    strict_1.default.deepEqual(drafted.reuse, [
        { incoming: 'Invoice', use: { kind: 'keepBoth', label: 'Repair invoice' } },
    ]);
});
(0, node_test_1.default)('M1: a member the comparison does not understand is refused by name, cannot be applied, and can be left out', () => {
    const on = chainOf(invoice('Invoice', [
        ...invoiceFields.slice(0, 2),
        { label: 'Status', type: 'choice', options: ['Open', 'Paid'] },
    ]));
    const incoming = [
        invoice('Invoice', [
            ...invoiceFields.slice(0, 2),
            { label: 'Status', type: 'choice', options: ['Open', 'Paid'] },
            { label: 'Notes', type: 'longText' },
        ]),
        listView('Unpaid', [fld('invoice_name')]),
    ];
    const forced = resolveOn(on, incoming, [
        useInvoice([
            { part: 'rule', name: 'saveListView "Unpaid"', choice: { kind: 'add' } },
        ]),
    ]);
    strict_1.default.equal(forced.status, 'refused', 'a member that was not compared was applied onto the existing type');
    const refused = resolveOn(on, incoming, [useInvoice()]);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.match(messageOf(refused), /rule saveListView "Unpaid" \(the sharing check does not compare saveListView/u);
    const left = resolveOn(on, incoming, [
        useInvoice([
            {
                part: 'rule',
                name: 'saveListView "Unpaid"',
                choice: { kind: 'leaveOut' },
            },
        ]),
    ]);
    strict_1.default.equal(left.status, 'resolved', JSON.stringify(left));
    strict_1.default.ok(reportOf(left).some((p) => p.name === 'saveListView "Unpaid"' && p.outcome === 'leftOut'));
    // An identical member already in the chain is the same, and dropped.
    const same = resolveOn(chainOf(invoice('Invoice', [
        ...invoiceFields.slice(0, 2),
        { label: 'Status', type: 'choice', options: ['Open', 'Paid'] },
    ]), incoming[1]), incoming, [useInvoice()]);
    strict_1.default.equal(same.status, 'resolved', JSON.stringify(same));
});
(0, node_test_1.default)('M2: a currency read by label follows the mapping; reading a left-out field is refused', () => {
    const on = chainOf(invoice('Invoice', invoiceFields.slice(0, 1)));
    const withTotal = [invoice('Invoice', invoiceFields.slice(0, 3))];
    const refused = resolveOn(on, withTotal, [
        useInvoice([
            { part: 'field', name: 'Currency', choice: { kind: 'leaveOut' } },
        ]),
    ]);
    strict_1.default.equal(refused.status, 'refused', "Total silently read the existing type's currency");
    strict_1.default.match(messageOf(refused), /field Total \(reads its currency from Currency, which was left out/u);
    const renamed = resolveOn(on, withTotal, [
        useInvoice([
            {
                part: 'field',
                name: 'Currency',
                choice: { kind: 'add', label: 'Billing currency' },
            },
        ]),
    ]);
    strict_1.default.equal(renamed.status, 'resolved', JSON.stringify(renamed));
    const total = membersOf(renamed).find((m) => m.field?.label === 'Total');
    strict_1.default.deepEqual(total.field.currency, {
        kind: 'stored',
        fieldLabel: 'Billing currency',
    });
});
(0, node_test_1.default)('M2: rules bound to a left-out lifecycle are refused', () => {
    const on = chainOf(plainInvoice(), lifecycle(ent('invoice'), ['Draft', 'Sent']));
    const refused = resolveOn(on, [plainInvoice(), lifecycle(ent('invoice')), approval('Issue')], [
        useInvoice([
            {
                part: 'rule',
                name: 'declareLifecycle',
                choice: { kind: 'leaveOut' },
            },
            {
                part: 'rule',
                name: 'requireApproval "Issue"',
                choice: { kind: 'add' },
            },
        ]),
    ]);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.match(messageOf(refused), /which was left out: leave this out too/u);
});
(0, node_test_1.default)('M3: an existing field is compared in its current form (a later choice counts)', () => {
    const on = chainOf(invoice('Invoice', [
        ...invoiceFields.slice(0, 2),
        { label: 'Status', type: 'choice', options: ['Open', 'Paid'] },
    ]), { kind: 'addChoice', enumField: fld('invoice_status'), option: 'Disputed' });
    const resolved = resolveOn(on, [
        invoice('Invoice', [
            ...invoiceFields.slice(0, 2),
            {
                label: 'Status',
                type: 'choice',
                options: ['Open', 'Paid', 'Disputed'],
            },
            { label: 'Notes', type: 'longText' },
        ]),
    ], [useInvoice()]);
    strict_1.default.equal(resolved.status, 'resolved', JSON.stringify(resolved));
    strict_1.default.equal(reportOf(resolved).find((p) => p.name === 'Status')?.outcome, 'same');
});
(0, node_test_1.default)('M4: a missing required field is a question; added, it is optional and says so', () => {
    const on = chainOf(plainInvoice());
    const incoming = [
        invoice('Invoice', [
            ...invoiceFields.slice(0, 2),
            { label: 'PO number', type: 'text', required: true },
        ]),
    ];
    const refused = resolveOn(on, incoming, [useInvoice()]);
    strict_1.default.equal(refused.status, 'refused', 'a required field was added to the existing type without a question');
    strict_1.default.match(messageOf(refused), /field PO number \(required here/u);
    const added = resolveOn(on, incoming, [
        useInvoice([{ part: 'field', name: 'PO number', choice: { kind: 'add' } }]),
    ]);
    strict_1.default.equal(added.status, 'resolved', JSON.stringify(added));
    const field = membersOf(added)[0].field;
    strict_1.default.equal(field.required, undefined);
    strict_1.default.deepEqual(reportOf(added).find((p) => p.name === 'PO number')?.reasons, ['added as optional']);
});
(0, node_test_1.default)('M5: a choice naming no part, a part chosen twice, a type chosen twice and two fields onto one are refused', () => {
    const misspelled = resolveOf(businessB(), [
        useInvoice([
            { part: 'field', name: 'Wieght', choice: { kind: 'leaveOut' } },
        ]),
    ]);
    strict_1.default.equal(misspelled.status, 'refused', 'a misspelled leave-out was ignored');
    strict_1.default.match(messageOf(misspelled), /field Wieght \(this incoming Invoice has no field with that name/u);
    const twice = resolveOf(businessB(), [useInvoice(), useInvoice()]);
    strict_1.default.match(messageOf(twice), /chosen twice/u);
    const onto = resolveOf(businessB('Invoice', []).map((m) => m.label === 'Invoice' &&
        m.kind === 'addRecordType'
        ? invoice('Invoice', [
            ...invoiceFields,
            { label: 'Net weight', type: 'quantity', scale: 2, unit: 'kg' },
        ])
        : m), [
        useInvoice([
            {
                part: 'field',
                name: 'Net weight',
                choice: { kind: 'map', to: fld('invoice_weight') },
            },
        ]),
    ]);
    strict_1.default.equal(onto.status, 'refused', 'two incoming fields became one existing field');
    strict_1.default.match(messageOf(onto), /two incoming fields cannot become one/u);
});
(0, node_test_1.default)('M6: keep both maps every own identity exactly, even beside a longer-named type', () => {
    const on = chainOf(plainInvoice(), invoice('Invoice batch', [
        { label: 'Name', type: 'text', required: true },
        { label: 'No', type: 'text' },
    ]));
    const resolved = resolveOn(on, [
        invoice('Invoice', [
            ...invoiceFields.slice(0, 2),
            { label: 'Batch no', type: 'text' },
        ]),
        job(),
        {
            kind: 'addLink',
            entity: ent('job'),
            label: 'Invoice',
            target: ent('invoice'),
        },
        listView('By batch', [fld('invoice_batch_no')]),
    ], [
        {
            incoming: 'Invoice',
            use: { kind: 'keepBoth', label: 'Repair invoice' },
        },
    ]);
    strict_1.default.equal(resolved.status, 'resolved', JSON.stringify(resolved));
    const view = membersOf(resolved).find((m) => m.kind === 'saveListView');
    strict_1.default.deepEqual(view.columns, [fld('repair_invoice_batch_no')], "a kept-both field reference was left on the existing Invoice batch's field");
    strict_1.default.equal(view.surface, `${NS}:surface.custom_repair_invoice_list`);
});
(0, node_test_1.default)('a reference from another record type to a left-out part is refused, not bound to the existing part', () => {
    const lb = businessB().map((m) => m.kind === 'addRecordType' &&
        m.label === 'Invoice'
        ? invoice('Invoice', [
            ...invoiceFields.slice(0, 3),
            { label: 'Weight', type: 'quantity', scale: 2, unit: 'lb' },
        ])
        : m);
    // The Job's own list view shows the incoming Invoice weight by identity.
    const refused = resolveOf([
        ...lb,
        {
            kind: 'saveListView',
            surface: `${NS}:surface.custom_job_list`,
            label: 'Heavy jobs',
            columns: [fld('invoice_weight')],
            sort: [],
            filters: [],
        },
    ], [
        useInvoice([
            { part: 'field', name: 'Weight', choice: { kind: 'leaveOut' } },
        ]),
    ]);
    strict_1.default.equal(refused.status, 'refused', "a reference to the left-out Weight was bound to the existing Invoice's Weight");
    strict_1.default.match(messageOf(refused), /refers to .*custom_invoice_weight, which was left out/u);
});
