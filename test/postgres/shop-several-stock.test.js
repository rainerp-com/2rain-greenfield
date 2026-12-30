"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-750 (estimate 190 s)
/**
 * SHOP-PLAN-2 on PostgreSQL: jobs that hold parts for their lines get the
 * plan's dates while the stock of the same parts moves. The stock of every job
 * of the press is locked before the first of them, as a receipt and a slip do.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const work_plan_shop_js_1 = require("../helpers/work-plan-shop.js");
const postgres_js_1 = require("../helpers/postgres.js");
const BENCH = 'custom_bench';
/** The jobs of the stock tests, planned on a bench. */
function plannedJobs() {
    const before = (0, part_for_record_designs_js_1.withOrderingFor)();
    // One list of changes, as the booking parts ask for it.
    const chain = [];
    let authored = before;
    const next = (change) => {
        chain.push((0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse(change)));
        authored = (0, work_plan_shop_js_1.applied)(before, chain);
    };
    next({
        kind: 'addRecordType',
        label: 'Bench',
        companyOwnership: 'tenantShared',
        fields: [
            { label: 'Name', type: 'text', required: true },
            {
                label: 'Status',
                type: 'choice',
                required: true,
                options: ['Ready', 'Down'],
            },
        ],
    });
    next({
        kind: 'addLink',
        label: 'Bench',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        target: (0, part_for_record_designs_js_1.entity)(BENCH),
    });
    for (const one of [
        { label: 'Hours needed', type: 'decimal', scale: 2 },
        { label: 'Planned start', type: 'date' },
        { label: 'Planned end', type: 'date' },
    ])
        next({ kind: 'addField', entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), field: one });
    next((0, index_js_1.draftBookableResource)((0, index_js_1.bookableResourceTargets)(authored), {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: (0, part_for_record_designs_js_1.entity)(BENCH) },
    }));
    next((0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(authored), (0, index_js_1.bookingOwnerTargets)(authored), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            resourceEntityId: (0, part_for_record_designs_js_1.entity)(BENCH),
            role: 'bench',
            roleLabel: 'Bench',
        },
    }, []));
    const { bookingRules } = (0, index_js_1.customizationTargets)(authored);
    const block = bookingRules.blocks.find((b) => b.resourceEntity === (0, part_for_record_designs_js_1.entity)(BENCH));
    const status = block.fields.find((f) => f.label === 'Status');
    next((0, index_js_1.draftResourceBlock)(bookingRules, {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: (0, part_for_record_designs_js_1.entity)(BENCH),
            fieldId: status.fieldId,
            values: [status.values.find((v) => v.label === 'Down').valueId],
            plan: {
                calendar: { days: [1, 2, 3, 4, 5, 6, 7], from: '00:00', to: '23:00' },
            },
        },
    }));
    const offer = (0, index_js_1.workPlanOffers)(authored).find((o) => o.entityId === (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB));
    const stage = (label) => offer.stages.find((one) => one.label === label).id;
    const revision = (0, index_js_1.draftWorkPlan)([offer], {
        kind: 'addWorkPlan',
        label: 'Bench plan',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        relationId: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_bench`),
        neededFieldId: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_hours_needed`),
        startFieldId: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_planned_start`),
        endFieldId: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_planned_end`),
        // No job names a bench: the plan takes one that is ready.
        anyOf: `${part_for_record_designs_js_1.ns}option.${BENCH}_status_ready`,
        whole: 'all',
        stages: {
            quoted: [stage('Draft')],
            agreed: [stage('Open')],
            done: [stage('Closed')],
        },
    });
    next(revision);
    return { authored, surfaceId: revision.surfaceId };
}
(0, node_test_1.default)('two jobs that hold parts get their dates in one press while the parts move', { timeout: 900_000 }, async () => {
    const { authored, surfaceId } = plannedJobs();
    await (0, postgres_js_1.withEphemeralPostgres)('shop-several-stock', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)(authored, 'shop-several-stock', connection, pool);
        try {
            const pump = await w.item('PUMP');
            await w.made(BENCH, {
                name: 'Bench',
                status: `${part_for_record_designs_js_1.ns}option.${BENCH}_status_ready`,
            });
            const jobs = [
                await w.job('Job A', [[pump, '4']]),
                await w.job('Job B', [[pump, '3']]),
            ];
            const order = await w.order('Order AB', [
                { item: pump, quantity: '4', for: jobs[0].lines[0] },
                { item: pump, quantity: '3', for: jobs[1].lines[0] },
                { item: pump, quantity: '50' },
            ]);
            const receive = async (name, line, quantity) => w.receive(await w.arrival(name, order.recordId, [
                {
                    item: pump,
                    quantity,
                    origin: order.lines[line],
                    cost: '12',
                },
            ]));
            await receive('Truck A', 0, '4');
            await receive('Truck B', 1, '3');
            const held = async () => [
                await w.heldFor(jobs[0].lines[0]),
                await w.heldFor(jobs[1].lines[0]),
            ];
            strict_1.default.deepEqual(await held(), [4, 3]);
            // Back in draft a job can be edited, and keeps what it holds.
            const ids = jobs.map((job) => job.recordId);
            const write = async (recordId, patch) => {
                const { revision } = await w.world.read(part_for_record_designs_js_1.JOB, recordId);
                w.succeeded(await w.world.invoke(`${part_for_record_designs_js_1.JOB}_update`, {
                    recordId,
                    expectedRevision: revision,
                    patch: Object.fromEntries(Object.entries(patch).map(([k, v]) => [
                        (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_${k}`),
                        v,
                    ])),
                }));
            };
            for (const one of ids) {
                await w.move(part_for_record_designs_js_1.JOB, one, 'reopen');
                await write(one, { hours_needed: '2' });
            }
            strict_1.default.deepEqual(await held(), [4, 3]);
            const use = (yes) => w.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => w.runtime.workPlanDates.use(view, {
                surfaceId,
                company: agent_world_js_1.COMPANY,
                recordIds: ids,
                withoutQuoted: false,
            }, yes));
            for (let n = 0; n < 6; n += 1) {
                for (const one of ids)
                    await write(one, { planned_start: null, planned_end: null });
                const shown = await use(null);
                strict_1.default.ok(shown.status === 'review', JSON.stringify(shown));
                strict_1.default.equal(shown.review.changes, 2);
                const truck = await w.arrival(`Truck ${String(n)}`, order.recordId, [
                    {
                        item: pump,
                        quantity: '1',
                        origin: order.lines[2],
                        cost: '12',
                    },
                ]);
                const [written] = await Promise.all([
                    use({
                        digest: shown.review.digest,
                        follows: shown.review.follows.read,
                    }),
                    w.receive(truck),
                ]);
                strict_1.default.equal(written.status, 'written', JSON.stringify(written));
            }
            strict_1.default.deepEqual(await held(), [4, 3], 'a date moved a held part');
            for (const one of ids) {
                const { values } = await w.world.read(part_for_record_designs_js_1.JOB, one);
                strict_1.default.ok(values[(0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_planned_start`)]);
            }
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
