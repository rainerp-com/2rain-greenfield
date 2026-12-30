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
exports.bringBackRule = exports.callOffRule = exports.IN_SERVICE = exports.COLLECT_OP = exports.RAISE_OP = void 0;
exports.customerAChanges = customerAChanges;
exports.customerARelease = customerARelease;
exports.hoursFromTheMeter = hoursFromTheMeter;
exports.hirePresses = hirePresses;
/**
 * COMPANY-RULES-1 slice 2: customer A of the owner's example, whole. Hires are
 * for a client, in a currency; a loader can be booked, and not while it is in
 * service; an Extra charge is billed from its first stage by a button of the
 * invoice that collects. Every part is A's own customization, drafted by the
 * change kinds an owner uses; the words are of the tests only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billable_fixture_js_1 = require("./billable-fixture.js");
const company_rule_fixture_js_1 = require("./company-rule-fixture.js");
const id = (local) => `northstar.app:${local}`;
const f = (local) => id(`field.custom_${local}`);
const rel = (local) => id(`relation.custom_${local}`);
exports.RAISE_OP = id('operation.custom_hire_extra_charge_generate');
exports.COLLECT_OP = id('operation.custom_invoice_collect_generate');
exports.IN_SERVICE = id('state.custom_loader_in_service');
const links = (owner, label, target) => ({
    kind: 'addLink',
    entity: owner,
    label,
    target,
});
/** `hireDesign`, with a client, a currency and a stage to bill from. */
function billedHires() {
    return (0, company_rule_fixture_js_1.hireDesign)().flatMap((patch) => {
        const one = structuredClone(patch);
        if (one.kind === 'addRecordType' &&
            (one.label === 'Hire' || one.label === 'Extra charge')) {
            one.fields.push({ label: 'Currency', type: 'currency' });
            const own = one.label === 'Hire' ? company_rule_fixture_js_1.HIRE : company_rule_fixture_js_1.CHARGE;
            // For `hoursFromTheMeter`: customers of one database share a table.
            if (own === company_rule_fixture_js_1.HIRE)
                for (const label of ['Hours entered', 'Hours at the end'])
                    one.fields.push({ label, type: 'decimal', scale: 1 });
            return [one, links(own, 'Client', billable_fixture_js_1.BILLABLE.client)];
        }
        // A loader has a third stage in which it can be booked, and a second one in
        // which it cannot, with a way of its own from there into service.
        if (one.kind === 'declareLifecycle' && one.entity === company_rule_fixture_js_1.LOADER) {
            one.states.push({ label: 'On hire' }, { label: 'In repair' });
            one.transitions.push({ from: 'Ready', to: 'On hire', label: 'Send out' }, { from: 'Ready', to: 'In repair', label: 'Break down' }, { from: 'In repair', to: 'In service', label: 'Parts arrived' });
            return [one];
        }
        // A hire that has its loader by a step of its own, and one that is called
        // off: what it has it then lets go of, whatever a rule there answers.
        if (one.kind === 'declareLifecycle' && one.entity === company_rule_fixture_js_1.HIRE) {
            one.states.push({ label: 'On site' }, { label: 'Called off' });
            one.transitions.push({ from: 'Out', to: 'On site', label: 'Take to site' }, { from: 'On site', to: 'Called off', label: 'Call off', cancels: true }, { from: 'On site', to: 'Returned', label: 'Bring back' });
            return [one];
        }
        if (one.kind === 'declareDocumentGeneration') {
            const target = one.target;
            target.header.push({ from: f('hire_currency'), to: f('extra_charge_currency') }, { from: rel('hire_client'), to: rel('extra_charge_client') });
            return [
                {
                    kind: 'declareLifecycle',
                    entity: company_rule_fixture_js_1.CHARGE,
                    initial: 'To bill',
                    states: [{ label: 'To bill' }, { label: 'Dropped' }],
                    transitions: [{ from: 'To bill', to: 'Dropped', label: 'Drop' }],
                },
                one,
            ];
        }
        return [one];
    });
}
/** The stages in which nobody can book a loader, as an owner says it. */
function bookedLoaders(before) {
    const more = [];
    const now = () => {
        const applied = customization.applyCustomizationPatches((0, company_rule_fixture_js_1.hireBase)(), [
            ...before,
            ...more,
        ]);
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied).slice(0, 900));
        return applied.authored;
    };
    const resource = customization.draftBookableResource(customization.bookableResourceTargets(now()), {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: company_rule_fixture_js_1.LOADER },
    });
    const slot = customization.draftBookingSlot(customization.bookableResourceTargets(now()), customization.bookingOwnerTargets(now()), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: company_rule_fixture_js_1.HIRE,
            resourceEntityId: company_rule_fixture_js_1.LOADER,
            role: 'loader',
            roleLabel: 'Loader',
            fulfilment: 'tracked',
            maxBackdateDays: 2,
        },
    }, [resource]);
    more.push(resource, slot);
    more.push(customization.draftResourceBlock((0, booking_rules_js_1.bookingRuleTargets)(now()), {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: company_rule_fixture_js_1.LOADER,
            fieldId: id('derived_state_field.machine.custom_loader'),
            values: [exports.IN_SERVICE, id('state.custom_loader_in_repair')],
        },
    }));
    return more;
}
const collectCharges = {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Collect billable',
    source: billable_fixture_js_1.BILLABLE.invoice,
    target: {
        kind: 'collect',
        period: { from: f('invoice_period_from'), to: f('invoice_period_to') },
        sources: [
            {
                entity: company_rule_fixture_js_1.CHARGE,
                counterparty: rel('extra_charge_client'),
                currency: { fieldId: f('extra_charge_currency') },
                states: [id('state.custom_extra_charge_to_bill')],
                earned: f('extra_charge_charged_on'),
                quantity: { fieldId: f('extra_charge_quantity') },
                price: { fieldId: f('extra_charge_price') },
                roleId: 'northstar.ledger:role.revenue',
                copy: [{ from: f('extra_charge_name'), to: f('invoice_lines_item') }],
            },
        ],
    },
};
const set = (patches) => ({ kind: 'changeSet', patches });
/** A's own application, in the changes an owner would send, without a rule. */
function customerAChanges() {
    const client = (0, billable_fixture_js_1.billableTypes)()[0];
    const hires = billedHires();
    const design = [client, set(hires.slice(0, 7)), set(hires.slice(7))];
    const toSite = {
        kind: 'addLinkedStep',
        entity: company_rule_fixture_js_1.HIRE,
        action: 'Take to site',
        link: company_rule_fixture_js_1.HIRE_LOADER,
        operation: company_rule_fixture_js_1.NEEDS_SERVICE,
    };
    return [...design, set([...bookedLoaders(design), toSite]), collectCharges];
}
/**
 * A's whole application with these changes, compiled once and installed as it
 * is, the rules' programs compiled as drafting compiles them.
 */
