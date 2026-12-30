"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.levyOver250 = exports.SAYS = exports.J = exports.RAISE = exports.NEEDS_SERVICE = exports.DAY = void 0;
/** CODE-FLOW-1: the company's own workflow of the brief's example, as written
 * and with its example. No database is stood up here, so that a unit test may load it. */
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const workflow_flow_world_js_1 = require("./workflow-flow-world.js");
const COMPANY = composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
exports.DAY = 86_400_000;
exports.NEEDS_SERVICE = (0, workflow_flow_world_js_1.operation)('zibbet_action_needs_service');
exports.RAISE = (0, workflow_flow_world_js_1.operation)('outing_levy_generate');
exports.J = JSON.stringify;
const trigger = {
    kind: 'recordTransitioned',
    triggerVersion: 'v1',
    recordTypeId: (0, workflow_flow_world_js_1.entity)('outing'),
    toStateId: (0, workflow_flow_world_js_1.state)('outing_back'),
};
const grants = {
    operations: [],
    queries: [(0, workflow_flow_world_js_1.query)('outing_get')],
    proposes: [exports.NEEDS_SERVICE, exports.RAISE],
};
exports.SAYS = 'It ran more than 250 hours.';
const body = `
  const outing = sdk.query(${(0, exports.J)((0, workflow_flow_world_js_1.query)('outing_get'))}, { recordId: event.recordId, ${(0, exports.J)((0, workflow_flow_world_js_1.companyOf)('outing_get'))}: event.legalEntityId, relationTargets: [${(0, exports.J)((0, workflow_flow_world_js_1.relation)('outing_zibbet'))}] }).records[0];
  if (!outing || Number(outing.values[${(0, exports.J)((0, workflow_flow_world_js_1.field)('outing_hours_used'))}]) <= 250) return;
  const zibbet = outing.relationLabels?.[${(0, exports.J)((0, workflow_flow_world_js_1.relation)('outing_zibbet'))}]?.recordId;
  if (!zibbet) return;
  const service = sdk.propose(${(0, exports.J)(exports.NEEDS_SERVICE)}, { recordId: zibbet }, ${(0, exports.J)(exports.SAYS)});
  const levy = sdk.propose(${(0, exports.J)(exports.RAISE)}, { recordId: outing.recordId }, ${(0, exports.J)(exports.SAYS)});
  const open = [service, levy];
  while (open.length) {
    const met = sdk.waitFor([{ milliseconds: ${String(3 * exports.DAY)} }, ...open.map((ticket) => ({ ticket }))]);
    if (met.branch === 0) { for (const ticket of open) sdk.withdraw(ticket); return; }
    for (const { ticket, answer } of met.tickets) if (answer !== 'open') open.splice(open.indexOf(ticket), 1);
  }
`;
/** The example the approver reads: both are answered no. */
function example() {
    const [recordId, zibbet] = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
    const propose = (act, of, cursor) => ({
        call: { kind: 'propose', act, input: { recordId: of }, says: exports.SAYS },
        result: cursor,
    });
    const wait = (...tickets) => ({
        call: {
            kind: 'waitFor',
            branches: [
                { milliseconds: 3 * exports.DAY },
                ...tickets.map(([ticket]) => ({ ticket })),
            ],
        },
        result: {
            branch: 1 + tickets.findIndex(([, answer]) => answer !== 'open'),
            tickets: tickets.map(([ticket, answer]) => ({
                ticket,
                answer,
                recordId: null,
            })),
        },
    });
    return {
        event: {
            type: 'recordTransitioned',
            eventId: (0, node_crypto_1.randomUUID)(),
            recordTypeId: (0, workflow_flow_world_js_1.entity)('outing'),
            recordId,
            fromStateId: (0, workflow_flow_world_js_1.state)('outing_out'),
            toStateId: (0, workflow_flow_world_js_1.state)('outing_back'),
            legalEntityId: COMPANY,
        },
        effects: [
            {
                call: {
                    kind: 'query',
                    id: (0, workflow_flow_world_js_1.query)('outing_get'),
                    input: {
                        recordId,
                        [(0, workflow_flow_world_js_1.companyOf)('outing_get')]: COMPANY,
                        relationTargets: [(0, workflow_flow_world_js_1.relation)('outing_zibbet')],
                    },
                },
                result: {
                    outcome: 'exact',
                    records: [
                        {
                            recordId,
                            revision: 2,
                            values: { [(0, workflow_flow_world_js_1.field)('outing_hours_used')]: '260' },
                            relationLabels: {
                                [(0, workflow_flow_world_js_1.relation)('outing_zibbet')]: { recordId: zibbet, label: null },
                            },
                        },
                    ],
                },
            },
            propose(exports.NEEDS_SERVICE, zibbet, 1),
            propose(exports.RAISE, recordId, 2),
            wait([1, 'declined'], [2, 'open']),
            wait([2, 'declined']),
        ],
    };
}
/** Two proposals and a wait of three days, as the assistant writes it. */
const levyOver250 = () => ({
    workflowId: 'levy-over-250',
    trigger,
    grants,
    body,
    fixtures: [example()],
});
exports.levyOver250 = levyOver250;
