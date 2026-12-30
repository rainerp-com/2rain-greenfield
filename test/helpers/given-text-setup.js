"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.callSteps = exports.reasonRule = exports.ticketTypes = exports.EXPIRE = exports.CANCEL = exports.REASON = exports.CALLS = exports.TICKETS = exports.CALL = exports.TICKET = void 0;
/**
 * FORM-GAPS-1: a record type with two actions into one stage, of which one
 * asks for a reason, and a second type whose own actions do the two as linked
 * steps. Tickets and calls are a test case only (rule 17).
 */
const NS = 'northstar.app';
exports.TICKET = 'custom_tickets';
exports.CALL = 'custom_calls';
exports.TICKETS = `${NS}:entity.${exports.TICKET}`;
exports.CALLS = `${NS}:entity.${exports.CALL}`;
exports.REASON = `${NS}:field.${exports.TICKET}_reason`;
exports.CANCEL = `${NS}:operation.${exports.TICKET}_action_cancel`;
exports.EXPIRE = `${NS}:operation.${exports.TICKET}_action_expire`;
/** Everything but the rule and the steps. */
exports.ticketTypes = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Tickets',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Reason', type: 'text' },
                { label: 'Hours', type: 'number' },
            ],
        },
        {
            kind: 'declareLifecycle',
            entity: exports.TICKETS,
            initial: 'Open',
            states: [
                { label: 'Open' },
                { label: 'Signed off', role: 'inProgress', locked: true },
                { label: 'Closed', role: 'success', locked: true },
            ],
            transitions: [
                { label: 'Cancel', from: 'Open', to: 'Closed' },
                { label: 'Expire', from: 'Open', to: 'Closed' },
                { label: 'Sign off', from: 'Open', to: 'Signed off' },
                { label: 'Withdraw', from: 'Signed off', to: 'Closed' },
            ],
        },
        {
            kind: 'addRecordType',
            label: 'Calls',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'addLink',
            entity: exports.CALLS,
            label: 'Ticket',
            target: exports.TICKETS,
            required: false,
        },
        {
            kind: 'declareLifecycle',
            entity: exports.CALLS,
            initial: 'Planned',
            states: [{ label: 'Planned' }, { label: 'Over' }],
            transitions: [
                { label: 'Call off', from: 'Planned', to: 'Over' },
                { label: 'Let lapse', from: 'Planned', to: 'Over' },
            ],
        },
    ],
};
exports.reasonRule = {
    kind: 'guardMove',
    entity: exports.TICKETS,
    action: 'Cancel',
    requires: { kind: 'textGiven', field: exports.REASON },
};
exports.callSteps = [
    ['Call off', exports.CANCEL],
    ['Let lapse', exports.EXPIRE],
].map(([action, operation]) => ({
    kind: 'addLinkedStep',
    entity: exports.CALLS,
    action,
    link: `${NS}:relation.${exports.CALL}_ticket`,
    operation,
}));