function customerARelease(extra, own = customerAChanges()) {
    const applied = customization.applyCustomizationPatches((0, company_rule_fixture_js_1.hireBase)(), [
        ...own,
        ...extra.map((change) => {
            const { kind, block } = change;
            return kind === 'saveLogicBlock'
                ? {
                    kind,
                    block: {
                        ...block,
                        compiled: {
                            executable: (0, logic_block_compile_js_1.compileLogicBlock)(block).executable,
                        },
                    },
                }
                : change;
        }),
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied).slice(0, 900));
    const { authored } = applied;
    return { authored, compiled: (0, company_rule_fixture_js_1.hireRelease)(authored) };
}
/** “Returned” asks for the hours at the end, and a calculation works out Hours
 * used from them: the action itself then changes what the rule has read. (An
 * action gets a value to enter with an approval, which is taken off again.) */
function hoursFromTheMeter() {
    const port = (key) => ({
        key,
        label: key,
        type: 'integer',
        optional: true,
    });
    const reads = (key, field) => ({
        port: key,
        fieldId: f(field),
        decimals: 1,
    });
    const approval = {
        kind: 'requireApproval',
        entity: company_rule_fixture_js_1.HIRE,
        action: 'Returned',
    };
    return [
        { ...approval, argumentFields: [f('hire_hours_at_the_end')] },
        { ...approval, required: false },
        {
            kind: 'saveLogicBlock',
            block: {
                logicBlockId: 'hours-used',
                label: 'Hours used',
                description: 'The hours at the end, or those entered before.',
                inputs: [port('entered'), port('end')],
                outputs: [{ key: 'hours', label: 'hours', type: 'integer' }],
                body: 'return { hours: input.end ?? input.entered ?? 0 };',
                examples: [
                    {
                        label: 'at the end',
                        input: { entered: 2490, end: 2510 },
                        output: { hours: 2510 },
                    },
                    {
                        label: 'nothing yet',
                        input: { entered: null, end: null },
                        output: { hours: 0 },
                    },
                ],
                uses: [
                    {
                        entityId: company_rule_fixture_js_1.HIRE,
                        inputs: [
                            reads('entered', 'hire_hours_entered'),
                            reads('end', 'hire_hours_at_the_end'),
                        ],
                        sets: [
                            { port: 'hours', fieldId: company_rule_fixture_js_1.HOURS, when: 'always', decimals: 1 },
                        ],
                        guards: [],
                    },
                ],
            },
        },
    ];
}
/** A second rule, on the action that calls a hire off. */
const callOffRule = () => (0, company_rule_fixture_js_1.cleaningRule)({
    steps: [
        (0, company_rule_fixture_js_1.proposed)('late', company_rule_fixture_js_1.NEEDS_SERVICE, {
            relationId: company_rule_fixture_js_1.HIRE_LOADER,
            operationKind: 'move',
        }),
    ],
    block: { logicBlockId: 'call-off-rule', label: 'Call off rule' },
    use: {
        proposes: {
            transitionId: id('transition.custom_hire_call_off'),
            position: 1,
            steps: [
                (0, company_rule_fixture_js_1.proposed)('late', company_rule_fixture_js_1.NEEDS_SERVICE, {
                    relationId: company_rule_fixture_js_1.HIRE_LOADER,
                    operationKind: 'move',
                }),
            ],
        },
    },
});
exports.callOffRule = callOffRule;
/** A third rule, whose move brings a loader out of service again. */
const bringBackRule = () => {
    const steps = [
        (0, company_rule_fixture_js_1.proposed)('free', id('operation.custom_loader_action_service_done'), {
            relationId: company_rule_fixture_js_1.HIRE_LOADER,
            operationKind: 'move',
        }),
    ];
    return (0, company_rule_fixture_js_1.cleaningRule)({
        steps,
        block: { logicBlockId: 'bring-back-rule', label: 'Bring back rule' },
        use: {
            proposes: {
                transitionId: id('transition.custom_hire_bring_back'),
                position: 1,
                steps,
            },
        },
    });
};
exports.bringBackRule = bringBackRule;
/** The presses, pages and tables of one customer of these tests. */
function hirePresses(runtime, world, pool, tenantId) {
    const headers = { headers: { cookie: 'northstar-demo-actor=manager' } };
    const gateways = {
        queryGateway: runtime.queryGateway,
        operationGateway: runtime.operationGateway,
        operationMediation: runtime.operationMediation,
    };
    const run = (act) => runtime.entry.run(headers, act);
    const mediation = gateways.operationMediation;
    const review = (operationId, recordId, company = agent_world_js_1.COMPANY, entered) => run((view) => gateways.operationGateway.prepareMoveReview(view, mediation.issueInvocation(view, 'UI'), operationId, recordId, company, entered));
    const confirm = async (operationId, prepared, idempotencyKey = (0, node_crypto_1.randomUUID)()) => {
        try {
            const result = await run((view) => gateways.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: prepared.input ?? null,
                idempotencyKey,
                confirmationGrant: prepared.grant ?? null,
            }, mediation.issueInvocation(view, 'UI')));
            return { outcome: 'done', result, why: undefined };
        }
        catch (error) {
            const { code, details, cause } = error;
            return {
                outcome: `${String(code)}${details?.reason ? `:${details.reason}` : ''}`,
                why: details?.message ?? cause?.message ?? error.message,
            };
        }
    };
    const url = (local, recordId) => `/?surface=${encodeURIComponent(id(`surface.${local}_detail`))}&record=${recordId}&${encodeURIComponent(id(`parameter.${local}_get_legal_entity_scope`))}=${agent_world_js_1.COMPANY}`;
    /** The page a person gets when they press an action, and its yes. */
    const page = async (local, operationId, recordId) => {
        const press = (fields) => run((view) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url(local, recordId), fields, gateways));
        const { revision } = await world.read(local, recordId);
        const shown = await press({
            operationId,
            recordId,
            expectedRevision: String(revision),
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        });
        const text = shown.html
            .replaceAll(/<[^>]+>/gu, ' ')
            .replaceAll('&quot;', '"')
            .replaceAll(/\s+/gu, ' ');
        return {
            ...shown,
            text,
            confirm: () => press(Object.fromEntries(Array.from(shown.html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu), (m) => [m[1], m[2].replaceAll('&quot;', '"')]))),
        };
    };
    const stage = async (local, recordId) => String((await world.read(local, recordId)).values[id(`derived_state_field.machine.${local}`)]).slice(id(`state.${local}_`).length);
    /** Every charge raised from a hire, also an archived one. */
    const raised = async (hireId) => (await pool.query(`SELECT target_record_id::text AS id FROM platform.docgen_raised_records
          WHERE tenant_id=$1 AND source_record_id=$2 AND released_at IS NULL ORDER BY 1`, [tenantId, hireId])).rows.map((row) => row.id);
    /** What the press wrote about each rule's step into the hire's history. */
    const history = async (hireId) => (await pool.query(`SELECT c.value#>'{newState,value}' AS value
           FROM platform.trust_business_change_documents d, jsonb_array_elements(d.changes) c(value)
          WHERE d.tenant_id=$1 AND d.changes::text LIKE '%rule%' AND c.value#>'{newState,value,rule}' IS NOT NULL
            AND d.record_id::text=$2 ORDER BY d.revision`, [tenantId, hireId])).rows.map((row) => row.value);
    return { run, gateways, review, confirm, page, stage, raised, history, url };
}
